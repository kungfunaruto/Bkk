import { bearer, checkGate, clearFails, hashPin, randomId, recordFail, safeEqual, signToken, verifyToken, type AdminToken } from './auth';
import { setAccountPhone } from './account';
import {
  bkkDay,
  divisionsWithCounts,
  eventSeatsTaken,
  getSettings,
  participantsOf,
  publicEvent,
  type EventRow,
  type RegStatus,
  type RegistrationRow,
} from './data';
import { DOC_TYPES, serveFile, storeUpload } from './files';
import { audit, fail, intOrNull, json, need, normPhone, nowIso, parseJson, readJson, str, type Ctx } from './http';

export async function adminLogin(ctx: Ctx) {
  const key = `admin:${ctx.ip}`;
  await checkGate(ctx.env, key);
  const { password } = await readJson<{ password?: string }>(ctx.req);
  const ok = !!ctx.env.ADMIN_PASSWORD && (await safeEqual(String(password ?? ''), ctx.env.ADMIN_PASSWORD));
  if (!ok) {
    await recordFail(ctx.env, key, 5, 10);
    return fail(401, 'รหัสผ่านไม่ถูกต้อง');
  }
  await clearFails(ctx.env, key);
  return json({ token: await signToken({ r: 'admin', exp: Date.now() + 12 * 3600_000 }, ctx.env.TOKEN_SECRET) });
}

export async function requireAdmin(ctx: Ctx) {
  const tok = await verifyToken<AdminToken>(bearer(ctx.req), ctx.env.TOKEN_SECRET);
  if (!tok || tok.r !== 'admin') fail(401, 'กรุณาเข้าสู่ระบบผู้จัด', 'admin_login_required');
}

// ---------- งาน ----------

export async function adminListEvents({ env }: Ctx) {
  const { results } = await env.DB.prepare(
    `SELECT e.id, e.slug, e.name, e.status, e.event_date, e.reg_open_at, e.reg_close_at, e.reg_closed, e.cert_published, e.capacity, e.pinned,
       (SELECT COUNT(*) FROM registrations r WHERE r.event_id = e.id AND r.status != 'cancelled') AS reg_count,
       (SELECT COUNT(*) FROM participants p JOIN registrations r ON r.id = p.registration_id
          WHERE p.event_id = e.id AND r.status != 'cancelled') AS participant_count,
       (SELECT COUNT(*) FROM registrations r WHERE r.event_id = e.id AND r.status = 'pending_review') AS pending_count,
       (SELECT COALESCE(SUM(amount), 0) FROM registrations r WHERE r.event_id = e.id AND r.status = 'paid') AS paid_total
     FROM events e ORDER BY COALESCE(e.event_date, e.created_at) DESC`,
  ).all();
  return json(results);
}

/**
 * หน้าภาพรวม: ผู้เข้าชม (30 วัน) · บัญชีผู้สมัคร · คนในระบบ · ผู้เข้าแข่งขันแยกกีฬา และแยกรุ่นของแต่ละงาน
 * ผู้เข้าชมนับไม่ซ้ำภายในวัน (ข้ามวันนับใหม่ เพราะไม่เก็บ IP)
 */
export async function adminStats({ env }: Ctx) {
  const DAY = 86400_000;
  const now = Date.now();
  const from30 = bkkDay(now - 29 * DAY);
  const todayStart = new Date(Date.parse(`${bkkDay(now)}T00:00:00+07:00`)).toISOString();
  const iso30 = new Date(now - 30 * DAY).toISOString();
  const ACTIVE = "r.status NOT IN ('cancelled', 'rejected')";
  const [daily, allTime, acc, people, byStatus, sports, events, divisions] = await env.DB.batch([
    env.DB.prepare('SELECT day, COUNT(*) AS visitors, SUM(hits) AS visits FROM visits WHERE day >= ? GROUP BY day ORDER BY day').bind(from30),
    env.DB.prepare('SELECT COUNT(*) AS visitors, COALESCE(SUM(hits), 0) AS visits, MIN(day) AS since FROM visits'),
    env.DB.prepare(
      `SELECT COUNT(*) AS total, COALESCE(SUM(last_seen_at >= ?), 0) AS today, COALESCE(SUM(last_seen_at >= ?), 0) AS active30,
              COALESCE(SUM(created_at >= ?), 0) AS new30 FROM accounts`,
    ).bind(todayStart, iso30, iso30),
    env.DB.prepare('SELECT COUNT(*) AS n FROM people WHERE archived = 0'),
    env.DB.prepare('SELECT r.status, COUNT(*) AS n FROM participants p JOIN registrations r ON r.id = p.registration_id GROUP BY r.status'),
    env.DB.prepare(
      `SELECT COALESCE(NULLIF(TRIM(d.sport), ''), 'ไม่ระบุกีฬา') AS sport, COUNT(*) AS total, COALESCE(SUM(r.status = 'paid'), 0) AS paid
       FROM participants p JOIN registrations r ON r.id = p.registration_id JOIN divisions d ON d.id = p.division_id
       WHERE ${ACTIVE} GROUP BY 1 ORDER BY total DESC`,
    ),
    env.DB.prepare(
      `SELECT e.id, e.name, e.status, e.event_date, e.capacity,
         (SELECT COUNT(*) FROM registrations r WHERE r.event_id = e.id AND ${ACTIVE}) AS regs,
         (SELECT COUNT(DISTINCT r.account_id) FROM registrations r WHERE r.event_id = e.id AND ${ACTIVE}) AS accounts,
         (SELECT COUNT(DISTINCT p.school) FROM participants p JOIN registrations r ON r.id = p.registration_id
            WHERE p.event_id = e.id AND ${ACTIVE} AND p.school != '') AS schools,
         (SELECT COALESCE(SUM(amount), 0) FROM registrations r WHERE r.event_id = e.id AND r.status = 'paid') AS paid_total
       FROM events e ORDER BY (e.status = 'published') DESC, COALESCE(e.event_date, e.created_at) DESC`,
    ),
    env.DB.prepare(
      `SELECT d.id, d.event_id, d.name, d.sport, d.team_size, d.capacity,
         COALESCE(SUM(r.status = 'paid'), 0) AS paid,
         COALESCE(SUM(r.status = 'pending_review'), 0) AS review,
         COALESCE(SUM(r.status = 'awaiting_payment'), 0) AS awaiting,
         COUNT(DISTINCT CASE WHEN ${ACTIVE} THEN p.team_id END) AS teams
       FROM divisions d
       LEFT JOIN participants p ON p.division_id = d.id
       LEFT JOIN registrations r ON r.id = p.registration_id
       GROUP BY d.id ORDER BY d.event_id, d.sort_order, d.id`,
    ),
    // เก็บสถิติผู้เข้าชมไว้ 400 วัน
    env.DB.prepare('DELETE FROM visits WHERE day < ?').bind(bkkDay(now - 400 * DAY)),
  ]);
  type DivStat = { id: number; event_id: number; name: string; sport: string; team_size: number; capacity: number | null; paid: number; review: number; awaiting: number; teams: number };
  const divs = divisions.results as DivStat[];
  const days = new Map((daily.results as { day: string; visitors: number; visits: number }[]).map((d) => [d.day, d]));
  const series = Array.from({ length: 30 }, (_, i) => {
    const day = bkkDay(now - (29 - i) * DAY);
    return { day, visitors: days.get(day)?.visitors ?? 0, visits: days.get(day)?.visits ?? 0 };
  });
  const sum = (n: number) => series.slice(-n).reduce((s, d) => s + d.visitors, 0);
  const status = Object.fromEntries((byStatus.results as { status: string; n: number }[]).map((x) => [x.status, x.n]));
  return json({
    visitors: { today: sum(1), d7: sum(7), d30: sum(30), ...(allTime.results[0] as { visitors: number; visits: number; since: string | null }), days: series },
    accounts: acc.results[0] as { total: number; today: number; active30: number; new30: number },
    people: (people.results[0] as { n: number }).n,
    entries: { paid: status.paid ?? 0, pending_review: status.pending_review ?? 0, awaiting_payment: status.awaiting_payment ?? 0 },
    sports: sports.results,
    events: (events.results as { id: number }[]).map((e) => ({ ...e, divisions: divs.filter((d) => d.event_id === e.id).map(({ event_id: _, ...d }) => d) })),
  });
}

