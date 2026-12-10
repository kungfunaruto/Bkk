import {
  bearer,
  checkGate,
  clearFails,
  hashPin,
  randomId,
  recordFail,
  registrationCode,
  safeEqual,
  signToken,
  verifyToken,
  type AccountToken,
} from './auth';
import {
  isPayExpired,
  payDeadline,
  purgeExpired,
  divisionsWithCounts,
  eventSeatsTaken,
  getPublicEventBySlug,
  isRegOpen,
  participantsOf,
  PAY_WINDOW_MS,
  type AccountRow,
  type DivisionRow,
  type PersonRow,
  type RegistrationRow,
} from './data';
import { audit, fail, json, need, normPhone, normPin, nowIso, readJson, str, type Ctx } from './http';

const TOKEN_DAYS = 30;
const PIN_MAX_FAILS = 5;
const PIN_LOCK_MIN = 15;

async function issueToken(ctx: Ctx, a: Pick<AccountRow, 'id' | 'pin_salt'>) {
  return signToken({ r: 'acc', aid: a.id, sv: a.pin_salt.slice(0, 8), exp: Date.now() + TOKEN_DAYS * 86400_000 }, ctx.env.TOKEN_SECRET);
}

/** บัญชีจาก token (ถ้า required=false และไม่มี/หมดอายุ คืน null) */
export async function accountFromToken(ctx: Ctx, required: true): Promise<AccountRow>;
export async function accountFromToken(ctx: Ctx, required: false): Promise<AccountRow | null>;
export async function accountFromToken(ctx: Ctx, required: boolean): Promise<AccountRow | null> {
  const tok = await verifyToken<AccountToken>(bearer(ctx.req), ctx.env.TOKEN_SECRET);
  const a =
    tok?.r === 'acc' ? await ctx.env.DB.prepare('SELECT * FROM accounts WHERE id = ?').bind(tok.aid).first<AccountRow>() : null;
  if (!a || a.pin_salt.slice(0, 8) !== tok!.sv) {
    if (required) fail(401, 'กรุณาเข้าสู่ระบบอีกครั้ง', 'login_required');
    return null;
  }
  return a;
}

const accountView = (a: AccountRow) => ({
  id: a.id,
  phone: a.phone,
  contact_name: a.contact_name,
  email: a.email,
  affiliation: a.affiliation,
});

const resetPending = (a: Pick<AccountRow, 'pin_reset_until'>) => !!a.pin_reset_until && a.pin_reset_until > nowIso();

export async function checkPhone(ctx: Ctx) {
  const { phone } = await readJson<{ phone?: string }>(ctx.req);
  const p = normPhone(phone);
  const row = await ctx.env.DB.prepare('SELECT pin_reset_until FROM accounts WHERE phone = ?').bind(p).first<Pick<AccountRow, 'pin_reset_until'>>();
  return json({ exists: !!row, need_new_pin: !!row && resetPending(row) });
}

/** หาบัญชีจากเบอร์สำหรับเข้าระบบ/ตั้ง PIN (กันเดาด้วยการนับครั้งผิดต่อ IP และต่อบัญชี) */
async function accountForPin(ctx: Ctx, rawPhone: unknown): Promise<{ a: AccountRow; ipKey: string }> {
  const ipKey = `pin-ip:${ctx.ip}`;
  await checkGate(ctx.env, ipKey);
  const a = await ctx.env.DB.prepare('SELECT * FROM accounts WHERE phone = ?').bind(normPhone(rawPhone as string)).first<AccountRow>();
  if (!a) {
    await recordFail(ctx.env, ipKey, 30, 30);
    return fail(404, 'ยังไม่มีบัญชีของเบอร์นี้ สมัครครั้งแรกได้เลย', 'no_account');
  }
  if (a.locked_until && a.locked_until > nowIso()) {
    const mins = Math.ceil((Date.parse(a.locked_until) - Date.now()) / 60_000);
    fail(429, `ใส่ข้อมูลผิดหลายครั้ง กรุณารออีก ${mins} นาที หรือติดต่อผู้จัดให้รีเซ็ต PIN`);
  }
  return { a, ipKey };
}

