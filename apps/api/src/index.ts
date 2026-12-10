import * as acc from './account';
import { clearCache } from './cache';
import { purgeExpired } from './data';
import * as adm from './admin';
import * as faq from './faq';
import type { Env } from './env';
import { HttpError, json, type Ctx } from './http';
import * as pub from './public';
import * as words from './words';

type Handler = (ctx: Ctx) => Promise<Response>;
interface Route {
  method: string;
  re: RegExp;
  keys: string[];
  handler: Handler;
  admin: boolean;
}

const routes: Route[] = [];
function add(method: string, pattern: string, handler: Handler, admin = false) {
  const keys: string[] = [];
  const re = new RegExp(
    '^' +
      pattern.replace(/:(\w+)(\*)?/g, (_, k: string, star: string) => {
        keys.push(k);
        return star ? '(.+)' : '([^/]+)';
      }) +
      '$',
  );
  routes.push({ method, re, keys, handler, admin });
}

// ---------- สาธารณะ ----------
add('GET', '/api/site', pub.getSite);
add('GET', '/api/products', pub.listProducts);
add('GET', '/api/products/:id', pub.getProduct);
add('GET', '/api/certificates', pub.searchAllCertificates);
add('GET', '/api/events', pub.listEvents);
add('GET', '/api/events/:slug', pub.getEvent);
add('GET', '/api/events/:slug/list', pub.getEventList);
add('GET', '/api/events/:slug/certificates', pub.searchCertificates);
add('POST', '/api/events/:slug/register', acc.register);
add('GET', '/api/news', pub.listNews);
add('GET', '/api/news/:id', pub.getNews);
add('GET', '/api/files/:key*', pub.getPublicFile);
add('GET', '/api/lookup', pub.lookupByPhone);
add('GET', '/api/registrations/:code', pub.getRegistration);
add('POST', '/api/registrations/:code/slip', pub.uploadSlip);
add('POST', '/api/registrations/:code/cancel', pub.cancelRegistration);
add('GET', '/api/faq', faq.listFaq);
add('POST', '/api/faq', faq.askFaq);
add('GET', '/api/words/check', words.checkWord);

// ---------- บัญชีผู้สมัคร (เบอร์โทร + PIN) ----------
add('POST', '/api/account/check-phone', acc.checkPhone);
add('POST', '/api/account/login', acc.login);
add('POST', '/api/account/new-pin', acc.setNewPin);
add('GET', '/api/account/me', acc.me);
add('PUT', '/api/account/me', acc.updateMe);
add('POST', '/api/account/people', acc.addPerson);
add('PUT', '/api/account/people/:id', acc.updatePerson);
add('DELETE', '/api/account/people/:id', acc.removePerson);
add('POST', '/api/account/pin', acc.changePin);
add('POST', '/api/account/phone', acc.changePhone);

// ---------- ผู้จัด ----------
add('POST', '/api/admin/login', adm.adminLogin);
add('GET', '/api/admin/stats', adm.adminStats, true);
add('GET', '/api/admin/events', adm.adminListEvents, true);
add('POST', '/api/admin/events', adm.adminCreateEvent, true);
add('GET', '/api/admin/events/:id', adm.adminGetEvent, true);
add('PUT', '/api/admin/events/:id', adm.adminUpdateEvent, true);
add('DELETE', '/api/admin/events/:id', adm.adminDeleteEvent, true);
add('PUT', '/api/admin/events/:id/divisions', adm.adminSaveDivisions, true);
add('GET', '/api/admin/events/:id/registrations', adm.adminListRegistrations, true);
add('PUT', '/api/admin/events/:id/awards', adm.adminSaveAwards, true);
add('PUT', '/api/admin/events/:id/places', adm.adminSavePlaces, true);
add('GET', '/api/admin/events/:id/coaches', adm.adminListCoaches, true);
add('PUT', '/api/admin/events/:id/coaches', adm.adminSaveCoaches, true);
add('GET', '/api/admin/products', adm.adminListProducts, true);
add('POST', '/api/admin/products', adm.adminCreateProduct, true);
add('PUT', '/api/admin/products/:id', adm.adminUpdateProduct, true);
add('DELETE', '/api/admin/products/:id', adm.adminDeleteProduct, true);
add('GET', '/api/admin/pending', adm.adminPendingSlips, true);
add('POST', '/api/admin/registrations/:id/status', adm.adminSetRegistrationStatus, true);
add('PUT', '/api/admin/registrations/:id', adm.adminUpdateRegistration, true);
add('GET', '/api/admin/registrations/:id/slip', adm.adminSlip, true);
add('PUT', '/api/admin/participants/:id', adm.adminUpdateParticipant, true);
add('GET', '/api/admin/accounts', adm.adminSearchAccounts, true);
add('POST', '/api/admin/accounts/:id/reset-pin', adm.adminResetPin, true);
add('PUT', '/api/admin/accounts/:id/phone', adm.adminSetPhone, true);
add('GET', '/api/admin/news', adm.adminListNews, true);
add('POST', '/api/admin/news', adm.adminCreateNews, true);
add('PUT', '/api/admin/news/:id', adm.adminUpdateNews, true);
add('DELETE', '/api/admin/news/:id', adm.adminDeleteNews, true);
add('GET', '/api/admin/faq', faq.adminListFaq, true);
add('POST', '/api/admin/faq', faq.adminCreateFaq, true);
add('PUT', '/api/admin/faq/:id', faq.adminUpdateFaq, true);
add('DELETE', '/api/admin/faq/:id', faq.adminDeleteFaq, true);
add('GET', '/api/admin/settings', adm.adminGetSettings, true);
add('PUT', '/api/admin/pins', adm.adminSavePins, true);
add('GET', '/api/admin/athletes', adm.adminAthletes, true);
add('GET', '/api/admin/templates', adm.adminListTemplates, true);
add('POST', '/api/admin/templates', adm.adminCreateTemplate, true);
add('PUT', '/api/admin/templates/:id', adm.adminUpdateTemplate, true);
add('DELETE', '/api/admin/templates/:id', adm.adminDeleteTemplate, true);
add('PUT', '/api/admin/settings', adm.adminSaveSettings, true);
add('POST', '/api/admin/upload', adm.adminUpload, true);
add('GET', '/api/admin/audit', adm.adminAudit, true);

