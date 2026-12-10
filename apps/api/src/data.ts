import type { Env } from './env';
import { fail, parseJson } from './http';

export type EventStatus = 'draft' | 'published' | 'finished';
export type RegStatus = 'awaiting_payment' | 'pending_review' | 'paid' | 'rejected' | 'cancelled';

export interface EventRow {
  id: number;
  slug: string;
  name: string;
  status: EventStatus;
  event_date: string | null;
  event_end_date: string | null;
  venue: string;
  summary: string;
  description: string;
  poster_key: string | null;
  reg_open_at: string | null;
  reg_close_at: string | null;
  reg_closed: number;
  /** วันประกาศรายชื่อผู้สมัคร (NULL = ยังไม่ประกาศ) */
  list_publish_at: string | null;
  allow_multi_division: number;
  capacity: number | null;
  payment_note: string;
  /** คอลัมน์เดิมของจดหมายเชิญ (เลิกใช้แล้ว ไม่ส่งออกไปหน้าเว็บ) */
  invite_mode: 'off' | 'registered' | 'paid';
  invite_template: string | null;
  /** ปักหมุด: ขึ้นก่อนในรายการ และเป็นงานเด่นบนหน้าแรก */
  pinned: number;
  cert_published: number;
  cert_default_award: string;
  cert_template: string | null;
  /** NULL = ทุกคนได้ "อันดับที่ N" ของตัวเอง · N = อันดับ 1–N เท่านั้น ที่เหลือได้ cert_default_award */
  cert_rank_limit: number | null;
  coach_cert_template: string | null;
  coach_cert_award: string;
  /** ตารางเงินรางวัล (JSON) · NULL = ไม่มี */
  prizes: string | null;
  results: string;
  gallery: string;
  attachments: string;
  created_at: string;
  updated_at: string;
}

export interface DivisionRow {
  id: number;
  event_id: number;
  name: string;
  description: string;
  fee: number;
  capacity: number | null;
  sort_order: number;
  sport: string;
  team_size: number;
  /** 1 = รุ่นนักเรียน บังคับกรอกโรงเรียน/สถาบัน · 0 = รุ่นประชาชนทั่วไป */
  school_required: number;
}

export interface RegistrationRow {
  id: number;
  event_id: number;
  account_id: number | null;
  code: string;
  contact_name: string;
  contact_phone: string;
  contact_email: string;
  affiliation: string;
  note: string;
  amount: number;
  status: RegStatus;
  slip_key: string | null;
  slip_uploaded_at: string | null;
  reject_reason: string;
  reviewed_at: string | null;
  created_at: string;
}

export interface ParticipantRow {
  id: number;
  registration_id: number;
  event_id: number;
  division_id: number;
  person_id: number | null;
  prefix: string;
  first_name: string;
  last_name: string;
  school: string;
  fee: number;
  award: string;
  /** อันดับ (ผู้จัดนำเข้า) · ทีมได้อันดับเดียวกันทุกคน */
  place: number | null;
  team_id: number | null;
}

export interface AccountRow {
  id: number;
  phone: string;
  pin_hash: string;
  pin_salt: string;
  contact_name: string;
  email: string;
  affiliation: string;
  pin_fails: number;
  locked_until: string | null;
  /** แอดมินรีเซ็ต PIN แล้ว ผู้สมัครตั้ง PIN ใหม่เองได้ถึงเวลานี้ */
  pin_reset_until: string | null;
  /** วันที่เข้าใช้บัญชีล่าสุด (อัปเดตวันละครั้ง) */
  last_seen_at: string | null;
  created_at: string;
}

export interface PersonRow {
  id: number;
  account_id: number;
  prefix: string;
  first_name: string;
  last_name: string;
  school: string;
  archived: number;
  created_at: string;
}