/** นับครั้งที่ผิด ครบ 5 ครั้งล็อก 15 นาที แล้วแจ้งข้อความ */
async function wrongAttempt(ctx: Ctx, a: AccountRow, ipKey: string, what: string): Promise<never> {
  await recordFail(ctx.env, ipKey, 30, 30);
  const fails = a.pin_fails + 1;
  const lock = fails >= PIN_MAX_FAILS ? new Date(Date.now() + PIN_LOCK_MIN * 60_000).toISOString() : null;
  await ctx.env.DB.prepare('UPDATE accounts SET pin_fails = ?, locked_until = ? WHERE id = ?')
    .bind(lock ? 0 : fails, lock, a.id)
    .run();
  return fail(401, lock ? `${what} ผิด ${PIN_MAX_FAILS} ครั้ง บัญชีถูกล็อก ${PIN_LOCK_MIN} นาที` : `${what} (เหลืออีก ${PIN_MAX_FAILS - fails} ครั้ง)`);
}

/** ตั้ง PIN ใหม่ ล้างสถานะล็อก/รีเซ็ต แล้วออก token (token เก่าใช้ไม่ได้เพราะ salt เปลี่ยน) */
async function savePin(ctx: Ctx, a: AccountRow, pin: string, ipKey: string, action: string) {
  const salt = randomId(16);
  await ctx.env.DB.prepare('UPDATE accounts SET pin_hash = ?, pin_salt = ?, pin_fails = 0, locked_until = NULL, pin_reset_until = NULL WHERE id = ?')
    .bind(await hashPin(pin, salt, ctx.env.PIN_PEPPER), salt, a.id)
    .run();
  await clearFails(ctx.env, ipKey);
  await audit(ctx.env, `account:${a.id}`, action, 'account', a.id);
  return json({ token: await issueToken(ctx, { id: a.id, pin_salt: salt }), account: accountView(a) });
}

export async function login(ctx: Ctx) {
  const b = await readJson<{ phone?: string; pin?: string }>(ctx.req);
  const { a, ipKey } = await accountForPin(ctx, b.phone);
  if (resetPending(a)) fail(409, 'ผู้จัดรีเซ็ต PIN ให้แล้ว กรุณาตั้ง PIN ใหม่', 'need_new_pin');
  const pin = normPin(b.pin);
  const ok = await safeEqual(await hashPin(pin, a.pin_salt, ctx.env.PIN_PEPPER), a.pin_hash);
  if (!ok) {
    if (a.pin_reset_until) fail(410, 'หมดเวลาตั้ง PIN ใหม่แล้ว (เกิน 3 วันหลังผู้จัดรีเซ็ต) กรุณาติดต่อผู้จัดให้รีเซ็ตอีกครั้ง', 'reset_expired');
    await wrongAttempt(ctx, a, ipKey, 'PIN ไม่ถูกต้อง');
  }
  await ctx.env.DB.prepare('UPDATE accounts SET pin_fails = 0, locked_until = NULL, last_seen_at = ? WHERE id = ?').bind(nowIso(), a.id).run();
  await clearFails(ctx.env, ipKey);
  return json({ token: await issueToken(ctx, a), account: accountView(a) });
}

/** หลังแอดมินรีเซ็ต: ผู้สมัครตั้ง PIN ใหม่เอง (ภายในเวลาที่กำหนด) */
export async function setNewPin(ctx: Ctx) {
  const b = await readJson<{ phone?: string; new_pin?: string }>(ctx.req);
  const { a, ipKey } = await accountForPin(ctx, b.phone);
  if (!resetPending(a)) fail(400, 'บัญชีนี้ไม่ได้อยู่ในสถานะรอตั้ง PIN ใหม่ กรุณาเข้าสู่ระบบด้วย PIN เดิม หรือติดต่อผู้จัดให้รีเซ็ต');
  return savePin(ctx, a, normPin(b.new_pin), ipKey, 'pin_set_after_reset');
}