// ---------- นักกีฬา (ภาพรวม) ----------
// นักกีฬา 1 คน = ชื่อ+นามสกุลเดียวกัน (ตัดคำนำหน้า ช่องว่าง จุด) ย้ายโรงเรียนก็ยังนับเป็นคนเดิม
// นับเฉพาะการลงแข่งที่ชำระแล้ว · วันที่ = วันแข่ง (ถ้าไม่มีใช้วันสมัคร)
const NAME_PREFIX = /^(ด\.?\s?ช\.?|ด\.?\s?ญ\.?|เด็กชาย|เด็กหญิง|นางสาว|น\.?\s?ส\.?|นาง|นาย|master|miss|mrs\.?|mr\.?|ms\.?)\s*/i;
const athleteKey = (first: string, last: string) => (first.trim().replace(NAME_PREFIX, '') + last).replace(/[\s.]+/g, '').toLowerCase();

export async function adminAthletes({ env }: Ctx) {
  const { results } = await env.DB.prepare(
    `SELECT p.prefix, p.first_name, p.last_name, p.school, d.name AS division, COALESCE(NULLIF(TRIM(d.sport), ''), 'ไม่ระบุกีฬา') AS sport,
       e.id AS event_id, e.name AS event_name, COALESCE(e.event_date, substr(r.created_at, 1, 10)) AS day
     FROM participants p
     JOIN registrations r ON r.id = p.registration_id AND r.status = 'paid'
     JOIN divisions d ON d.id = p.division_id
     JOIN events e ON e.id = p.event_id
     ORDER BY day, e.id`,
  ).all<{ prefix: string; first_name: string; last_name: string; school: string; division: string; sport: string; event_id: number; event_name: string; day: string }>();

  type Athlete = {
    name: string;
    school: string;
    divisions: string[];
    sports: Record<string, { first: string; last: string }>;
    first: string;
    last: string;
    first_event: number;
    last_event: number;
    events: number[];
  };
  const people = new Map<string, Athlete>();
  const events = new Map<number, { id: number; name: string; day: string; keys: Set<string> }>();
  for (const x of results) {
    const key = athleteKey(x.first_name, x.last_name);
    if (!key) continue;
    const ev = events.get(x.event_id) ?? { id: x.event_id, name: x.event_name, day: x.day, keys: new Set<string>() };
    ev.keys.add(key);
    events.set(x.event_id, ev);
    const name = `${x.prefix}${x.first_name} ${x.last_name}`.trim();
    let a = people.get(key);
    if (!a) {
      a = { name, school: x.school, divisions: [], sports: {}, first: x.day, last: x.day, first_event: x.event_id, last_event: x.event_id, events: [] };
      people.set(key, a);
    }
    // เรียงตามวันแล้ว: แถวหลังสุด = ข้อมูลล่าสุด
    if (a.last_event !== x.event_id) a.divisions = [];
    a.name = name;
    if (x.school) a.school = x.school;
    a.last = x.day;
    a.last_event = x.event_id;
    if (!a.divisions.includes(x.division)) a.divisions.push(x.division);
    if (!a.events.includes(x.event_id)) a.events.push(x.event_id);
    const s = a.sports[x.sport];
    if (s) s.last = x.day;
    else a.sports[x.sport] = { first: x.day, last: x.day };
  }
  const list = [...people.values()];
  return json({
    athletes: list.map(({ events: ev, ...a }) => ({ ...a, event_count: ev.length })),
    events: [...events.values()].map((e) => ({
      id: e.id,
      name: e.name,
      day: e.day,
      athletes: e.keys.size,
      new: list.filter((a) => a.first_event === e.id).length,
    })),
  });
}

export async function adminCreateEvent({ env, req }: Ctx) {
  const b = await readJson<{ name?: string }>(req);
  const name = need(b.name, 'ชื่องาน', 200);
  let slug = randomId(6);
  while (await env.DB.prepare('SELECT 1 FROM events WHERE slug = ?').bind(slug).first()) slug = randomId(6);
  const now = nowIso();
  const r = await env.DB.prepare('INSERT INTO events (slug, name, created_at, updated_at) VALUES (?, ?, ?, ?)')
    .bind(slug, name, now, now)
    .run();
  await audit(env, 'admin', 'event_create', 'event', r.meta.last_row_id, name);
  return json({ id: r.meta.last_row_id });
}