/** เปิดรับสมัครอยู่หรือไม่ (คำนวณจากสถานะ ช่วงวัน และปุ่มปิดรับ) */
export function isRegOpen(e: EventRow, now = new Date().toISOString()): boolean {
  if (e.status !== 'published' || e.reg_closed) return false;
  if (e.reg_open_at && now < e.reg_open_at) return false;
  if (e.reg_close_at && now >= e.reg_close_at) return false;
  return true;
}

// ---------- ชำระเงินภายใน 15 นาที ----------
/** ต้องส่งสลิปภายในเวลานี้หลังสมัคร ไม่เช่นนั้นใบสมัครถูกลบ */
export const PAY_WINDOW_MS = 15 * 60_000;
/** เผื่อเวลาอัปโหลดสลิป/นาฬิกาเครื่องคลาดเคลื่อน (ผู้สมัครเห็น 15 นาที ระบบรับถึง 17 นาที) */
const PAY_GRACE_MS = 2 * 60_000;

/** กำหนดส่งสลิป (เฉพาะใบสมัครที่ยังไม่ส่งสลิปและผู้จัดยังไม่เคยตรวจ) */
export function payDeadline(r: Pick<RegistrationRow, 'status' | 'slip_key' | 'reviewed_at' | 'created_at'>): string | null {
  if (r.status !== 'awaiting_payment' || r.slip_key || r.reviewed_at) return null;
  return new Date(Date.parse(r.created_at) + PAY_WINDOW_MS).toISOString();
}
export const isPayExpired = (r: Pick<RegistrationRow, 'status' | 'slip_key' | 'reviewed_at' | 'created_at'>) => {
  const d = payDeadline(r);
  return !!d && Date.now() > Date.parse(d) + PAY_GRACE_MS;
};

/**
 * ลบใบสมัครที่ไม่ส่งสลิปภายในเวลา (คืนที่ว่างให้คนอื่น) · ใบที่ผู้จัดเคยเปลี่ยนสถานะเองไม่ลบ
 * คืนจำนวนที่ลบ
 */
export async function purgeExpired(env: Env): Promise<number> {
  const cutoff = new Date(Date.now() - PAY_WINDOW_MS - PAY_GRACE_MS).toISOString();
  const { results } = await env.DB.prepare(
    `SELECT id, code FROM registrations
     WHERE status = 'awaiting_payment' AND created_at < ? AND slip_key IS NULL AND reviewed_at IS NULL LIMIT 90`,
  )
    .bind(cutoff)
    .all<{ id: number; code: string }>();
  if (!results.length) return 0;
  await deleteRegistrations(env, results, 'system', 'expire_unpaid', 'ไม่ส่งสลิปภายใน 15 นาที');
  return results.length;
}

/**
 * ลบใบสมัคร (ทั้งใบ) ที่ยังไม่จ่ายเงิน: ผู้เข้าแข่งขัน + ใบสมัคร + ทีมที่ว่างลง + บันทึก audit log ในครั้งเดียว
 * ใช้ทั้งตอนหมดเวลาส่งสลิป และตอนผู้สมัครกดยกเลิกเอง (ที่นั่งคืนทันที)
 */
export async function deleteRegistrations(env: Env, regs: { id: number; code: string }[], actor: string, action: string, why: string) {
  const ids = regs.map((r) => r.id);
  const ph = ids.map(() => '?').join(',');
  const { results: teams } = await env.DB.prepare(`SELECT DISTINCT team_id FROM participants WHERE registration_id IN (${ph}) AND team_id IS NOT NULL`)
    .bind(...ids)
    .all<{ team_id: number }>();
  const tIds = teams.map((t) => t.team_id).slice(0, 90);
  await env.DB.batch([
    env.DB.prepare(`DELETE FROM participants WHERE registration_id IN (${ph})`).bind(...ids),
    env.DB.prepare(`DELETE FROM registrations WHERE id IN (${ph})`).bind(...ids),
    ...(tIds.length
      ? [
          env.DB.prepare(
            `DELETE FROM teams WHERE id IN (${tIds.map(() => '?').join(',')}) AND NOT EXISTS (SELECT 1 FROM participants p WHERE p.team_id = teams.id)`,
          ).bind(...tIds),
        ]
      : []),
    env.DB.prepare('INSERT INTO audit_log (at, actor, action, entity, entity_id, detail) VALUES (?, ?, ?, ?, ?, ?)').bind(
      new Date().toISOString(),
      actor,
      action,
      'registration',
      ids.length === 1 ? ids[0] : null,
      `${why}: ${regs.map((r) => r.code).join(',')}`,
    ),
  ]);
}