/** บัญชีของฉัน: ข้อมูลติดต่อ คนในบัญชี (พร้อมรุ่นล่าสุด) และใบสมัครทั้งหมด */
export async function me(ctx: Ctx) {
  const a = await accountFromToken(ctx, true);
  // เข้าใช้บัญชีวันนี้: บันทึกวันละครั้ง (ไว้นับผู้ใช้ที่ active ในหน้าภาพรวม)
  if (!a.last_seen_at || a.last_seen_at.slice(0, 10) !== nowIso().slice(0, 10))
    await ctx.env.DB.prepare('UPDATE accounts SET last_seen_at = ? WHERE id = ?').bind(nowIso(), a.id).run();
  const { results: people } = await ctx.env.DB.prepare(
    'SELECT * FROM people WHERE account_id = ? AND archived = 0 ORDER BY id',
  )
    .bind(a.id)
    .all<PersonRow>();

  // รุ่นที่แต่ละคนลงในงานล่าสุด (ไว้เลือกให้อัตโนมัติตอนสมัครครั้งถัดไป)
  const { results: hist } = await ctx.env.DB.prepare(
    `SELECT p.person_id, p.event_id, d.name AS division_name FROM participants p
     JOIN registrations r ON r.id = p.registration_id JOIN divisions d ON d.id = p.division_id
     WHERE r.account_id = ? AND p.person_id IS NOT NULL AND r.status != 'cancelled'
     ORDER BY r.created_at DESC, p.id DESC`,
  )
    .bind(a.id)
    .all<{ person_id: number; event_id: number; division_name: string }>();
  const lastEvent = new Map<number, number>();
  const lastDivs = new Map<number, string[]>();
  for (const h of hist) {
    if (!lastEvent.has(h.person_id)) lastEvent.set(h.person_id, h.event_id);
    if (lastEvent.get(h.person_id) === h.event_id) {
      const arr = lastDivs.get(h.person_id) ?? [];
      if (!arr.includes(h.division_name)) arr.push(h.division_name);
      lastDivs.set(h.person_id, arr);
    }
  }

  const { results: regs } = await ctx.env.DB.prepare(
    `SELECT r.id, r.code, r.status, r.amount, r.created_at, r.reject_reason, r.slip_key, r.reviewed_at,
            e.name AS event_name, e.slug AS event_slug, e.status AS event_status
     FROM registrations r JOIN events e ON e.id = r.event_id WHERE r.account_id = ? ORDER BY r.created_at DESC`,
  )
    .bind(a.id)
    .all<{ id: number; status: RegistrationRow['status']; slip_key: string | null; reviewed_at: string | null; created_at: string }>()
    .then((x) => ({ results: x.results.filter((r) => !isPayExpired(r)) }));
  const parts = await participantsOf(ctx.env, regs.map((r) => r.id));

  return json({
    account: accountView(a),
    people: people.map((p) => ({
      id: p.id,
      prefix: p.prefix,
      first_name: p.first_name,
      last_name: p.last_name,
      school: p.school,
      last_divisions: lastDivs.get(p.id) ?? [],
    })),
    registrations: regs.map(({ id, slip_key: _s, reviewed_at: _v, ...r }) => ({
      ...r,
      pay_deadline: payDeadline({ ...r, slip_key: _s, reviewed_at: _v }),
      participants: (parts.get(id) ?? []).map((p) => ({
        name: `${p.prefix}${p.first_name} ${p.last_name}`.trim(),
        division_name: p.division_name,
        sport: p.sport,
        person_id: p.person_id,
        team_code: p.team_code,
      })),
    })),
  });
}

export async function updateMe(ctx: Ctx) {
  const a = await accountFromToken(ctx, true);
  const b = await readJson<{ contact_name?: string; email?: string; affiliation?: string }>(ctx.req);
  await ctx.env.DB.prepare('UPDATE accounts SET contact_name = ?, email = ?, affiliation = ? WHERE id = ?')
    .bind(need(b.contact_name, 'ชื่อผู้ติดต่อ', 120), str(b.email, 120), str(b.affiliation, 150), a.id)
    .run();
  return json({ ok: true });
}

interface PersonInput {
  prefix?: string;
  first_name?: string;
  last_name?: string;
  school?: string;
}

function personFields(b: PersonInput) {
  return {
    prefix: str(b.prefix, 30),
    first_name: need(b.first_name, 'ชื่อ', 80),
    last_name: need(b.last_name, 'นามสกุล', 80),
    school: str(b.school, 150),
  };
}

export async function addPerson(ctx: Ctx) {
  const a = await accountFromToken(ctx, true);
  const p = personFields(await readJson<PersonInput>(ctx.req));
  const r = await ctx.env.DB.prepare(
    'INSERT INTO people (account_id, prefix, first_name, last_name, school, created_at) VALUES (?, ?, ?, ?, ?, ?)',
  )
    .bind(a.id, p.prefix, p.first_name, p.last_name, p.school, nowIso())
    .run();
  return json({ id: r.meta.last_row_id });
}

