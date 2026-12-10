import type { Env } from './env';

export class HttpError extends Error {
  constructor(public status: number, message: string, public code?: string) {
    super(message);
  }
}

export const fail = (status: number, message: string, code?: string): never => {
  throw new HttpError(status, message, code);
};

export const json = (data: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers },
  });

export const nowIso = () => new Date().toISOString();

export interface Ctx {
  req: Request;
  env: Env;
  url: URL;
  params: Record<string, string>;
  ip: string;
}

export async function readJson<T = Record<string, unknown>>(req: Request): Promise<T> {
  try {
    const v = await req.json();
    if (!v || typeof v !== 'object') throw new Error();
    return v as T;
  } catch {
    return fail(400, 'ข้อมูลที่ส่งมาไม่ถูกต้อง');
  }
}

/** ข้อความ: ตัดช่องว่างหัวท้าย และจำกัดความยาว */
export function str(v: unknown, max = 200): string {
  if (v === null || v === undefined) return '';
  return String(v).trim().slice(0, max);
}

/** ข้อความที่ต้องมี */
export function need(v: unknown, label: string, max = 200): string {
  const s = str(v, max);
  if (!s) fail(400, `กรุณากรอก${label}`);
  return s;
}

export function intOrNull(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? Math.round(n) : null;
}

/** เบอร์โทรไทย: เก็บเป็นตัวเลขล้วน 9–10 หลักขึ้นต้นด้วย 0 */
export function normPhone(v: unknown): string {
  let d = String(v ?? '').replace(/\D/g, '');
  if (d.startsWith('66') && d.length === 11) d = '0' + d.slice(2);
  if (!/^0\d{8,9}$/.test(d)) fail(400, 'เบอร์โทรไม่ถูกต้อง (เช่น 0812345678)');
  return d;
}

export function normPin(v: unknown): string {
  const p = String(v ?? '').trim();
  if (!/^\d{6}$/.test(p)) fail(400, 'PIN ต้องเป็นตัวเลข 6 หลัก');
  return p;
}

export function parseJson<T>(s: string | null | undefined, fallback: T): T {
  if (!s) return fallback;
  try {
    return JSON.parse(s) as T;
  } catch {
    return fallback;
  }
}

export async function audit(env: Env, actor: string, action: string, entity: string, entityId: number | null, detail = '') {
  await env.DB.prepare('INSERT INTO audit_log (at, actor, action, entity, entity_id, detail) VALUES (?, ?, ?, ?, ?, ?)')
    .bind(nowIso(), actor, action, entity, entityId, detail.slice(0, 1000))
    .run();
}