/** วันที่ตามเวลาไทย (UTC+7) รูปแบบ YYYY-MM-DD */
export const bkkDay = (ms = Date.now()) => new Date(ms + 7 * 3600_000).toISOString().slice(0, 10);

/** ถึงวันประกาศรายชื่อผู้สมัครแล้วหรือยัง */
export function isListPublished(e: EventRow, now = new Date().toISOString()): boolean {
  return !!e.list_publish_at && now >= e.list_publish_at;
}

/** ข้อมูลงานสำหรับหน้าสาธารณะ (แปลง JSON และเพิ่มค่าที่คำนวณ) */
export function publicEvent(e: EventRow) {
  return {
    id: e.id,
    slug: e.slug,
    name: e.name,
    status: e.status,
    event_date: e.event_date,
    event_end_date: e.event_end_date,
    venue: e.venue,
    summary: e.summary,
    description: e.description,
    poster_key: e.poster_key,
    reg_open_at: e.reg_open_at,
    reg_close_at: e.reg_close_at,
    reg_closed: !!e.reg_closed,
    reg_open: isRegOpen(e),
    list_publish_at: e.list_publish_at,
    list_published: isListPublished(e),
    allow_multi_division: !!e.allow_multi_division,
    capacity: e.capacity,
    payment_note: e.payment_note,
    pinned: !!e.pinned,
    cert_published: !!e.cert_published,
    cert_default_award: e.cert_default_award,
    cert_template: parseJson(e.cert_template, null),
    cert_rank_limit: e.cert_rank_limit,
    coach_cert_template: parseJson(e.coach_cert_template, null),
    coach_cert_award: e.coach_cert_award,
    prizes: parseJson(e.prizes, null),
    results: e.results,
    gallery: parseJson<string[]>(e.gallery, []),
    attachments: parseJson<{ key: string; name: string }[]>(e.attachments, []),
  };
}

export async function getPublicEventBySlug(env: Env, slug: string): Promise<EventRow> {
  const e = await env.DB.prepare("SELECT * FROM events WHERE slug = ? AND status != 'draft'").bind(slug).first<EventRow>();
  return e ?? fail(404, 'ไม่พบงานนี้');
}

const ACTIVE = "r.status != 'cancelled'";

/**
 * รุ่นของงาน พร้อมจำนวนที่สมัครแล้ว (ไม่นับใบสมัครที่ยกเลิก)
 * รุ่นเดี่ยวนับเป็นคน · รุ่นทีมนับเป็นทีม (ทีมที่ยังรอคู่ก็นับ 1 ที่แล้ว)
 */
export async function divisionsWithCounts(env: Env, eventId: number) {
  const { results } = await env.DB.prepare(
    `SELECT d.*, CASE WHEN d.team_size > 1
       THEN (SELECT COUNT(DISTINCT p.team_id) FROM participants p JOIN registrations r ON r.id = p.registration_id
             WHERE p.division_id = d.id AND ${ACTIVE})
       ELSE (SELECT COUNT(*) FROM participants p JOIN registrations r ON r.id = p.registration_id
             WHERE p.division_id = d.id AND ${ACTIVE})
     END AS taken
     FROM divisions d WHERE d.event_id = ? ORDER BY d.sort_order, d.id`,
  )
    .bind(eventId)
    .all<DivisionRow & { taken: number }>();
  return results;
}

