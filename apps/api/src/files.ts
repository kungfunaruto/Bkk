import { randomId } from './auth';
import type { Env } from './env';
import { fail } from './http';

const EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'application/pdf': 'pdf',
};

export const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
export const DOC_TYPES = [...IMAGE_TYPES, 'application/pdf'];

/** รับไฟล์จาก multipart field "file" แล้วเก็บใน R2 · คืน key */
export async function storeUpload(
  env: Env,
  req: Request,
  prefix: 'pub' | 'slips',
  allowed: string[],
  maxBytes: number,
  namePrefix = '',
): Promise<{ key: string; name: string; type: string }> {
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return fail(400, 'ไม่พบไฟล์ที่อัปโหลด');
  }
  const file = form.get('file') as unknown as File | string | null;
  if (!file || typeof file === 'string') return fail(400, 'ไม่พบไฟล์ที่อัปโหลด');
  if (!allowed.includes(file.type)) return fail(400, 'ชนิดไฟล์ไม่รองรับ');
  if (file.size > maxBytes) return fail(400, `ไฟล์ใหญ่เกิน ${Math.round(maxBytes / 1024 / 1024)} MB`);
  const key = `${prefix}/${namePrefix}${Date.now().toString(36)}-${randomId(10)}.${EXT[file.type]}`;
  await env.FILES.put(key, file.stream(), { httpMetadata: { contentType: file.type } });
  return { key, name: (file.name || key).slice(0, 120), type: file.type };
}

/** ส่งไฟล์จาก R2 (ไฟล์สาธารณะ cache นานได้ เพราะ key ไม่ซ้ำ) */
export async function serveFile(env: Env, key: string, isPublic: boolean): Promise<Response> {
  const obj = await env.FILES.get(key);
  if (!obj) return new Response('not found', { status: 404 });
  const h = new Headers();
  obj.writeHttpMetadata(h);
  h.set('etag', obj.httpEtag);
  h.set('cache-control', isPublic ? 'public, max-age=31536000, immutable' : 'private, no-store');
  h.set('x-content-type-options', 'nosniff');
  return new Response(obj.body, { headers: h });
}