export async function updatePerson(ctx: Ctx) {
  const a = await accountFromToken(ctx, true);
  const p = personFields(await readJson<PersonInput>(ctx.req));
  const r = await ctx.env.DB.prepare(
    'UPDATE people SET prefix = ?, first_name = ?, last_name = ?, school = ? WHERE id = ? AND account_id = ?',
  )
    .bind(p.prefix, p.first_name, p.last_name, p.school, Number(ctx.params.id), a.id)
    .run();
  if (!r.meta.changes) fail(404, 'ไม่พบรายชื่อนี้ในบัญชี');
  return json({ ok: true });
}

/** ลบออกจากบัญชี (เก็บไว้แบบซ่อน เพราะใบสมัครเก่ายังอ้างถึง) */
export async function removePerson(ctx: Ctx) {
  const a = await accountFromToken(ctx, true);
  await ctx.env.DB.prepare('UPDATE people SET archived = 1 WHERE id = ? AND account_id = ?').bind(Number(ctx.params.id), a.id).run();
  return json({ ok: true });
}

/** เปลี่ยนเบอร์โทรของบัญชี (เช่น กรอกผิดตอนสมัครครั้งแรก) ต้องยืนยันด้วย PIN */
export async function changePhone(ctx: Ctx) {
  const a = await accountFromToken(ctx, true);
  const b = await readJson<{ pin?: string; new_phone?: string }>(ctx.req);
  const pin = normPin(b.pin);
  const phone = normPhone(b.new_phone);
  if (!(await safeEqual(await hashPin(pin, a.pin_salt, ctx.env.PIN_PEPPER), a.pin_hash))) fail(401, 'PIN ไม่ถูกต้อง');
  if (phone === a.phone) fail(400, 'เป็นเบอร์เดิมอยู่แล้ว');
  await setAccountPhone(ctx, a, phone, `account:${a.id}`);
  return json({ ok: true, phone });
}

/** ย้ายบัญชีไปเบอร์ใหม่ พร้อมแก้เบอร์ในใบสมัครทั้งหมดของบัญชี (ใช้ทั้งผู้สมัครและแอดมิน) */
export async function setAccountPhone(ctx: Ctx, a: Pick<AccountRow, 'id' | 'phone'>, phone: string, actor: string) {
  const dup = await ctx.env.DB.prepare('SELECT 1 FROM accounts WHERE phone = ? AND id != ?').bind(phone, a.id).first();
  if (dup) fail(409, 'เบอร์นี้มีบัญชีอยู่แล้ว ถ้าเป็นเบอร์ของคุณ ให้ติดต่อผู้จัดเพื่อรวมบัญชี');
  await ctx.env.DB.batch([
    ctx.env.DB.prepare('UPDATE accounts SET phone = ? WHERE id = ?').bind(phone, a.id),
    ctx.env.DB.prepare('UPDATE registrations SET contact_phone = ? WHERE account_id = ?').bind(phone, a.id),
  ]);
  await audit(ctx.env, actor, 'phone_change', 'account', a.id, `${a.phone} -> ${phone}`);
}

export async function changePin(ctx: Ctx) {
  const a = await accountFromToken(ctx, true);
  const b = await readJson<{ current_pin?: string; new_pin?: string }>(ctx.req);
  const cur = normPin(b.current_pin);
  const next = normPin(b.new_pin);
  if (!(await safeEqual(await hashPin(cur, a.pin_salt, ctx.env.PIN_PEPPER), a.pin_hash))) fail(401, 'PIN ปัจจุบันไม่ถูกต้อง');
  const salt = randomId(16);
  await ctx.env.DB.prepare('UPDATE accounts SET pin_hash = ?, pin_salt = ?, pin_fails = 0, locked_until = NULL, pin_reset_until = NULL WHERE id = ?')
    .bind(await hashPin(next, salt, ctx.env.PIN_PEPPER), salt, a.id)
    .run();
  await audit(ctx.env, `account:${a.id}`, 'pin_change', 'account', a.id);
  return json({ token: await issueToken(ctx, { id: a.id, pin_salt: salt }) });
}