/**
 * ที่นั่งที่ใช้ไปทั้งงาน (นับเป็นคน)
 * ทีมจองที่ไว้เต็มทีมตั้งแต่สร้าง เพื่อให้คู่ที่ตามมาสมัครทีหลังมีที่เสมอ
 */
export async function eventSeatsTaken(env: Env, eventId: number): Promise<number> {
  const row = await env.DB.prepare(
    `SELECT
       (SELECT COUNT(*) FROM participants p JOIN registrations r ON r.id = p.registration_id
        WHERE p.event_id = ?1 AND p.team_id IS NULL AND ${ACTIVE})
     + COALESCE((SELECT SUM(d.team_size) FROM teams t JOIN divisions d ON d.id = t.division_id
        WHERE t.event_id = ?1 AND EXISTS (SELECT 1 FROM participants p JOIN registrations r ON r.id = p.registration_id
                                           WHERE p.team_id = t.id AND ${ACTIVE})), 0) AS n`,
  )
    .bind(eventId)
    .first<{ n: number }>();
  return row?.n ?? 0;
}

export interface TeamMember {
  team_id: number;
  participant_id: number;
  name: string;
  school: string;
  status: string;
}

/** สมาชิกของแต่ละทีม (ไม่นับใบสมัครที่ยกเลิก) */
export async function teamMembers(env: Env, teamIds: number[]) {
  const map = new Map<number, TeamMember[]>();
  const ids = [...new Set(teamIds)];
  for (let i = 0; i < ids.length; i += 90) {
    const chunk = ids.slice(i, i + 90);
    const { results } = await env.DB.prepare(
      `SELECT p.team_id, p.id AS participant_id, p.prefix, p.first_name, p.last_name, p.school, r.status
       FROM participants p JOIN registrations r ON r.id = p.registration_id
       WHERE p.team_id IN (${chunk.map(() => '?').join(',')}) AND ${ACTIVE} ORDER BY p.id`,
    )
      .bind(...chunk)
      .all<{ team_id: number; participant_id: number; prefix: string; first_name: string; last_name: string; school: string; status: string }>();
    for (const m of results) {
      const arr = map.get(m.team_id) ?? [];
      arr.push({ team_id: m.team_id, participant_id: m.participant_id, name: fullName(m), school: m.school, status: m.status });
      map.set(m.team_id, arr);
    }
  }
  return map;
}

export const fullName = (p: { prefix: string; first_name: string; last_name: string }) =>
  `${p.prefix}${p.first_name} ${p.last_name}`.trim();

/** ใบสมัครพร้อมผู้เข้าแข่งขัน (ใช้ในหน้าใบสมัคร / บัญชี / หลังบ้าน) */
export type ParticipantFull = ParticipantRow & { division_name: string; sport: string; team_size: number; team_code: string | null };

export async function participantsOf(env: Env, registrationIds: number[]) {
  const map = new Map<number, ParticipantFull[]>();
  if (!registrationIds.length) return map;
  // D1 จำกัดจำนวนพารามิเตอร์ต่อคำสั่ง จึงแบ่งเป็นชุด
  for (let i = 0; i < registrationIds.length; i += 90) {
    const ids = registrationIds.slice(i, i + 90);
    const { results } = await env.DB.prepare(
      `SELECT p.*, d.name AS division_name, d.sport, d.team_size, t.code AS team_code
       FROM participants p JOIN divisions d ON d.id = p.division_id LEFT JOIN teams t ON t.id = p.team_id
       WHERE p.registration_id IN (${ids.map(() => '?').join(',')}) ORDER BY p.id`,
    )
      .bind(...ids)
      .all<ParticipantFull>();
    for (const p of results) {
      const arr = map.get(p.registration_id) ?? [];
      arr.push(p);
      map.set(p.registration_id, arr);
    }
  }
  return map;
}

export async function getSettings(env: Env): Promise<Record<string, string>> {
  const { results } = await env.DB.prepare('SELECT key, value FROM settings').all<{ key: string; value: string }>();
  return Object.fromEntries(results.map((r) => [r.key, r.value]));
}