function withCors(req: Request, env: Env, res: Response): Response {
  const origin = req.headers.get('origin');
  const h = new Headers(res.headers);
  h.set('x-robots-tag', 'noindex');
  const allowed = (env.ALLOWED_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean);
  if (origin && allowed.includes(origin)) {
    h.set('access-control-allow-origin', origin);
    h.set('access-control-allow-headers', 'authorization, content-type');
    h.set('access-control-allow-methods', 'GET, POST, PUT, DELETE, OPTIONS');
    h.set('vary', 'origin');
  }
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers: h });
}

// ลบใบสมัครที่ไม่ส่งสลิปภายใน 15 นาที: ตรวจไม่เกินทุก 30 วินาทีต่อ Worker (หน้าสมัครตรวจทุกครั้งอยู่แล้ว)
let lastPurge = 0;
async function maybePurge(env: Env) {
  if (Date.now() - lastPurge < 30_000) return;
  lastPurge = Date.now();
  try {
    if (await purgeExpired(env)) clearCache();
  } catch (err) {
    console.error('purge failed', err);
  }
}

async function handle(req: Request, env: Env): Promise<Response> {
  const url = new URL(req.url);
  if (req.method === 'OPTIONS') return new Response(null, { status: 204 });
  const path = url.pathname.replace(/\/+$/, '') || '/';
  // นับผู้เข้าชม: ไม่ล้างแคช ไม่ต้องตรวจใบสมัครหมดเวลา (เรียกทุกครั้งที่เปิดเว็บ)
  if (path === '/api/hit' && req.method === 'POST') {
    try {
      return await pub.hit({ req, env, url, params: {}, ip: req.headers.get('cf-connecting-ip') ?? 'local' });
    } catch {
      return new Response(null, { status: 204 });
    }
  }
  if (!path.startsWith('/api/files/') && !path.startsWith('/api/words/')) await maybePurge(env);
  let pathMatched = false;
  for (const r of routes) {
    const m = r.re.exec(path);
    if (!m) continue;
    pathMatched = true;
    if (r.method !== req.method) continue;
    const params: Record<string, string> = {};
    r.keys.forEach((k, i) => (params[k] = decodeURIComponent(m[i + 1])));
    const ctx: Ctx = { req, env, url, params, ip: req.headers.get('cf-connecting-ip') ?? 'local' };
    if (r.admin) await adm.requireAdmin(ctx);
    if (req.method === 'GET') return r.handler(ctx);
    // สมัคร / แก้ไขหลังบ้าน / ส่งคำถาม: ข้อมูลเปลี่ยน ล้างแคชหน้าสาธารณะ (ทั้งก่อนและหลัง กันคำขอที่ค้างอยู่)
    clearCache();
    try {
      return await r.handler(ctx);
    } finally {
      clearCache();
    }
  }
  return json({ error: pathMatched ? 'method not allowed' : 'not found' }, pathMatched ? 405 : 404);
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    let res: Response;
    try {
      res = await handle(req, env);
    } catch (err) {
      if (err instanceof HttpError) {
        res = json({ error: err.message, code: err.code }, err.status);
      } else {
        console.error(err);
        res = json({ error: 'เกิดข้อผิดพลาดในระบบ กรุณาลองใหม่อีกครั้ง' }, 500);
      }
    }
    return withCors(req, env, res);
  },
} satisfies ExportedHandler<Env>;