// ---------- สมัครงาน ----------

interface RegisterBody {
  contact?: { name?: string; phone?: string; email?: string; affiliation?: string };
  pin?: string;
  /** ลืม PIN: สมัครโดยไม่เข้าระบบด้วยเบอร์ที่มีบัญชีแล้ว (ใบสมัครผูกกับบัญชีนั้น) */
  no_login?: boolean;
  consent?: boolean;
  note?: string;
  participants?: (PersonInput & {
    person_id?: number | null;
    division_id?: number;
    /** รุ่นทีม: new = คนแรกของทีม · with = สมาชิกทีมของรายการที่ team_with (ลำดับก่อนหน้าในใบนี้) */
    team_mode?: 'new' | 'with';
    team_with?: number;
  })[];
}

type Item = ReturnType<typeof personFields> & {
  division: DivisionRow & { taken: number };
  personId: number | null;
  /** ผูกกับคนเดิมในบัญชีโดยไม่แก้ข้อมูล (สมัครโดยไม่เข้าระบบ) */
  linkOnly: boolean;
  fee: number;
  team: { kind: 'new'; code: string; members: number } | { kind: 'with'; code: string } | null;
};

/** รหัสทีม: T + 5 ตัว (ไม่มีตัวที่สับสนง่าย) */
const teamCode = () => 'T' + registrationCode().slice(0, 5);

const normName = (s: string) => s.replace(/\s+/g, '').toLowerCase();

/**
 * สมัครงาน 3 แบบ
 * - ยังไม่มีบัญชี: ส่ง contact + pin + participants → สร้างบัญชี คนในบัญชี และใบสมัครในครั้งเดียว
 * - เข้าระบบแล้ว (Bearer): ส่ง participants (ติ๊กจาก person_id หรือเพิ่มคนใหม่) → สร้างใบสมัคร
 * - ลืม PIN (no_login): เบอร์มีบัญชีแล้วแต่ไม่ได้เข้าระบบ → กรอกข้อมูลใหม่ ใบสมัครผูกกับบัญชีของเบอร์นั้น
 *   ไม่แก้ข้อมูลเดิมในบัญชี (ไม่ได้ยืนยันตัวตน) · ชื่อที่ตรงกับคนในบัญชีจะผูกกับคนเดิม ที่เหลือเพิ่มเข้าบัญชี
 */