async function eventById(ctx: Ctx): Promise<EventRow> {
  const e = await ctx.env.DB.prepare('SELECT * FROM events WHERE id = ?').bind(Number(ctx.params.id)).first<EventRow>();
  return e ?? fail(404, 'ไม่พบงาน');
}

export async function adminGetEvent(ctx: Ctx) {
  const e = await eventById(ctx);
  const divisions = await divisionsWithCounts(ctx.env, e.id);
  return json({ ...publicEvent(e), divisions, seats_taken: await eventSeatsTaken(ctx.env, e.id) });
}

const isoOrNull = (v: unknown) => {
  const s = str(v, 40);
  if (!s) return null;
  const t = Date.parse(s);
  return Number.isFinite(t) ? new Date(t).toISOString() : fail(400, 'รูปแบบวันเวลาไม่ถูกต้อง');
};
const dateOrNull = (v: unknown) => {
  const s = str(v, 10);
  if (!s) return null;
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : fail(400, 'รูปแบบวันที่ไม่ถูกต้อง');
};
const jsonField = (v: unknown, max = 50_000) => {
  if (v === null || v === undefined) return null;
  const s = JSON.stringify(v);
  if (s.length > max) fail(400, 'ข้อมูลใหญ่เกินไป');
  return s;
};

/** ตารางเงินรางวัล: ตรวจรูปแบบ ตัดค่าที่ไม่รู้จัก · ไม่มีอันดับหรือรุ่น = NULL */
export function prizesField(v: unknown): string | null {
  if (!v || typeof v !== 'object') return null;
  const b = v as Record<string, unknown>;
  const id = (x: unknown) => str(x, 12).replace(/[^a-z0-9]/gi, '');
  const arr = (x: unknown) => (Array.isArray(x) ? (x as Record<string, unknown>[]) : []).filter((o) => o && typeof o === 'object');
  const places = arr(b.places)
    .slice(0, 40)
    .map((p) => ({ id: id(p.id), label: str(p.label, 60) }))
    .filter((p) => p.id);
  const groups = arr(b.groups)
    .slice(0, 40)
    .map((g) => ({
      id: id(g.id),
      label: str(g.label, 120),
      sport: str(g.sport, 60),
      division_ids: (Array.isArray(g.division_ids) ? g.division_ids : [])
        .map(Number)
        .filter((n) => Number.isInteger(n) && n > 0)
        .slice(0, 40),
    }))
    .filter((g) => g.id);
  if (!places.length && !groups.length) return null;
  const pids = new Set(places.map((p) => p.id));
  const gids = new Set(groups.map((g) => g.id));
  const cells: Record<string, { amount: number | null; item: string }> = {};
  if (b.cells && typeof b.cells === 'object')
    for (const [k, raw] of Object.entries(b.cells as Record<string, unknown>)) {
      const [p, g] = k.split(':');
      if (!pids.has(p) || !gids.has(g) || !raw || typeof raw !== 'object') continue;
      const c = raw as { amount?: unknown; item?: unknown };
      const n = intOrNull(c.amount);
      const amount = n !== null && n >= 0 ? Math.min(n, 100_000_000) : null;
      const item = str(c.item, 120);
      if (amount === null && !item) continue;
      cells[k] = { amount, item };
    }
  return jsonField(
    { layout: b.layout === 'places-down' ? 'places-down' : 'places-across', places, groups, cells, notes: str(b.notes, 2000) },
    200_000,
  );
}

const posIntOrNull = (v: unknown) => {
  const n = intOrNull(v);
  return n && n > 0 ? n : null;
};

export async function adminUpdateEvent(ctx: Ctx) {
  const e = await eventById(ctx);
  const b = await readJson<Record<string, unknown>>(ctx.req);
  const slug = str(b.slug ?? e.slug, 60).toLowerCase();
  if (!/^[a-z0-9][a-z0-9-]{1,58}$/.test(slug)) fail(400, 'ลิงก์งาน (slug) ใช้ได้เฉพาะ a-z 0-9 และ - อย่างน้อย 2 ตัว');
  const dup = await ctx.env.DB.prepare('SELECT 1 FROM events WHERE slug = ? AND id != ?').bind(slug, e.id).first();
  if (dup) fail(409, 'ลิงก์งานนี้ถูกใช้แล้ว');
  const status = str(b.status ?? e.status, 20);
  if (!['draft', 'published', 'finished'].includes(status)) fail(400, 'สถานะงานไม่ถูกต้อง');
  const has = (k: string) => Object.prototype.hasOwnProperty.call(b, k);

  await ctx.env.DB.prepare(
    `UPDATE events SET slug = ?, name = ?, status = ?, event_date = ?, event_end_date = ?, venue = ?, summary = ?, description = ?,
       poster_key = ?, reg_open_at = ?, reg_close_at = ?, reg_closed = ?, list_publish_at = ?, allow_multi_division = ?, capacity = ?, payment_note = ?, pinned = ?,
       cert_published = ?, cert_default_award = ?, cert_template = ?, cert_rank_limit = ?, coach_cert_template = ?, coach_cert_award = ?, prizes = ?, results = ?, gallery = ?, attachments = ?, updated_at = ?
     WHERE id = ?`,
  )
    .bind(
      slug,
      has('name') ? need(b.name, 'ชื่องาน', 200) : e.name,
      status,
      has('event_date') ? dateOrNull(b.event_date) : e.event_date,
      has('event_end_date') ? dateOrNull(b.event_end_date) : e.event_end_date,
      has('venue') ? str(b.venue, 300) : e.venue,
      has('summary') ? str(b.summary, 500) : e.summary,
      has('description') ? str(b.description, 20_000) : e.description,
      has('poster_key') ? str(b.poster_key, 200) || null : e.poster_key,
      has('reg_open_at') ? isoOrNull(b.reg_open_at) : e.reg_open_at,
      has('reg_close_at') ? isoOrNull(b.reg_close_at) : e.reg_close_at,
      has('reg_closed') ? (b.reg_closed ? 1 : 0) : e.reg_closed,
      has('list_publish_at') ? isoOrNull(b.list_publish_at) : e.list_publish_at,
      has('allow_multi_division') ? (b.allow_multi_division ? 1 : 0) : e.allow_multi_division,
      has('capacity') ? posIntOrNull(b.capacity) : e.capacity,
      has('payment_note') ? str(b.payment_note, 1000) : e.payment_note,
      has('pinned') ? (b.pinned ? 1 : 0) : e.pinned,
      has('cert_published') ? (b.cert_published ? 1 : 0) : e.cert_published,
      has('cert_default_award') ? str(b.cert_default_award, 200) : e.cert_default_award,
      has('cert_template') ? jsonField(b.cert_template) : e.cert_template,
      has('cert_rank_limit') ? posIntOrNull(b.cert_rank_limit) : e.cert_rank_limit,
      has('coach_cert_template') ? jsonField(b.coach_cert_template) : e.coach_cert_template,
      has('coach_cert_award') ? str(b.coach_cert_award, 200) : e.coach_cert_award,
      has('prizes') ? prizesField(b.prizes) : e.prizes,
      has('results') ? str(b.results, 20_000) : e.results,
      has('gallery') ? jsonField(Array.isArray(b.gallery) ? b.gallery.map((k) => str(k, 200)).filter(Boolean).slice(0, 60) : []) : e.gallery,
      has('attachments')
        ? jsonField(
            Array.isArray(b.attachments)
              ? (b.attachments as { key?: string; name?: string }[])
                  .map((a) => ({ key: str(a.key, 200), name: str(a.name, 120) }))
                  .filter((a) => a.key)
                  .slice(0, 20)
              : [],
          )
        : e.attachments,
      nowIso(),
      e.id,
    )
    .run();
  await audit(ctx.env, 'admin', 'event_update', 'event', e.id, Object.keys(b).join(','));
  return json({ ok: true });
}

