import {
  divisionsWithCounts,
  eventSeatsTaken,
  getPublicEventBySlug,
  getSettings,
  participantsOf,
  publicEvent,
  teamMembers,
  type EventRow,
  type RegistrationRow,
  isListPublished,
  isPayExpired,
  payDeadline,
  purgeExpired,
  deleteRegistrations,
  bkkDay,
} from './data';
import { cached } from './cache';
import { IMAGE_TYPES, serveFile, storeUpload } from './files';
import { audit, fail, json, normPhone, nowIso, str, type Ctx } from './http';

const PUBLIC_SETTINGS = [
  'home_title',
  'home_intro',
  ...[1, 2, 3, 4].flatMap((i) => [`svc${i}_title`, `svc${i}_text`]),
  'site_name',
  'site_tagline',
  'promptpay_id',
  'promptpay_name',
  'contact_phone',
  'contact_line',
  'contact_facebook',
  'contact_email',
];

export async function getSite({ env }: Ctx) {
  return json(
    await cached('site', 60_000, async () => {
      const s = await getSettings(env);
      return Object.fromEntries(PUBLIC_SETTINGS.map((k) => [k, s[k] ?? '']));
    }),
  );
}

/** สินค้าบนหน้าแรก */
export async function listProducts({ env }: Ctx) {
  return json(
    await cached('products', 60_000, async () => {
      const { results } = await env.DB.prepare(
        'SELECT id, name, description, price, image_key FROM products WHERE published = 1 ORDER BY sort_order, id',
      ).all();
      return results;
    }),
  );
}

/** หน้ารายละเอียดสินค้า: รายละเอียดเต็ม + รูปเพิ่มเติม */
export async function getProduct({ env, params }: Ctx) {
  const p = await env.DB.prepare('SELECT id, name, description, price, image_key, images FROM products WHERE id = ? AND published = 1')
    .bind(Number(params.id))
    .first<{ id: number; name: string; description: string; price: number | null; image_key: string | null; images: string }>();
  if (!p) return fail(404, 'ไม่พบสินค้า');
  return json({ ...p, images: parseKeys(p.images) });
}