export async function register(ctx: Ctx) {
  const { env } = ctx;
  const e = await getPublicEventBySlug(env, ctx.params.slug);
  if (!isRegOpen(e)) fail(400, 'งานนี้ไม่ได้เปิดรับสมัครในตอนนี้');
  // คืนที่ว่างจากใบสมัครที่ไม่ส่งสลิปภายใน 15 นาที ก่อนนับที่ว่าง
  await purgeExpired(env);
  const b = await readJson<RegisterBody>(ctx.req);
  const account = await accountFromToken(ctx, false);
  const now = nowIso();

  // ผู้ติดต่อ
  let phone: string;
  let contact: { name: string; email: string; affiliation: string };
  let newPin: string | null = null;
  let guestOf: AccountRow | null = null;
  if (account) {
    phone = account.phone;
    contact = {
      name: str(b.contact?.name, 120) || account.contact_name,
      email: b.contact?.email !== undefined ? str(b.contact.email, 120) : account.email,
      affiliation: b.contact?.affiliation !== undefined ? str(b.contact.affiliation, 150) : account.affiliation,
    };
  } else {
    phone = normPhone(b.contact?.phone);
    const known = await env.DB.prepare('SELECT * FROM accounts WHERE phone = ?').bind(phone).first<AccountRow>();
    if (known && !b.no_login) fail(409, 'เบอร์นี้เคยสมัครแล้ว กรุณาเข้าสู่ระบบด้วย PIN เพื่อใช้ข้อมูลเดิม', 'phone_exists');
    contact = {
      name: need(b.contact?.name, 'ชื่อผู้ติดต่อ', 120),
      email: str(b.contact?.email, 120),
      affiliation: str(b.contact?.affiliation, 150),
    };
    if (!b.consent) fail(400, 'กรุณายืนยันความยินยอมในการใช้ข้อมูลก่อนสมัคร');
    if (known) guestOf = known;
    else newPin = normPin(b.pin);
  }

  // ผู้เข้าแข่งขัน
  const input = Array.isArray(b.participants) ? b.participants : [];
  if (!input.length) fail(400, 'กรุณาเลือกหรือเพิ่มผู้เข้าแข่งขันอย่างน้อย 1 คน');
  if (input.length > 100) fail(400, 'สมัครได้ไม่เกิน 100 รายการต่อใบสมัคร');
  const divisions = new Map((await divisionsWithCounts(env, e.id)).map((d) => [d.id, d]));
  const ownPeople = account
    ? new Map(
        (
          await env.DB.prepare('SELECT * FROM people WHERE account_id = ?').bind(account.id).all<PersonRow>()
        ).results.map((p) => [p.id, p]),
      )
    : new Map<number, PersonRow>();
  // สมัครโดยไม่เข้าระบบ: ชื่อที่ตรงกับคนในบัญชีเดิม → ผูกกับคนเดิม (ไม่แก้ข้อมูลของคนนั้น)
  const guestPeople = new Map<string, number>();
  if (guestOf)
    for (const p of (await env.DB.prepare('SELECT * FROM people WHERE account_id = ? ORDER BY archived, id DESC').bind(guestOf.id).all<PersonRow>()).results) {
      const k = normName(p.first_name + p.last_name);
      if (!guestPeople.has(k)) guestPeople.set(k, p.id);
    }

  // ใครสมัครรุ่นไหนในงานนี้ไปแล้ว (กันสมัครซ้ำ)
  const { results: existing } = await env.DB.prepare(
    `SELECT p.division_id, p.first_name, p.last_name FROM participants p JOIN registrations r ON r.id = p.registration_id
     WHERE p.event_id = ? AND r.status != 'cancelled'`,
  )
    .bind(e.id)
    .all<{ division_id: number; first_name: string; last_name: string }>();
  const taken = new Set(existing.map((x) => `${x.division_id}|${normName(x.first_name + x.last_name)}`));
  // งานที่แข่งวันเดียวกันทุกรุ่น: 1 คนลงได้ 1 รุ่น (ชื่อ → รุ่นที่ลงไว้)
  const oneDivision = !e.allow_multi_division;
  const takenByName = new Map<string, number>(); // ชื่อ → รุ่น · 0 = เลือกไว้แล้วในใบสมัครนี้
  if (oneDivision) for (const x of existing) takenByName.set(normName(x.first_name + x.last_name), x.division_id);

  const newTeamCount = new Map<number, number>(); // รุ่นทีม → จำนวนทีมใหม่
  const singleCount = new Map<number, number>(); // รุ่นเดี่ยว → จำนวนคนใหม่
  let seatsNeeded = 0;
  const items: Item[] = [];
  for (const it of input) {
    const d = divisions.get(Number(it.division_id));
    if (!d) return fail(400, 'กรุณาเลือกรุ่นให้ครบทุกคน');
    const f = personFields(it);
    if (d.school_required && !f.school.trim())
      fail(400, `กรุณากรอกโรงเรียน/สถาบันของ ${f.first_name} (รุ่น "${d.name}" เป็นรุ่นนักเรียน ต้องระบุโรงเรียน)`);
    let personId: number | null = null;
    let linkOnly = false;
    if (it.person_id) {
      if (!ownPeople.has(Number(it.person_id))) fail(400, 'รายชื่อที่เลือกไม่ได้อยู่ในบัญชีนี้');
      personId = Number(it.person_id);
    } else if (guestOf) {
      personId = guestPeople.get(normName(f.first_name + f.last_name)) ?? null;
      linkOnly = personId !== null;
    }
    const who = `${f.first_name} ${f.last_name}`;
    const key = `${d.id}|${normName(f.first_name + f.last_name)}`;
    if (taken.has(key)) fail(409, `${who} สมัครรุ่น "${d.name}" ในงานนี้ไว้แล้ว`);
    taken.add(key);
    if (oneDivision) {
      const name = normName(f.first_name + f.last_name);
      const prev = takenByName.get(name);
      if (prev === 0) fail(400, `${who} เลือกได้ 1 รุ่น เพราะงานนี้ทุกรุ่นแข่งพร้อมกัน`);
      if (prev !== undefined) {
        const prevName = divisions.get(prev)?.name ?? 'อื่น';
        fail(409, `${who} สมัครรุ่น "${prevName}" ไว้แล้ว งานนี้ลงได้คนละ 1 รุ่นเพราะทุกรุ่นแข่งพร้อมกัน`);
      }
      takenByName.set(name, 0);
    }

    let team: Item['team'] = null;
    let fee = d.fee;
    if (d.team_size > 1) {
      const mode = it.team_mode ?? 'new';
      if (mode === 'with') {
        // สมาชิกคนที่ 2+ ของทีม: กรอกมาในใบสมัครเดียวกับคนแรก
        const ref = items[Number(it.team_with)];
        if (!ref || ref.team?.kind !== 'new' || ref.division.id !== d.id) fail(400, `กรุณาเลือกคู่ของ ${who} ให้ถูกต้อง`);
        const t = ref.team as { kind: 'new'; code: string; members: number };
        t.members += 1;
        if (t.members > d.team_size) fail(409, `ทีมของ ${ref.first_name} มีสมาชิกครบ ${d.team_size} คนแล้ว`);
        team = { kind: 'with', code: t.code };
        fee = 0;
      } else {
        let tcode = teamCode();
        while (items.some((x) => x.team?.code === tcode) || (await env.DB.prepare('SELECT 1 FROM teams WHERE code = ?').bind(tcode).first()))
          tcode = teamCode();
        team = { kind: 'new', code: tcode, members: 1 };
        newTeamCount.set(d.id, (newTeamCount.get(d.id) ?? 0) + 1);
        seatsNeeded += d.team_size; // จองที่ให้ทั้งทีม
      }
    } else {
      singleCount.set(d.id, (singleCount.get(d.id) ?? 0) + 1);
      seatsNeeded += 1;
    }
    items.push({ ...f, division: d, personId, linkOnly, fee, team });
  }

  // ทีมต้องกรอกสมาชิกครบตั้งแต่สมัคร (ไม่มีการเข้าทีมภายหลัง)
  for (const it of items)
    if (it.team?.kind === 'new' && it.team.members !== it.division.team_size)
      fail(400, `กรุณากรอกชื่อคู่ของ ${it.first_name} ในรุ่น "${it.division.name}" ให้ครบ ${it.division.team_size} คน`);

  // ที่ว่างของแต่ละรุ่น (รุ่นเดี่ยวนับคน รุ่นทีมนับทีม)
  for (const [divId, n] of [...singleCount, ...newTeamCount]) {
    const d = divisions.get(divId)!;
    if (d.capacity !== null && d.taken + n > d.capacity) {
      const left = Math.max(0, d.capacity - d.taken);
      const unit = d.team_size > 1 ? 'ทีม' : 'ที่';
      fail(409, left ? `รุ่น "${d.name}" เหลือที่ว่างอีก ${left} ${unit}` : `รุ่น "${d.name}" เต็มแล้ว`);
    }
  }
  // ที่ว่างทั้งงาน (นับเป็นคน)
  if (e.capacity !== null && seatsNeeded > 0) {
    const used = await eventSeatsTaken(env, e.id);
    if (used + seatsNeeded > e.capacity) {
      const left = Math.max(0, e.capacity - used);
      fail(409, left ? `งานนี้เหลือที่ว่างอีก ${left} คน` : 'งานนี้รับสมัครครบจำนวนแล้ว');
    }
  }

  const amount = items.reduce((s, it) => s + it.fee, 0);
  const status = amount > 0 ? 'awaiting_payment' : 'paid';
  let code = registrationCode();
  while (await env.DB.prepare('SELECT 1 FROM registrations WHERE code = ?').bind(code).first()) code = registrationCode();

  // เขียนทั้งหมดใน batch เดียว (D1 รันเป็น transaction)
  const accId = '(SELECT id FROM accounts WHERE phone = ?)';
  const stmts: D1PreparedStatement[] = [];
  let salt = '';
  if (newPin) {
    salt = randomId(16);
    stmts.push(
      env.DB.prepare(
        'INSERT INTO accounts (phone, pin_hash, pin_salt, contact_name, email, affiliation, created_at, last_seen_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      ).bind(phone, await hashPin(newPin, salt, env.PIN_PEPPER), salt, contact.name, contact.email, contact.affiliation, now, now),
    );
  } else if (account) {
    stmts.push(
      env.DB.prepare('UPDATE accounts SET contact_name = ?, email = ?, affiliation = ? WHERE phone = ?').bind(
        contact.name,
        contact.email,
        contact.affiliation,
        phone,
      ),
    );
  }
  stmts.push(
    env.DB.prepare(
      `INSERT INTO registrations (event_id, account_id, code, contact_name, contact_phone, contact_email, affiliation, note, amount, status, created_at)
       VALUES (?, ${accId}, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).bind(e.id, phone, code, contact.name, phone, contact.email, contact.affiliation, str(b.note, 500), amount, status, now),
  );
  const regId = '(SELECT id FROM registrations WHERE code = ?)';
  // ทีมใหม่สร้างก่อน แล้วผู้เข้าแข่งขันอ้างถึงด้วยรหัสทีม
  for (const it of items)
    if (it.team?.kind === 'new')
      stmts.push(
        env.DB.prepare('INSERT INTO teams (event_id, division_id, code, created_at) VALUES (?, ?, ?, ?)').bind(e.id, it.division.id, it.team.code, now),
      );
  const teamSql = (it: Item) => (it.team ? `(SELECT id FROM teams WHERE code = '${it.team.code}')` : 'NULL');
  const partSql = (it: Item, person: string) =>
    `INSERT INTO participants (registration_id, event_id, division_id, person_id, prefix, first_name, last_name, school, fee, team_id)
     VALUES (${regId}, ?, ?, ${person}, ?, ?, ?, ?, ?, ${teamSql(it)})`;
  const createdPeople = new Map<string, true>();
  for (const it of items) {
    const personKey = normName(it.first_name + it.last_name);
    if (it.personId) {
      // อัปเดตข้อมูลในบัญชีให้เป็นล่าสุด (เช่น ย้ายโรงเรียน) · สมัครโดยไม่เข้าระบบไม่แก้ข้อมูลเดิม
      if (!it.linkOnly)
        stmts.push(
          env.DB.prepare('UPDATE people SET prefix = ?, first_name = ?, last_name = ?, school = ?, archived = 0 WHERE id = ?').bind(
            it.prefix,
            it.first_name,
            it.last_name,
            it.school,
            it.personId,
          ),
        );
      stmts.push(
        env.DB.prepare(partSql(it, '?')).bind(code, e.id, it.division.id, it.personId, it.prefix, it.first_name, it.last_name, it.school, it.fee),
      );
    } else if (!createdPeople.has(personKey)) {
      // คนใหม่: เพิ่มเข้าบัญชีก่อน แล้วอ้างถึงด้วย last_insert_rowid()
      createdPeople.set(personKey, true);
      stmts.push(
        env.DB.prepare(
          `INSERT INTO people (account_id, prefix, first_name, last_name, school, created_at) VALUES (${accId}, ?, ?, ?, ?, ?)`,
        ).bind(phone, it.prefix, it.first_name, it.last_name, it.school, now),
      );
      stmts.push(
        env.DB.prepare(partSql(it, 'last_insert_rowid()')).bind(code, e.id, it.division.id, it.prefix, it.first_name, it.last_name, it.school, it.fee),
      );
    } else {
      // คนใหม่คนเดิมลงหลายรุ่นในใบสมัครเดียว: หา person ที่เพิ่งสร้างจากชื่อ
      stmts.push(
        env.DB.prepare(
          partSql(it, `(SELECT id FROM people WHERE account_id = ${accId} AND first_name = ? AND last_name = ? ORDER BY id DESC LIMIT 1)`),
        ).bind(code, e.id, it.division.id, phone, it.first_name, it.last_name, it.prefix, it.first_name, it.last_name, it.school, it.fee),
      );
    }
  }
  await env.DB.batch(stmts);

  const acc = await env.DB.prepare('SELECT * FROM accounts WHERE phone = ?').bind(phone).first<AccountRow>();
  await audit(env, `account:${acc!.id}`, guestOf ? 'register_no_login' : 'register', 'event', e.id, `code=${code} n=${items.length} amount=${amount}`);
  return json({
    code,
    status,
    amount,
    pay_deadline: status === 'awaiting_payment' ? new Date(Date.parse(now) + PAY_WINDOW_MS).toISOString() : null,
    token: newPin ? await issueToken(ctx, acc!) : undefined,
    account: newPin ? accountView(acc!) : undefined,
  });
}