export async function adminDeleteEvent(ctx: Ctx) {
  const e = await eventById(ctx);
  const n = await ctx.env.DB.prepare('SELECT COUNT(*) AS n FROM registrations WHERE event_id = ?').bind(e.id).first<{ n: number }>();
  if (n && n.n > 0) fail(400, 'งานนี้มีใบสมัครแล้ว ลบไม่ได้ (เปลี่ยนสถานะเป็น "ร่าง" เพื่อซ่อนแทน)');
  await ctx.env.DB.batch([
    ctx.env.DB.prepare('DELETE FROM divisions WHERE event_id = ?').bind(e.id),
    ctx.env.DB.prepare('UPDATE news SET event_id = NULL WHERE event_id = ?').bind(e.id),
    ctx.env.DB.prepare('DELETE FROM events WHERE id = ?').bind(e.id),
  ]);
  await audit(ctx.env, 'admin', 'event_delete', 'event', e.id, e.name);
  return json({ ok: true });
}

/** บันทึกรุ่นทั้งชุด (เพิ่ม/แก้/ลบ) · รุ่นที่มีผู้สมัครแล้วลบไม่ได้ */
export async function adminSaveDivisions(ctx: Ctx) {
  const e = await eventById(ctx);
  const b = await readJson<{
    divisions?: {
      id?: number;
      name?: string;
      sport?: string;
      description?: string;
      fee?: number;
      capacity?: number | null;
      team_size?: number;
      school_required?: boolean | number;
    }[];
  }>(ctx.req);
  const list = Array.isArray(b.divisions) ? b.divisions : [];
  if (list.length > 40) fail(400, 'รุ่นมากเกินไป');
  const current = await divisionsWithCounts(ctx.env, e.id);
  const keep = new Set(list.map((d) => Number(d.id)).filter(Boolean));
  const stmts: D1PreparedStatement[] = [];
  for (const d of current) {
    if (!keep.has(d.id)) {
      if (d.taken > 0) fail(400, `รุ่น "${d.name}" มีผู้สมัครแล้ว ลบไม่ได้`);
      const any = await ctx.env.DB.prepare('SELECT 1 FROM participants WHERE division_id = ?').bind(d.id).first();
      if (any) fail(400, `รุ่น "${d.name}" มีใบสมัคร (ที่ยกเลิกแล้ว) อ้างถึงอยู่ ลบไม่ได้`);
      stmts.push(ctx.env.DB.prepare('DELETE FROM divisions WHERE id = ?').bind(d.id));
    }
  }
  list.forEach((d, i) => {
    const name = need(d.name, 'ชื่อรุ่น', 120);
    const fee = Math.max(0, intOrNull(d.fee) ?? 0);
    const cap = intOrNull(d.capacity);
    const capacity = cap && cap > 0 ? cap : null;
    const desc = str(d.description, 500);
    const sport = str(d.sport, 60);
    const teamSize = Math.min(5, Math.max(1, intOrNull(d.team_size) ?? 1));
    const schoolReq = d.school_required === undefined ? 1 : d.school_required ? 1 : 0;
    const cur = d.id ? current.find((c) => c.id === Number(d.id)) : undefined;
    if (cur) {
      // เปลี่ยนเดี่ยว ↔ ทีม หลังมีผู้สมัครแล้วจะทำให้ข้อมูลทีมเพี้ยน
      if (cur.team_size !== teamSize && cur.taken > 0) fail(400, `รุ่น "${cur.name}" มีผู้สมัครแล้ว เปลี่ยนจำนวนคนต่อทีมไม่ได้`);
      stmts.push(
        ctx.env.DB.prepare(
          'UPDATE divisions SET name = ?, sport = ?, description = ?, fee = ?, capacity = ?, team_size = ?, school_required = ?, sort_order = ? WHERE id = ?',
        ).bind(name, sport, desc, fee, capacity, teamSize, schoolReq, i, cur.id),
      );
    } else {
      stmts.push(
        ctx.env.DB.prepare(
          'INSERT INTO divisions (event_id, name, sport, description, fee, capacity, team_size, school_required, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
        ).bind(e.id, name, sport, desc, fee, capacity, teamSize, schoolReq, i),
      );
    }
  });
  if (stmts.length) await ctx.env.DB.batch(stmts);
  await audit(ctx.env, 'admin', 'divisions_save', 'event', e.id, `${list.length} divisions`);
  return json({ divisions: await divisionsWithCounts(ctx.env, e.id) });
}

