import type { Env } from './env';
import { fail, nowIso } from './http';

const enc = new TextEncoder();

const b64url = (buf: ArrayBuffer | Uint8Array) =>
  btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

const fromB64url = (s: string) =>
  Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));

const hmacKey = (secret: string) =>
  crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);

export interface AdminToken { r: 'admin'; exp: number }
/** sv = ส่วนหนึ่งของ salt ของ PIN ตอนออก token · รีเซ็ต/เปลี่ยน PIN แล้ว token เดิมใช้ไม่ได้ */
export interface AccountToken { r: 'acc'; aid: number; sv: string; exp: number }

export async function signToken(payload: AdminToken | AccountToken, secret: string): Promise<string> {
  const body = b64url(enc.encode(JSON.stringify(payload)));
  const sig = await crypto.subtle.sign('HMAC', await hmacKey(secret), enc.encode(body));
  return `${body}.${b64url(sig)}`;
}

export async function verifyToken<T extends { exp: number }>(token: string | null, secret: string): Promise<T | null> {
  if (!token) return null;
  const [body, sig] = token.split('.');
  if (!body || !sig) return null;
  try {
    const ok = await crypto.subtle.verify('HMAC', await hmacKey(secret), fromB64url(sig), enc.encode(body));
    if (!ok) return null;
    const payload = JSON.parse(new TextDecoder().decode(fromB64url(body))) as T;
    return payload.exp > Date.now() ? payload : null;
  } catch {
    return null;
  }
}

export const bearer = (req: Request) => req.headers.get('authorization')?.replace(/^Bearer\s+/i, '') || null;

/** เทียบแบบใช้เวลาเท่ากันเสมอ */
export async function safeEqual(a: string, b: string): Promise<boolean> {
  const [ha, hb] = await Promise.all([a, b].map((x) => crypto.subtle.digest('SHA-256', enc.encode(x))));
  return crypto.subtle.timingSafeEqual(ha, hb);
}

export function randomId(len = 8, alphabet = 'abcdefghijkmnpqrstuvwxyz23456789'): string {
  const bytes = crypto.getRandomValues(new Uint8Array(len));
  return [...bytes].map((b) => alphabet[b % alphabet.length]).join('');
}

/** รหัสใบสมัคร 6 ตัว (ตัด 0 O 1 I L ที่สับสน) */
export const registrationCode = () => randomId(6, 'ABCDEFGHJKMNPQRSTUVWXYZ23456789');

export function randomPin(): string {
  const n = crypto.getRandomValues(new Uint32Array(1))[0] % 1_000_000;
  return String(n).padStart(6, '0');
}

/**
 * PIN มีแค่ 1 ล้านแบบ hash ช้า ๆ ก็ไม่ช่วยถ้าฐานข้อมูลหลุด จึงใช้ HMAC กับ pepper (secret ที่ไม่ได้อยู่ในฐานข้อมูล)
 * และกันการเดาออนไลน์ด้วยการล็อก (เร็วพอสำหรับข้อจำกัด CPU 10ms ของ Workers free plan)
 */
export async function hashPin(pin: string, salt: string, pepper: string): Promise<string> {
  const sig = await crypto.subtle.sign('HMAC', await hmacKey(pepper), enc.encode(`${salt}:${pin}`));
  return b64url(sig);
}

/** แปลง IP เป็นค่าแฮช (ไม่เก็บ IP จริง) ใช้นับจำนวนการส่งต่อเครื่อง */
export async function hashIp(ip: string, secret: string): Promise<string> {
  const sig = await crypto.subtle.sign('HMAC', await hmacKey(secret), enc.encode(`ip:${ip}`));
  return b64url(sig).slice(0, 22);
}

// ---------- กันการเดารหัส ----------

export async function checkGate(env: Env, key: string): Promise<void> {
  const row = await env.DB.prepare('SELECT locked_until FROM login_attempts WHERE key = ?').bind(key).first<{ locked_until: string | null }>();
  if (row?.locked_until && row.locked_until > nowIso()) {
    const mins = Math.ceil((Date.parse(row.locked_until) - Date.now()) / 60_000);
    fail(429, `ใส่รหัสผิดหลายครั้ง กรุณารออีก ${mins} นาที`);
  }
}

export async function recordFail(env: Env, key: string, max: number, lockMinutes: number): Promise<void> {
  const row = await env.DB.prepare('SELECT fails FROM login_attempts WHERE key = ?').bind(key).first<{ fails: number }>();
  const fails = (row?.fails ?? 0) + 1;
  const locked = fails >= max ? new Date(Date.now() + lockMinutes * 60_000).toISOString() : null;
  await env.DB.prepare(
    'INSERT INTO login_attempts (key, fails, locked_until) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET fails = excluded.fails, locked_until = excluded.locked_until',
  )
    .bind(key, locked ? 0 : fails, locked)
    .run();
}

export async function clearFails(env: Env, key: string): Promise<void> {
  await env.DB.prepare('DELETE FROM login_attempts WHERE key = ?').bind(key).run();
}