function parseKeys(s: string | null) {
  try {
    const a = JSON.parse(s || '[]');
    return Array.isArray(a) ? a.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export async function listEvents({ env }: Ctx) {
  return json(await cached('events', 60_000, () => loadEvents(env)));
}

async function loadEvents(env: Ctx['env']) {
  const { results } = await env.DB.prepare(
    `SELECT * FROM events e WHERE e.status != 'draft' ORDER BY e.pinned DESC, COALESCE(e.event_date, e.created_at) DESC`,
  ).all<EventRow>();
  // ที่ว่างเหลือ (เฉพาะงานที่กำหนดจำนวนรับรวม และยังเปิดรับอยู่) ใช้บอก "เต็มแล้ว" บนการ์ด · ถามพร้อมกันทุกงาน
  return Promise.all(
    results.map(async (e) => {
      const p = publicEvent(e);
      const seats_left = p.reg_open && e.capacity !== null ? Math.max(0, e.capacity - (await eventSeatsTaken(env, e.id))) : null;
      return {
      id: p.id,
      slug: p.slug,
      name: p.name,
      status: p.status,
      event_date: p.event_date,
      event_end_date: p.event_end_date,
      venue: p.venue,
      summary: p.summary,
      poster_key: p.poster_key,
      reg_open_at: p.reg_open_at,
      reg_close_at: p.reg_close_at,
      reg_open: p.reg_open,
      pinned: p.pinned,
      cert_published: p.cert_published,
      seats_left,
      };
    }),
  );
}

export async function getEvent({ env, params }: Ctx) {
  return json(await cached(`event:${params.slug}`, 30_000, () => loadEvent(env, params.slug)));
}

async function loadEvent(env: Ctx['env'], slug: string) {
  const e = await getPublicEventBySlug(env, slug);
  const divisions = await divisionsWithCounts(env, e.id);
  const { results: news } = await env.DB.prepare(
    'SELECT id, title, cover_key, published_at FROM news WHERE event_id = ? AND published = 1 ORDER BY published_at DESC LIMIT 10',
  )
    .bind(e.id)
    .all();
  return {
    ...publicEvent(e),
    divisions: divisions.map((d) => ({
      id: d.id,
      name: d.name,
      sport: d.sport,
      description: d.description,
      fee: d.fee,
      capacity: d.capacity,
      team_size: d.team_size,
      school_required: d.school_required ? 1 : 0,
      taken: d.taken,
    })),
    seats_taken: e.capacity !== null ? await eventSeatsTaken(env, e.id) : null,
    news,
    winners: e.status === 'finished' ? await winnersOf(env, e.id) : [],
  };
}

/** ผู้ได้อันดับ 1 ของแต่ละรุ่น (ทีมรวมเป็นรายการเดียว · เสมอกันได้หลายรายการ) */
async function winnersOf(env: Ctx['env'], eventId: number) {
  const { results } = await env.DB.prepare(
    `SELECT p.id, p.division_id, p.team_id, p.prefix, p.first_name, p.last_name, p.school
     FROM participants p JOIN registrations r ON r.id = p.registration_id
     WHERE p.event_id = ? AND p.place = 1 AND r.status = 'paid' ORDER BY p.id`,
  )
    .bind(eventId)
    .all<{ id: number; division_id: number; team_id: number | null; prefix: string; first_name: string; last_name: string; school: string }>();
  const map = new Map<string, { division_id: number; names: string[]; schools: string[] }>();
  for (const p of results) {
    const key = p.team_id ? `t${p.team_id}` : `p${p.id}`;
    const w = map.get(key) ?? { division_id: p.division_id, names: [], schools: [] };
    w.names.push(`${p.prefix}${p.first_name} ${p.last_name}`.trim());
    if (p.school && !w.schools.includes(p.school)) w.schools.push(p.school);
    map.set(key, w);
  }
  return [...map.values()].map((w) => ({ division_id: w.division_id, names: w.names, school: w.schools.join(' / ') }));
}

/** รายชื่อผู้มีสิทธิ์เข้าแข่งขัน: ชื่อ สังกัด รุ่น (ไม่มีเบอร์ อีเมล รหัสใบสมัคร สถานะการชำระเงิน)
 *  แสดงเมื่อถึงวันประกาศ และเฉพาะใบสมัครที่ชำระเงินแล้ว */
export async function getEventList({ env, params }: Ctx) {
  return json(await cached(`list:${params.slug}`, 60_000, () => loadEventList(env, params.slug)));
}

async function loadEventList(env: Ctx['env'], slug: string) {
  const e = await getPublicEventBySlug(env, slug);
  if (!isListPublished(e)) fail(403, 'ยังไม่ประกาศรายชื่อผู้สมัคร', 'list_not_published');
  const { results } = await env.DB.prepare(
    `SELECT p.id, p.division_id, p.team_id, p.prefix, p.first_name, p.last_name, p.school, r.status
     FROM participants p JOIN registrations r ON r.id = p.registration_id
     WHERE p.event_id = ? AND r.status != 'cancelled' ORDER BY p.id`,
  )
    .bind(e.id)
    .all<{ id: number; division_id: number; team_id: number | null; prefix: string; first_name: string; last_name: string; school: string; status: string }>();
  // รหัสทีมไม่แสดงในหน้าสาธารณะ (กันคนอื่นเอาไปเข้าทีม) ใช้แค่เลขลำดับจัดกลุ่ม
  // สถานะของทีม = สถานะใบสมัครของคนสร้างทีม (คนแรก) เพราะเป็นคนจ่ายค่าสมัครต่อทีม
  const teamStatus = new Map<number, string>();
  for (const p of results) if (p.team_id && !teamStatus.has(p.team_id)) teamStatus.set(p.team_id, p.status);
  for (const p of results) if (p.team_id) p.status = teamStatus.get(p.team_id)!;
  return (
    results
      .filter((p) => p.status === 'paid')
      .map((p) => ({
        id: p.id,
        division_id: p.division_id,
        team: p.team_id,
        name: `${p.prefix}${p.first_name} ${p.last_name}`.trim(),
        school: p.school,
      }))
  );
}

// ---------- ค้นเกียรติบัตร ----------
const CERT_PER_PAGE = 10;
const CERT_MAX = 300;

// กันการไล่ค้นรายชื่อทั้งหมด: 30 ครั้ง/นาที/IP (นับในหน่วยความจำ ไม่เขียนฐานข้อมูล)
const certHits = new Map<string, { n: number; reset: number }>();
function certLimited(ip: string) {
  const now = Date.now();
  if (certHits.size > 5000) for (const [k, v] of certHits) if (v.reset < now) certHits.delete(k);
  const h = certHits.get(ip);
  if (!h || h.reset < now) return certHits.set(ip, { n: 1, reset: now + 60_000 }), false;
  return ++h.n > 30;
}

interface CertRow {
  kind: 'player' | 'coach';
  id: number;
  event_id: number;
  name: string;
  school: string;
  award: string;
  place: number | null;
  division_name: string;
  sport: string;
}

/**
 * ค้นเกียรติบัตรด้วยชื่อ/โรงเรียน (ไม่สนช่องว่าง เช่น "ด.ช. สมชาย" = "ด.ช.สมชาย")
 * ผู้เข้าแข่งขันที่ชำระเงินแล้ว + ครูผู้ฝึกสอน (เฉพาะงานที่มีแม่แบบเกียรติบัตรครู) · เฉพาะงานที่เผยแพร่เกียรติบัตรแล้ว
 * ผลลัพธ์ทั้งหมด (สูงสุด 300) แคช 5 นาที แล้วแบ่งหน้าละ 10 ในหน่วยความจำ จะได้ไม่อ่านฐานข้อมูลซ้ำตอนกดหน้าถัดไป
 */
async function certSearch(ctx: Ctx, eventId: number | null) {
  if (certLimited(ctx.ip)) fail(429, 'ค้นหาบ่อยเกินไป กรุณารอสักครู่');
  const key = str(ctx.url.searchParams.get('q'), 60).replace(/[\s%_]+/g, '');
  if (key.length < 2) fail(400, 'พิมพ์ชื่ออย่างน้อย 2 ตัวอักษร');
  const page = Math.max(1, Math.floor(Number(ctx.url.searchParams.get('page')) || 1));
  const all = await cached(`cert:${eventId ?? 'all'}:${key}`, 5 * 60_000, async () => {
    const events = eventId ? '?2' : "SELECT id FROM events WHERE cert_published = 1 AND status != 'draft'";
    const sql = `
      SELECT 'player' AS kind, p.id, p.event_id, TRIM(p.prefix || p.first_name || ' ' || p.last_name) AS name, p.school, p.award, p.place,
             d.name AS division_name, d.sport
      FROM participants p JOIN registrations r ON r.id = p.registration_id JOIN divisions d ON d.id = p.division_id
      WHERE p.event_id IN (${events}) AND r.status = 'paid'
        AND (REPLACE(p.prefix || p.first_name || p.last_name, ' ', '') LIKE ?1 OR REPLACE(p.school, ' ', '') LIKE ?1)
      UNION ALL
      SELECT 'coach', c.id, c.event_id, c.name, c.school, c.award, NULL, '', ''
      FROM coaches c JOIN events e ON e.id = c.event_id
      WHERE c.event_id IN (${events}) AND e.coach_cert_template IS NOT NULL
        AND (REPLACE(c.name, ' ', '') LIKE ?1 OR REPLACE(c.school, ' ', '') LIKE ?1)
      ORDER BY event_id DESC, kind DESC, name LIMIT ${CERT_MAX + 1}`;
    const stmt = ctx.env.DB.prepare(sql);
    const { results } = await (eventId ? stmt.bind(`%${key}%`, eventId) : stmt.bind(`%${key}%`)).all<CertRow>();
    return results;
  });
  return {
    total: Math.min(all.length, CERT_MAX),
    more: all.length > CERT_MAX,
    page,
    per_page: CERT_PER_PAGE,
    items: all.slice((page - 1) * CERT_PER_PAGE, page * CERT_PER_PAGE),
  };
}

/** ค้นเกียรติบัตรในงานเดียว */
export async function searchCertificates(ctx: Ctx) {
  const e = await getPublicEventBySlug(ctx.env, ctx.params.slug);
  if (!e.cert_published) fail(403, 'ยังไม่เผยแพร่เกียรติบัตรของงานนี้');
  return json(await certSearch(ctx, e.id));
}

/** ค้นเกียรติบัตรทุกงาน (หน้า "ค้นหาเกียรติบัตร") · ส่งข้อมูลงาน + แม่แบบของงานที่อยู่ในหน้านี้มาด้วย ให้สร้าง PDF ได้ทันที */
export async function searchAllCertificates(ctx: Ctx) {
  const res = await certSearch(ctx, null);
  const ids = [...new Set(res.items.map((i) => i.event_id))];
  const events: Record<number, unknown> = {};
  if (ids.length) {
    const { results } = await ctx.env.DB.prepare(`SELECT * FROM events WHERE id IN (${ids.map(() => '?').join(',')})`)
      .bind(...ids)
      .all<EventRow>();
    for (const e of results) {
      const p = publicEvent(e);
      events[e.id] = {
        slug: p.slug,
        name: p.name,
        event_date: p.event_date,
        event_end_date: p.event_end_date,
        venue: p.venue,
        cert_default_award: p.cert_default_award,
        cert_rank_limit: p.cert_rank_limit,
        cert_template: p.cert_template,
        coach_cert_award: p.coach_cert_award,
        coach_cert_template: p.coach_cert_template,
      };
    }
  }
  return json({ ...res, events });
}

export async function listNews({ env, url }: Ctx) {
  const limit = Math.min(Number(url.searchParams.get('limit')) || 20, 50);
  return json(await cached(`news:${limit}`, 60_000, () => loadNews(env, limit)));
}

async function loadNews(env: Ctx['env'], limit: number) {
  const { results } = await env.DB.prepare(
    `SELECT n.id, n.title, n.body, n.cover_key, n.pinned, n.published_at, n.event_id, e.slug AS event_slug, e.name AS event_name
     FROM news n LEFT JOIN events e ON e.id = n.event_id
     WHERE n.published = 1 ORDER BY n.pinned DESC, n.published_at DESC LIMIT ?`,
  )
    .bind(limit)
    .all<{ body: string }>();
  // หน้ารายการส่งแค่ข้อความย่อ
  return results.map((n) => ({ ...n, body: n.body.slice(0, 220) }));
}

export async function getNews({ env, params }: Ctx) {
  const id = Number(params.id);
  return json(
    await cached(`news-item:${id}`, 60_000, async () => {
      const n = await env.DB.prepare(
        `SELECT n.*, e.slug AS event_slug, e.name AS event_name FROM news n LEFT JOIN events e ON e.id = n.event_id
         WHERE n.id = ? AND n.published = 1`,
      )
        .bind(id)
        .first();
      return n ?? fail(404, 'ไม่พบข่าวนี้');
    }),
  );
}

export async function getPublicFile({ env, params }: Ctx) {
  const key = params.key;
  if (!key.startsWith('pub/')) return new Response('not found', { status: 404 });
  return serveFile(env, key, true);
}

/**
 * ค้นด้วยเบอร์โทรอย่างเดียว (ไม่ต้องเข้าระบบ): เห็นว่ามีใบสมัครงานไหนบ้าง จำนวนคน สถานะ กำหนดส่งสลิป
 * ไม่เห็นชื่อ และไม่ได้รหัสใบสมัคร · การชำระเงิน/แนบสลิปต้องใช้รหัสใบสมัคร 6 ตัว หรือเข้าระบบ
 */
export async function lookupByPhone({ env, url }: Ctx) {
  const phone = normPhone(url.searchParams.get('phone'));
  const { results } = await env.DB.prepare(
    `SELECT r.status, r.amount, r.created_at, r.slip_key, r.reviewed_at, e.name AS event_name, e.slug AS event_slug,
            (SELECT COUNT(*) FROM participants p WHERE p.registration_id = r.id) AS participant_count
     FROM registrations r JOIN events e ON e.id = r.event_id
     WHERE r.contact_phone = ? ORDER BY r.created_at DESC LIMIT 30`,
  )
    .bind(phone)
    .all<RegistrationRow & { event_name: string; event_slug: string; participant_count: number }>();
  const hasAccount = !!(await env.DB.prepare('SELECT 1 FROM accounts WHERE phone = ?').bind(phone).first());
  return json({
    registrations: results
      .filter((r) => !isPayExpired(r))
      .map((r) => ({
        status: r.status,
        amount: r.amount,
        created_at: r.created_at,
        pay_deadline: payDeadline(r),
        event_name: r.event_name,
        event_slug: r.event_slug,
        participant_count: r.participant_count,
      })),
    has_account: hasAccount,
  });
}

async function regByCode(ctx: Ctx): Promise<RegistrationRow> {
  const code = str(ctx.params.code, 12).toUpperCase();
  const r = await ctx.env.DB.prepare('SELECT * FROM registrations WHERE code = ?').bind(code).first<RegistrationRow>();
  if (!r) return fail(404, 'ไม่พบใบสมัครนี้ ตรวจสอบรหัสอีกครั้ง (ใบสมัครที่ไม่ส่งสลิปภายใน 15 นาทีจะถูกลบอัตโนมัติ)');
  if (isPayExpired(r)) {
    await purgeExpired(ctx.env);
    fail(410, 'หมดเวลาชำระเงิน (ต้องส่งสลิปภายใน 15 นาทีหลังสมัคร) ใบสมัครนี้ถูกลบแล้ว กรุณาสมัครใหม่', 'pay_expired');
  }
  return r;
}

/** ใบสมัครเต็ม (ใครมีรหัสเห็นได้ · รหัสสุ่มเดายาก) */
export async function getRegistration(ctx: Ctx) {
  const r = await regByCode(ctx);
  const e = await ctx.env.DB.prepare('SELECT * FROM events WHERE id = ?').bind(r.event_id).first<EventRow>();
  if (!e) return fail(404, 'ไม่พบงานของใบสมัครนี้');
  const parts = (await participantsOf(ctx.env, [r.id])).get(r.id) ?? [];
  const teams = await teamMembers(ctx.env, parts.map((p) => p.team_id).filter((x): x is number => !!x));
  const settings = await getSettings(ctx.env);
  const pe = publicEvent(e);
  return json({
    code: r.code,
    status: r.status,
    amount: r.amount,
    contact_name: r.contact_name,
    contact_phone: r.contact_phone.replace(/^(\d{3})\d+(\d{3})$/, '$1-xxx-$2'),
    affiliation: r.affiliation,
    note: r.note,
    has_slip: !!r.slip_key,
    slip_uploaded_at: r.slip_uploaded_at,
    pay_deadline: payDeadline(r),
    reject_reason: r.reject_reason,
    created_at: r.created_at,
    participants: parts.map((p) => ({
      id: p.id,
      prefix: p.prefix,
      first_name: p.first_name,
      last_name: p.last_name,
      school: p.school,
      division_name: p.division_name,
      sport: p.sport,
      fee: p.fee,
      award: p.award,
      place: p.place,
      team: p.team_id
        ? {
            code: p.team_code,
            size: p.team_size,
            // คนสร้างทีม (คนแรก) เป็นคนจ่ายค่าสมัครต่อทีม
            paid: (teams.get(p.team_id) ?? [])[0]?.status === 'paid',
            creator: (teams.get(p.team_id) ?? [])[0]?.participant_id === p.id,
            // สมาชิกคนอื่นในทีม (เพื่อนร่วมทีมเห็นชื่อกันได้)
            others: (teams.get(p.team_id) ?? []).filter((m) => m.participant_id !== p.id).map((m) => ({ name: m.name, school: m.school })),
          }
        : null,
    })),
    event: {
      slug: pe.slug,
      name: pe.name,
      status: pe.status,
      event_date: pe.event_date,
      event_end_date: pe.event_end_date,
      venue: pe.venue,
      payment_note: pe.payment_note,
      cert_published: pe.cert_published,
      cert_default_award: pe.cert_default_award,
      cert_rank_limit: pe.cert_rank_limit,
      cert_template: pe.cert_template,
    },
    promptpay_id: settings.promptpay_id ?? '',
    promptpay_name: settings.promptpay_name ?? '',
  });
}

/** ผู้สมัครยกเลิกใบสมัครเอง: ได้เฉพาะใบที่ยังไม่ส่งสลิป (มีรหัสใบสมัคร = เจ้าของ เหมือนตอนส่งสลิป) */
export async function cancelRegistration(ctx: Ctx) {
  const r = await regByCode(ctx);
  if (r.status !== 'awaiting_payment' || r.slip_key)
    fail(400, 'ยกเลิกเองได้เฉพาะใบสมัครที่ยังไม่ส่งสลิป หากส่งสลิปแล้วต้องการยกเลิก กรุณาติดต่อผู้จัด', 'cannot_cancel');
  await deleteRegistrations(ctx.env, [r], r.account_id ? `account:${r.account_id}` : 'public', 'cancel_by_user', 'ผู้สมัครยกเลิกเอง (ยังไม่ส่งสลิป)');
  return json({ ok: true });
}

// ---------- นับผู้เข้าชม ----------
const BOT_UA = /bot|crawl|spider|slurp|preview|headless|lighthouse|facebookexternalhit|curl|wget|python|monitor/i;

/** นับผู้เข้าชม (เว็บส่งมา 1 ครั้งต่อแท็บ) · ไม่เก็บ IP: เก็บแฮชที่เปลี่ยนทุกวัน */
export async function hit(ctx: Ctx) {
  const ua = ctx.req.headers.get('user-agent') ?? '';
  if (!ua || BOT_UA.test(ua)) return new Response(null, { status: 204 });
  const day = bkkDay();
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${ctx.env.TOKEN_SECRET}|${day}|${ctx.ip}|${ua}`));
  const vid = [...new Uint8Array(digest).slice(0, 8)].map((b) => b.toString(16).padStart(2, '0')).join('');
  await ctx.env.DB.prepare('INSERT INTO visits (day, vid, hits) VALUES (?, ?, 1) ON CONFLICT (day, vid) DO UPDATE SET hits = hits + 1')
    .bind(day, vid)
    .run();
  return new Response(null, { status: 204 });
}

export async function uploadSlip(ctx: Ctx) {
  const r = await regByCode(ctx);
  if (r.status === 'paid') fail(400, 'ใบสมัครนี้ยืนยันการชำระเงินแล้ว');
  if (r.status === 'cancelled') fail(400, 'ใบสมัครนี้ถูกยกเลิกแล้ว');
  const up = await storeUpload(ctx.env, ctx.req, 'slips', IMAGE_TYPES, 6 * 1024 * 1024, `${r.code}-`);
  // สลิปเก่าไม่ลบ (เผื่อใช้ตรวจย้อนหลังเวลามีข้อโต้แย้ง) แค่บันทึก key ไว้ใน audit log
  await ctx.env.DB.prepare(
    "UPDATE registrations SET slip_key = ?, slip_uploaded_at = ?, status = 'pending_review', reject_reason = '' WHERE id = ?",
  )
    .bind(up.key, nowIso(), r.id)
    .run();
  await audit(ctx.env, 'public', 'slip_upload', 'registration', r.id, r.slip_key ? `previous=${r.slip_key}` : '');
  return json({ ok: true });
}