// ---------- ใบสมัคร ----------

export async function adminListRegistrations(ctx: Ctx) {
  const e = await eventById(ctx);
  const { results } = await ctx.env.DB.prepare('SELECT * FROM registrations WHERE event_id = ? ORDER BY created_at DESC')
    .bind(e.id)
    .all<RegistrationRow>();
  const parts = await participantsOf(ctx.env, results.map((r) => r.id));
  return json(results.map((r) => ({ ...r, participants: parts.get(r.id) ?? [] })));
}

/** คิวรอตรวจสลิปของทุกงาน */
export async function adminPendingSlips({ env }: Ctx) {
  const { results } = await env.DB.prepare(
    `SELECT r.*, e.name AS event_name FROM registrations r JOIN events e ON e.id = r.event_id
     WHERE r.status = 'pending_review' ORDER BY r.slip_uploaded_at`,
  ).all<RegistrationRow>();
  const parts = await participantsOf(env, results.map((r) => r.id));
  return json(results.map((r) => ({ ...r, participants: parts.get(r.id) ?? [] })));
}

export async function adminSetRegistrationStatus(ctx: Ctx) {
  const id = Number(ctx.params.id);
  const r = await ctx.env.DB.prepare('SELECT * FROM registrations WHERE id = ?').bind(id).first<RegistrationRow>();
  if (!r) return fail(404, 'ไม่พบใบสมัคร');
  const b = await readJson<{ status?: RegStatus; reason?: string }>(ctx.req);
  const status = b.status;
  if (!status || !['awaiting_payment', 'pending_review', 'paid', 'rejected', 'cancelled'].includes(status)) fail(400, 'สถานะไม่ถูกต้อง');
  const reason = status === 'rejected' ? need(b.reason, 'เหตุผลที่ปฏิเสธ', 300) : '';
  if (status !== 'cancelled' && r.status === 'cancelled') {
    // กู้ใบสมัครที่ยกเลิก: ตรวจว่ารุ่นยังไม่เต็ม
    const parts = (await participantsOf(ctx.env, [r.id])).get(r.id) ?? [];
    const divs = new Map((await divisionsWithCounts(ctx.env, r.event_id)).map((d) => [d.id, d]));
    const add = new Map<number, number>();
    for (const p of parts) add.set(p.division_id, (add.get(p.division_id) ?? 0) + 1);
    for (const [dId, n] of add) {
      const d = divs.get(dId);
      if (d && d.capacity !== null && d.taken + n > d.capacity) fail(409, `รุ่น "${d.name}" เต็มแล้ว กู้ใบสมัครไม่ได้`);
    }
  }
  await ctx.env.DB.prepare('UPDATE registrations SET status = ?, reject_reason = ?, reviewed_at = ? WHERE id = ?')
    .bind(status, reason, nowIso(), id)
    .run();
  await audit(ctx.env, 'admin', `status_${status}`, 'registration', id, reason);
  return json({ ok: true });
}

export async function adminUpdateRegistration(ctx: Ctx) {
  const id = Number(ctx.params.id);
  const b = await readJson<{ contact_name?: string; contact_email?: string; affiliation?: string; note?: string }>(ctx.req);
  const r = await ctx.env.DB.prepare('UPDATE registrations SET contact_name = ?, contact_email = ?, affiliation = ?, note = ? WHERE id = ?')
    .bind(need(b.contact_name, 'ชื่อผู้ติดต่อ', 120), str(b.contact_email, 120), str(b.affiliation, 150), str(b.note, 500), id)
    .run();
  if (!r.meta.changes) fail(404, 'ไม่พบใบสมัคร');
  await audit(ctx.env, 'admin', 'registration_update', 'registration', id);
  return json({ ok: true });
}

export async function adminSlip(ctx: Ctx) {
  const r = await ctx.env.DB.prepare('SELECT slip_key FROM registrations WHERE id = ?').bind(Number(ctx.params.id)).first<{ slip_key: string | null }>();
  if (!r?.slip_key) return fail(404, 'ยังไม่มีสลิป');
  return serveFile(ctx.env, r.slip_key, false);
}

/** แก้ผู้เข้าแข่งขัน (ชื่อสะกดผิด ย้ายรุ่น รางวัล) */
export async function adminUpdateParticipant(ctx: Ctx) {
  const id = Number(ctx.params.id);
  const p = await ctx.env.DB.prepare('SELECT * FROM participants WHERE id = ?')
    .bind(id)
    .first<{ event_id: number; division_id: number; team_id: number | null }>();
  if (!p) return fail(404, 'ไม่พบผู้เข้าแข่งขัน');
  const b = await readJson<{ prefix?: string; first_name?: string; last_name?: string; school?: string; division_id?: number; award?: string }>(ctx.req);
  const divId = Number(b.division_id ?? p.division_id);
  const d = await ctx.env.DB.prepare('SELECT team_size FROM divisions WHERE id = ? AND event_id = ?')
    .bind(divId, p.event_id)
    .first<{ team_size: number }>();
  if (!d) return fail(400, 'รุ่นไม่ถูกต้อง');
  if (divId !== p.division_id && (p.team_id || d.team_size > 1))
    fail(400, 'ย้ายเข้าหรือออกจากรุ่นทีมไม่ได้ (ทีมผูกกับรุ่น) ให้ยกเลิกใบสมัครแล้วสมัครใหม่');
  await ctx.env.DB.prepare(
    'UPDATE participants SET prefix = ?, first_name = ?, last_name = ?, school = ?, division_id = ?, award = ? WHERE id = ?',
  )
    .bind(str(b.prefix, 30), need(b.first_name, 'ชื่อ', 80), need(b.last_name, 'นามสกุล', 80), str(b.school, 150), divId, str(b.award, 200), id)
    .run();
  await audit(ctx.env, 'admin', 'participant_update', 'participant', id);
  return json({ ok: true });
}

/** บันทึกรางวัลหลายคนพร้อมกัน */
export async function adminSaveAwards(ctx: Ctx) {
  const e = await eventById(ctx);
  const b = await readJson<{ awards?: { id: number; award: string }[] }>(ctx.req);
  const list = Array.isArray(b.awards) ? b.awards.slice(0, 3000) : [];
  const stmts = list.map((a) =>
    ctx.env.DB.prepare('UPDATE participants SET award = ? WHERE id = ? AND event_id = ?').bind(str(a.award, 200), Number(a.id), e.id),
  );
  for (let i = 0; i < stmts.length; i += 100) await ctx.env.DB.batch(stmts.slice(i, i + 100));
  await audit(ctx.env, 'admin', 'awards_save', 'event', e.id, `${list.length}`);
  return json({ ok: true });
}

/** บันทึกอันดับ (จากการวางตาราง Excel) · place = null ล้างอันดับ · clear_divisions = ล้างอันดับเดิมของรุ่นเหล่านี้ก่อน */
export async function adminSavePlaces(ctx: Ctx) {
  const e = await eventById(ctx);
  const b = await readJson<{ places?: { id: number; place: number | null }[]; clear_divisions?: number[] }>(ctx.req);
  const list = Array.isArray(b.places) ? b.places.slice(0, 5000) : [];
  const clear = Array.isArray(b.clear_divisions) ? b.clear_divisions.map(Number).filter(Number.isFinite).slice(0, 200) : [];
  const stmts = [
    ...clear.map((d) => ctx.env.DB.prepare('UPDATE participants SET place = NULL WHERE event_id = ? AND division_id = ?').bind(e.id, d)),
    ...list.map((x) => {
      const place = intOrNull(x.place);
      return ctx.env.DB.prepare('UPDATE participants SET place = ? WHERE id = ? AND event_id = ?').bind(
        place && place > 0 && place < 100_000 ? place : null,
        Number(x.id),
        e.id,
      );
    }),
  ];
  for (let i = 0; i < stmts.length; i += 100) await ctx.env.DB.batch(stmts.slice(i, i + 100));
  await audit(ctx.env, 'admin', 'places_save', 'event', e.id, `${list.length} คน, ล้าง ${clear.length} รุ่น`);
  return json({ ok: true });
}

// ---------- ครูผู้ฝึกสอน (เกียรติบัตรครู) ----------

export async function adminListCoaches(ctx: Ctx) {
  const e = await eventById(ctx);
  const { results } = await ctx.env.DB.prepare('SELECT id, name, school, award FROM coaches WHERE event_id = ? ORDER BY id').bind(e.id).all();
  return json(results);
}

/** แทนรายชื่อครูทั้งหมดของงาน (ผู้จัดวางจาก Excel แล้วแก้ในตาราง) */
export async function adminSaveCoaches(ctx: Ctx) {
  const e = await eventById(ctx);
  const b = await readJson<{ coaches?: { name?: string; school?: string; award?: string }[] }>(ctx.req);
  const list = (Array.isArray(b.coaches) ? b.coaches : [])
    .map((c) => ({ name: str(c.name, 150), school: str(c.school, 150), award: str(c.award, 200) }))
    .filter((c) => c.name)
    .slice(0, 2000);
  const stmts = [
    ctx.env.DB.prepare('DELETE FROM coaches WHERE event_id = ?').bind(e.id),
    ...list.map((c) => ctx.env.DB.prepare('INSERT INTO coaches (event_id, name, school, award) VALUES (?, ?, ?, ?)').bind(e.id, c.name, c.school, c.award)),
  ];
  for (let i = 0; i < stmts.length; i += 100) await ctx.env.DB.batch(stmts.slice(i, i + 100));
  await audit(ctx.env, 'admin', 'coaches_save', 'event', e.id, `${list.length}`);
  return json({ ok: true, count: list.length });
}

// ---------- สินค้า (หน้าแรก) ----------

export async function adminListProducts({ env }: Ctx) {
  const { results } = await env.DB.prepare('SELECT * FROM products ORDER BY sort_order, id').all<{ images: string }>();
  return json(results.map((p) => ({ ...p, images: safeKeys(p.images) })));
}

function safeKeys(s: string | null): string[] {
  try {
    const a = JSON.parse(s || '[]');
    return Array.isArray(a) ? a.filter((x): x is string => typeof x === 'string').slice(0, 12) : [];
  } catch {
    return [];
  }
}

function productFields(b: Record<string, unknown>) {
  const price = intOrNull(b.price);
  return {
    name: need(b.name, 'ชื่อสินค้า', 150),
    description: str(b.description, 5000),
    price: price !== null && price >= 0 ? price : null,
    image_key: str(b.image_key, 200) || null,
    images: JSON.stringify(Array.isArray(b.images) ? b.images.map((k) => str(k, 200)).filter(Boolean).slice(0, 12) : []),
    sort_order: intOrNull(b.sort_order) ?? 0,
    published: b.published === false || b.published === 0 ? 0 : 1,
  };
}

export async function adminCreateProduct(ctx: Ctx) {
  const p = productFields(await readJson(ctx.req));
  const now = nowIso();
  const r = await ctx.env.DB.prepare(
    'INSERT INTO products (name, description, price, image_key, images, sort_order, published, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
  )
    .bind(p.name, p.description, p.price, p.image_key, p.images, p.sort_order, p.published, now, now)
    .run();
  await audit(ctx.env, 'admin', 'product_create', 'product', r.meta.last_row_id);
  return json({ id: r.meta.last_row_id });
}

export async function adminUpdateProduct(ctx: Ctx) {
  const id = Number(ctx.params.id);
  const p = productFields(await readJson(ctx.req));
  const r = await ctx.env.DB.prepare(
    'UPDATE products SET name = ?, description = ?, price = ?, image_key = ?, images = ?, sort_order = ?, published = ?, updated_at = ? WHERE id = ?',
  )
    .bind(p.name, p.description, p.price, p.image_key, p.images, p.sort_order, p.published, nowIso(), id)
    .run();
  if (!r.meta.changes) fail(404, 'ไม่พบสินค้า');
  await audit(ctx.env, 'admin', 'product_update', 'product', id);
  return json({ ok: true });
}

export async function adminDeleteProduct(ctx: Ctx) {
  const id = Number(ctx.params.id);
  await ctx.env.DB.prepare('DELETE FROM products WHERE id = ?').bind(id).run();
  await audit(ctx.env, 'admin', 'product_delete', 'product', id);
  return json({ ok: true });
}

// ---------- บัญชีผู้สมัคร ----------

export async function adminSearchAccounts({ env, url }: Ctx) {
  const q = str(url.searchParams.get('q'), 60);
  const like = `%${q.replace(/[%_]/g, '')}%`;
  const { results } = await env.DB.prepare(
    `SELECT a.id, a.phone, a.contact_name, a.email, a.affiliation, a.locked_until, a.pin_reset_until, a.created_at,
       (SELECT COUNT(*) FROM people p WHERE p.account_id = a.id AND p.archived = 0) AS people_count,
       (SELECT COUNT(*) FROM registrations r WHERE r.account_id = a.id) AS reg_count
     FROM accounts a WHERE ? = '' OR a.phone LIKE ? OR a.contact_name LIKE ? OR a.affiliation LIKE ?
       OR EXISTS (SELECT 1 FROM registrations r WHERE r.account_id = a.id AND r.code = ?)
       OR EXISTS (SELECT 1 FROM people p WHERE p.account_id = a.id AND p.first_name || ' ' || p.last_name LIKE ?)
     ORDER BY a.created_at DESC LIMIT 100`,
  )
    .bind(q, like, like, like, q.toUpperCase(), like)
    .all();
  return json(results);
}

/** แก้เบอร์โทรของบัญชี (ผู้สมัครกรอกเบอร์ผิด แล้วโทรมาแจ้ง) */
export async function adminSetPhone(ctx: Ctx) {
  const a = await ctx.env.DB.prepare('SELECT id, phone FROM accounts WHERE id = ?').bind(Number(ctx.params.id)).first<{ id: number; phone: string }>();
  if (!a) return fail(404, 'ไม่พบบัญชี');
  const { phone } = await readJson<{ phone?: string }>(ctx.req);
  const p = normPhone(phone);
  if (p !== a.phone) await setAccountPhone(ctx, a, p, 'admin');
  return json({ ok: true, phone: p });
}

/** รีเซ็ต PIN → PIN ชั่วคราวให้แอดมินแจ้งผู้สมัคร (token เดิมทุกเครื่องใช้ไม่ได้) */
const PIN_RESET_DAYS = 3;

/** รีเซ็ต PIN: PIN เดิมใช้ไม่ได้ และผู้สมัครตั้ง PIN ใหม่เองตอนเข้าระบบครั้งถัดไป (ภายใน 3 วัน) */
export async function adminResetPin(ctx: Ctx) {
  const id = Number(ctx.params.id);
  const salt = randomId(16);
  const until = new Date(Date.now() + PIN_RESET_DAYS * 86400_000).toISOString();
  const r = await ctx.env.DB.prepare(
    'UPDATE accounts SET pin_hash = ?, pin_salt = ?, pin_fails = 0, locked_until = NULL, pin_reset_until = ? WHERE id = ?',
  )
    .bind(await hashPin(randomId(24), salt, ctx.env.PIN_PEPPER), salt, until, id)
    .run();
  if (!r.meta.changes) fail(404, 'ไม่พบบัญชี');
  await audit(ctx.env, 'admin', 'pin_reset', 'account', id);
  return json({ until });
}

// ---------- ข่าว ----------

export async function adminListNews({ env }: Ctx) {
  const { results } = await env.DB.prepare(
    'SELECT n.*, e.name AS event_name FROM news n LEFT JOIN events e ON e.id = n.event_id ORDER BY n.pinned DESC, n.published_at DESC',
  ).all();
  return json(results);
}

function newsFields(b: Record<string, unknown>) {
  return {
    title: need(b.title, 'หัวข้อข่าว', 200),
    body: str(b.body, 20_000),
    cover_key: str(b.cover_key, 200) || null,
    event_id: intOrNull(b.event_id),
    /** ปักหมุดเลือกที่หน้าตั้งค่า: แก้ข่าวไม่ส่งค่านี้มา = คงค่าเดิม */
    pinned: b.pinned === undefined ? null : b.pinned ? 1 : 0,
    published: b.published === false ? 0 : 1,
    published_at: isoOrNull(b.published_at) ?? nowIso(),
  };
}

export async function adminCreateNews(ctx: Ctx) {
  const n = newsFields(await readJson(ctx.req));
  const now = nowIso();
  const r = await ctx.env.DB.prepare(
    'INSERT INTO news (title, body, cover_key, event_id, pinned, published, published_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
  )
    .bind(n.title, n.body, n.cover_key, n.event_id, n.pinned ?? 0, n.published, n.published_at, now, now)
    .run();
  return json({ id: r.meta.last_row_id });
}

export async function adminUpdateNews(ctx: Ctx) {
  const n = newsFields(await readJson(ctx.req));
  const r = await ctx.env.DB.prepare(
    'UPDATE news SET title = ?, body = ?, cover_key = ?, event_id = ?, pinned = COALESCE(?, pinned), published = ?, published_at = ?, updated_at = ? WHERE id = ?',
  )
    .bind(n.title, n.body, n.cover_key, n.event_id, n.pinned, n.published, n.published_at, nowIso(), Number(ctx.params.id))
    .run();
  if (!r.meta.changes) fail(404, 'ไม่พบข่าว');
  return json({ ok: true });
}

/** ปักหมุด (หน้าตั้งค่า): ส่งรายการ id ที่ปักหมุดทั้งหมด ที่ไม่อยู่ในรายการ = เลิกปักหมุด */
export async function adminSavePins(ctx: Ctx) {
  const b = await readJson<{ events?: unknown[]; news?: unknown[] }>(ctx.req);
  const ids = (x: unknown[] | undefined) => JSON.stringify((Array.isArray(x) ? x : []).map(Number).filter((n) => Number.isInteger(n) && n > 0).slice(0, 50));
  await ctx.env.DB.batch([
    ctx.env.DB.prepare('UPDATE events SET pinned = (id IN (SELECT value FROM json_each(?)))').bind(ids(b.events)),
    ctx.env.DB.prepare('UPDATE news SET pinned = (id IN (SELECT value FROM json_each(?)))').bind(ids(b.news)),
  ]);
  await audit(ctx.env, 'admin', 'pins_save', 'settings', null, `events=${ids(b.events)} news=${ids(b.news)}`);
  return json({ ok: true });
}

export async function adminDeleteNews(ctx: Ctx) {
  await ctx.env.DB.prepare('DELETE FROM news WHERE id = ?').bind(Number(ctx.params.id)).run();
  return json({ ok: true });
}

// ---------- ตั้งค่า / อัปโหลด ----------

/** ข้อความหน้าแรก (ยาวได้มากกว่าค่าอื่น) */
const HOME_KEYS = ['home_title', 'home_intro', ...[1, 2, 3, 4].flatMap((i) => [`svc${i}_title`, `svc${i}_text`])];
const SETTING_KEYS = [
  ...HOME_KEYS,
  'site_name',
  'site_tagline',
  'promptpay_id',
  'promptpay_name',
  'contact_phone',
  'contact_line',
  'contact_facebook',
  'contact_email',
];

export async function adminGetSettings({ env }: Ctx) {
  return json(await getSettings(env));
}

export async function adminSaveSettings(ctx: Ctx) {
  const b = await readJson<Record<string, unknown>>(ctx.req);
  const pp = str(b.promptpay_id, 20).replace(/\D/g, '');
  if (pp && !/^(0\d{9}|\d{13}|\d{15})$/.test(pp)) fail(400, 'PromptPay ต้องเป็นเบอร์มือถือ 10 หลัก เลขบัตรประชาชน/ผู้เสียภาษี 13 หลัก หรือ e-Wallet 15 หลัก');
  const stmts = SETTING_KEYS.filter((k) => k in b).map((k) =>
    ctx.env.DB.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').bind(
      k,
      k === 'promptpay_id' ? pp : str(b[k], k === 'home_intro' || k.endsWith('_text') ? 400 : 300),
    ),
  );
  if (stmts.length) await ctx.env.DB.batch(stmts);
  await audit(ctx.env, 'admin', 'settings_save', 'settings', null);
  return json({ ok: true });
}

export async function adminUpload(ctx: Ctx) {
  const up = await storeUpload(ctx.env, ctx.req, 'pub', DOC_TYPES, 15 * 1024 * 1024);
  return json(up);
}

export async function adminAudit({ env }: Ctx) {
  const { results } = await env.DB.prepare('SELECT * FROM audit_log ORDER BY id DESC LIMIT 200').all();
  return json(results);
}

// ---------- เทมเพลต (รุ่น · เงินรางวัล · เกียรติบัตร) ตั้งชื่อเก็บไว้ใช้ซ้ำ ----------

const TEMPLATE_KINDS = ['divisions', 'prizes', 'certificates'] as const;
type TemplateKind = (typeof TEMPLATE_KINDS)[number];
const kindOf = (v: unknown): TemplateKind => {
  const k = str(v, 20) as TemplateKind;
  return TEMPLATE_KINDS.includes(k) ? k : fail(400, 'ชนิดเทมเพลตไม่ถูกต้อง');
};
const templateData = (v: unknown) => {
  if (!v || typeof v !== 'object') fail(400, 'ไม่มีข้อมูลเทมเพลต');
  return jsonField(v, 300_000)!;
};

export async function adminListTemplates({ env, url }: Ctx) {
  const k = url.searchParams.get('kind');
  const { results } = await env.DB.prepare(
    `SELECT id, kind, name, data, created_at, updated_at FROM templates ${k ? 'WHERE kind = ?' : ''} ORDER BY kind, name COLLATE NOCASE`,
  )
    .bind(...(k ? [kindOf(k)] : []))
    .all<{ id: number; kind: string; name: string; data: string; created_at: string; updated_at: string }>();
  return json(results.map((t) => ({ ...t, data: parseJson(t.data, {}) })));
}

export async function adminCreateTemplate(ctx: Ctx) {
  const b = await readJson<Record<string, unknown>>(ctx.req);
  const kind = kindOf(b.kind);
  const name = need(b.name, 'ชื่อเทมเพลต', 120);
  const data = templateData(b.data);
  const now = nowIso();
  // ชื่อซ้ำในชนิดเดียวกัน = บันทึกทับ
  const cur = await ctx.env.DB.prepare('SELECT id FROM templates WHERE kind = ? AND name = ?').bind(kind, name).first<{ id: number }>();
  if (cur) {
    await ctx.env.DB.prepare('UPDATE templates SET data = ?, updated_at = ? WHERE id = ?').bind(data, now, cur.id).run();
    await audit(ctx.env, 'admin', 'template_update', 'template', cur.id, `${kind}:${name}`);
    return json({ id: cur.id, replaced: true });
  }
  const r = await ctx.env.DB.prepare('INSERT INTO templates (kind, name, data, created_at, updated_at) VALUES (?, ?, ?, ?, ?)')
    .bind(kind, name, data, now, now)
    .run();
  await audit(ctx.env, 'admin', 'template_create', 'template', r.meta.last_row_id, `${kind}:${name}`);
  return json({ id: r.meta.last_row_id, replaced: false });
}

export async function adminUpdateTemplate(ctx: Ctx) {
  const id = Number(ctx.params.id);
  const b = await readJson<Record<string, unknown>>(ctx.req);
  const t = await ctx.env.DB.prepare('SELECT * FROM templates WHERE id = ?').bind(id).first<{ kind: string; name: string; data: string }>();
  if (!t) return fail(404, 'ไม่พบเทมเพลต');
  const name = b.name === undefined ? t.name : need(b.name, 'ชื่อเทมเพลต', 120);
  if (name !== t.name) {
    const dup = await ctx.env.DB.prepare('SELECT 1 FROM templates WHERE kind = ? AND name = ? AND id != ?').bind(t.kind, name, id).first();
    if (dup) fail(409, 'มีเทมเพลตชื่อนี้แล้ว');
  }
  const data = b.data === undefined ? t.data : templateData(b.data);
  await ctx.env.DB.prepare('UPDATE templates SET name = ?, data = ?, updated_at = ? WHERE id = ?').bind(name, data, nowIso(), id).run();
  await audit(ctx.env, 'admin', 'template_update', 'template', id, name);
  return json({ ok: true });
}

export async function adminDeleteTemplate(ctx: Ctx) {
  const id = Number(ctx.params.id);
  await ctx.env.DB.prepare('DELETE FROM templates WHERE id = ?').bind(id).run();
  await audit(ctx.env, 'admin', 'template_delete', 'template', id);
  return json({ ok: true });
}
