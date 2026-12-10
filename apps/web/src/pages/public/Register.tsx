import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, ApiError, tokens, type Division, type EventDetail, type Me, type Person, type RegisterInput } from '../../api';
import { useAccount, useSite } from '../../components/context';
import { PrizeIcon, PrizeTable } from '../../components/PrizeTable';
import { LoginForm } from '../../components/shared';
import { ErrorBox, Field, Notice, PinInput, Spinner, useLoad, useTitle } from '../../components/ui';
import { baht, divisionLabel, formatPhone, NO_REFUND, thaiDateRange } from '../../lib/format';
import { isUsable, itemKind, maxAmount, money, topPrizeOf } from '../../lib/prizes';

/** คนที่ 2+ ของทีม (กรอกพร้อมกันในการ์ดของคนแรก) */
interface Mate {
  person_id: number | null;
  prefix: string;
  first_name: string;
  last_name: string;
  school: string;
}

/** รุ่นที่เลือก 1 รายการ · รุ่นเดี่ยว mates = [] · รุ่นคู่/ทีม mates = สมาชิกที่เหลือ */
interface Pick {
  division_id: number;
  mates: Mate[];
}

interface Row {
  key: string;
  person_id: number | null;
  prefix: string;
  first_name: string;
  last_name: string;
  school: string;
  picks: Pick[];
  checked: boolean;
  editing: boolean;
  /** กีฬาที่กำลังดูอยู่ · null = ยังไม่เลือก */
  sport: string | null;
  /** รุ่นที่คนนี้สมัครงานนี้ไว้แล้ว */
  already: string[];
}

type Contact = { name: string; phone: string; email: string; affiliation: string };
/** สถานะเบอร์ของคนที่ยังไม่เข้าระบบ: new = เบอร์ใหม่ · exists = เคยสมัคร · reset = ผู้จัดรีเซ็ต PIN ให้ */
type PhoneState = 'idle' | 'checking' | 'new' | 'exists' | 'reset';

const STEPS = ['ผู้ติดต่อ', 'ผู้เข้าแข่งขัน', 'ตรวจสอบและยืนยัน'];
const PREFIXES = ['ด.ช.', 'ด.ญ.', 'นาย', 'นางสาว', 'นาง'];
let seq = 0;

const isFull = (d: Division) => d.capacity !== null && d.taken >= d.capacity;
const teamLabel = (n: number) => (n === 2 ? 'แข่งคู่' : `ทีม ${n} คน`);
const digits = (s: string) => s.replace(/\D/g, '');
/** มือถือ (06/08/09) 10 หลัก · เบอร์บ้าน 9 หลัก */
const phoneReady = (s: string) => {
  const d = digits(s);
  return /^0[689]\d{8}$/.test(d) || /^0[2-57]\d{7}$/.test(d) || /^66\d{8,9}$/.test(d);
};
const blankMate = (): Mate => ({ person_id: null, prefix: '', first_name: '', last_name: '', school: '' });
const pickOf = (d: Division): Pick => ({ division_id: d.id, mates: Array.from({ length: Math.max(0, d.team_size - 1) }, blankMate) });
const fullName = (x: { prefix: string; first_name: string; last_name: string }) => `${x.prefix}${x.first_name} ${x.last_name}`.trim();
const nameKey = (x: { first_name: string; last_name: string }) => (x.first_name + x.last_name).replace(/\s+/g, '').toLowerCase();

export function Register() {
  const { slug = '' } = useParams();
  const { site } = useSite();
  const ev = useLoad(() => api.event(slug), [slug]);
  const account = useAccount();
  useTitle(ev.data ? `สมัคร ${ev.data.name}` : 'สมัคร', site.site_name);

  if (ev.loading || (account.loggedIn && !account.me && account.loading)) return <div className="container section"><Spinner /></div>;
  if (ev.error || !ev.data) return <div className="container section"><ErrorBox onRetry={ev.reload}>{ev.error ?? 'ไม่พบงาน'}</ErrorBox></div>;
  const e = ev.data;
  const me = account.loggedIn ? account.me : null;
  const seatsLeft = e.capacity !== null && e.seats_taken != null ? Math.max(0, e.capacity - e.seats_taken) : null;

  return (
    <div className="container section narrow">
      <nav className="crumbs">
        <Link to={`/events/${e.slug}`}>{e.name}</Link> / <span>สมัคร</span>
      </nav>
      <h1 className="page-title">สมัคร {e.name}</h1>
      <p className="muted">
        {thaiDateRange(e.event_date, e.event_end_date)}
        {e.venue && ` · ${e.venue}`}
        {seatsLeft !== null && e.reg_open && (
          <>
            {' '}
            · เหลือที่ว่างทั้งงาน <strong>{seatsLeft.toLocaleString('th-TH')}</strong> คน
          </>
        )}
      </p>
      {!e.reg_open ? (
        <Notice tone="warn">งานนี้ยังไม่เปิดหรือปิดรับสมัครแล้ว</Notice>
      ) : seatsLeft === 0 ? (
        <Notice tone="warn">งานนี้รับสมัครครบจำนวนแล้ว</Notice>
      ) : (
        // เปลี่ยนบัญชี (เข้าระบบ/ออก) = เริ่มฟอร์มใหม่
        <RegisterForm key={me ? `a${me.account.id}` : 'guest'} e={e} me={me} />
      )}
      <p className="muted small center help-line">
        สงสัยวิธีสมัคร แข่งคู่ หรือลืม PIN? <Link to="/help">ดูคำถามที่พบบ่อย</Link>
      </p>
    </div>
  );
}

function RegisterForm({ e, me }: { e: EventDetail; me: Me | null }) {
  const nav = useNavigate();
  const { logout } = useAccount();
  const multi = e.allow_multi_division;
  const divById = useMemo(() => new Map(e.divisions.map((d) => [d.id, d])), [e.divisions]);
  const sports = useMemo(() => [...new Set(e.divisions.map((d) => d.sport))], [e.divisions]);
  const sportLabel = (s: string) => s || 'รุ่นอื่น ๆ';
  const firstSport = sports.length === 1 ? sports[0] : null;

  // คนในบัญชีที่สมัครงานนี้ไว้แล้ว (กันสมัครซ้ำตั้งแต่หน้าจอ)
  const already = useMemo(() => {
    const m = new Map<number, string[]>();
    for (const r of me?.registrations ?? [])
      if (r.event_slug === e.slug && r.status !== 'cancelled')
        for (const p of r.participants) if (p.person_id) m.set(p.person_id, [...(m.get(p.person_id) ?? []), p.division_name]);
    return m;
  }, [me, e.slug]);

  const newRow = (school = ''): Row => ({
    key: `n${++seq}`,
    person_id: null,
    prefix: '',
    first_name: '',
    last_name: '',
    school,
    picks: [],
    checked: true,
    editing: true,
    sport: firstSport,
    already: [],
  });

  const [rows, setRows] = useState<Row[]>(() => {
    if (!me || !me.people.length) return [newRow(me?.account.affiliation ?? '')];
    const byName = new Map(e.divisions.map((d) => [d.name, d]));
    return me.people.map((p) => {
      // เลือกรุ่นเดี่ยวชื่อเดียวกับที่เคยลงครั้งล่าสุดให้อัตโนมัติ (ถ้างานนี้มีและยังไม่เต็ม)
      const prev = p.last_divisions
        .map((n) => byName.get(n))
        .filter((d): d is Division => !!d && d.team_size === 1 && !isFull(d))
        .slice(0, multi ? undefined : 1);
      const done = already.get(p.id) ?? [];
      return {
        key: `p${p.id}`,
        person_id: p.id,
        prefix: p.prefix,
        first_name: p.first_name,
        last_name: p.last_name,
        school: p.school,
        picks: done.length && !multi ? [] : prev.map(pickOf),
        checked: me.people.length === 1 && !done.length,
        editing: false,
        sport: prev[0]?.sport ?? firstSport,
        already: done,
      };
    });
  });

  // คนที่เข้าระบบแล้วเริ่มที่เลือกผู้เข้าแข่งขันได้เลย (มีข้อมูลติดต่ออยู่แล้ว)
  const [step, setStep] = useState(me ? 1 : 0);
  const [contact, setContact] = useState<Contact>({
    name: me?.account.contact_name ?? '',
    phone: me?.account.phone ?? '',
    email: me?.account.email ?? '',
    affiliation: me?.account.affiliation ?? '',
  });
  const [phoneState, setPhoneState] = useState<PhoneState>('idle');
  // ลืม PIN: สมัครโดยไม่เข้าระบบ (กรอกข้อมูลใหม่ ใบสมัครผูกกับบัญชีของเบอร์นี้)
  const [guest, setGuest] = useState(false);
  const guestKnown = phoneState === 'exists' || phoneState === 'reset';
  const [editContact, setEditContact] = useState(false);
  const [pin, setPin] = useState('');
  const [pin2, setPin2] = useState('');
  const [consent, setConsent] = useState(false);
  const [note, setNote] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  // เปลี่ยนขั้นแล้วเลื่อนขึ้นบน และย้ายโฟกัสไปหัวข้อ (ช่วยคนใช้โปรแกรมอ่านหน้าจอ)
  const heading = useRef<HTMLHeadingElement>(null);
  const firstRender = useRef(true);
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
    heading.current?.focus({ preventScroll: true });
  }, [step]);

  // ตรวจเบอร์อัตโนมัติเมื่อกรอกครบ: เบอร์ใหม่ → กรอกข้อมูล + ตั้ง PIN · เคยสมัคร → ใส่ PIN
  const latestPhone = useRef('');
  async function checkPhone(phone: string): Promise<PhoneState> {
    latestPhone.current = phone;
    setPhoneState('checking');
    try {
      const r = await api.checkPhone(phone);
      const st: PhoneState = r.need_new_pin ? 'reset' : r.exists ? 'exists' : 'new';
      if (latestPhone.current === phone) setPhoneState(st);
      return st;
    } catch {
      if (latestPhone.current === phone) setPhoneState('idle');
      return 'idle';
    }
  }
  useEffect(() => {
    if (me) return;
    latestPhone.current = contact.phone;
    setPhoneState('idle');
    setGuest(false);
    if (!phoneReady(contact.phone)) return;
    const t = setTimeout(() => checkPhone(contact.phone), 400);
    return () => clearTimeout(t);
  }, [contact.phone, me]);

  const update = (key: string, patch: Partial<Row>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const setMate = (key: string, division_id: number, i: number, patch: Partial<Mate>) =>
    setRows((rs) =>
      rs.map((r) =>
        r.key !== key
          ? r
          : { ...r, picks: r.picks.map((p) => (p.division_id !== division_id ? p : { ...p, mates: p.mates.map((m, k) => (k === i ? { ...m, ...patch } : m)) })) },
      ),
    );

  const selected = rows.filter((r) => r.checked);
  const isTeam = (p: Pick) => (divById.get(p.division_id)?.team_size ?? 1) > 1;
  // รุ่นคู่/ทีม: ค่าสมัครคิดต่อทีม (จ่ายครั้งเดียวในใบนี้)
  const feeOf = (p: Pick) => divById.get(p.division_id)?.fee ?? 0;
  const total = selected.reduce((s, r) => s + r.picks.reduce((t, p) => t + feeOf(p), 0), 0);
  const entries = selected.reduce((s, r) => s + r.picks.length, 0);
  const headcount = selected.reduce((s, r) => s + 1 + r.picks.reduce((t, p) => t + p.mates.length, 0), 0);
  const schoolOf = (r: Row) => r.school.trim() || contact.affiliation.trim();
  const mateSchool = (m: Mate, r: Row) => m.school.trim() || schoolOf(r);
  const newRows = rows.filter((r) => !r.person_id);

  /** คนในบัญชีที่ถูกเลือกเป็นคู่/สมาชิกทีมในใบนี้ → "ชื่อคนหลัก (รุ่น)" */
  const partnerOf = new Map<number, string>();
  for (const x of selected)
    for (const p of x.picks)
      for (const m of p.mates) if (m.person_id) partnerOf.set(m.person_id, `${x.first_name} (${divById.get(p.division_id)?.name ?? ''})`);

  /** คนในบัญชีที่เลือกเป็นคู่ได้ (ไม่ซ้ำกับคนที่ถูกเลือกไปแล้ว) */
  const mateOptions = (r: Row, current: number | null): Person[] => {
    if (!me) return [];
    const used = new Set<number>();
    for (const x of rows) {
      if (x.person_id && (x.key === r.key || (x.checked && !multi))) used.add(x.person_id);
      for (const p of x.checked ? x.picks : []) for (const m of p.mates) if (m.person_id && m.person_id !== current) used.add(m.person_id);
    }
    return me.people.filter((p) => !used.has(p.id) && (multi || !already.get(p.id)?.length));
  };

  function validate(s: number): string {
    if (s === 0 && !me) {
      if (!phoneReady(contact.phone)) return 'กรุณากรอกเบอร์โทรให้ถูกต้อง ตัวอย่าง 0812345678';
      if (guestKnown && !guest) return 'เบอร์นี้เคยสมัครแล้ว กรุณาใส่ PIN ในกล่องด้านบนเพื่อเข้าสู่ระบบ (ลืม PIN? กดลิงก์ใต้ช่อง PIN)';
      if (phoneState !== 'new' && !guest) return 'กำลังตรวจสอบเบอร์โทร กรุณารอสักครู่';
      if (!contact.name.trim()) return 'กรุณากรอกชื่อผู้ติดต่อ';
      if (!guest && pin.length !== 6) return 'กรุณาตั้ง PIN 6 หลัก';
      if (!guest && pin !== pin2) return 'PIN ทั้ง 2 ช่องไม่ตรงกัน';
      if (!consent) return 'กรุณาติ๊กยินยอมการใช้ข้อมูลก่อนไปขั้นถัดไป';
    }
    if (s === 0 && me && editContact && !contact.name.trim()) return 'กรุณากรอกชื่อผู้ติดต่อ';
    if (s === 1) {
      if (!selected.length) return 'กรุณาเลือกหรือเพิ่มผู้เข้าแข่งขันอย่างน้อย 1 คน';
      const seen = new Map<string, number>();
      const count = (x: { first_name: string; last_name: string }) => seen.set(nameKey(x), (seen.get(nameKey(x)) ?? 0) + 1);
      for (const r of selected) {
        const who = r.first_name.trim() || 'ผู้เข้าแข่งขัน';
        if (!r.first_name.trim() || !r.last_name.trim()) return 'กรุณากรอกชื่อและนามสกุลผู้เข้าแข่งขันให้ครบ';
        if (!r.picks.length) return `กรุณาเลือกรุ่นให้ ${who}`;
        count(r);
        for (const p of r.picks) {
          const d = divById.get(p.division_id)!;
          if (d.school_required && !schoolOf(r))
            return `กรุณากรอกโรงเรียน/สถาบันของ ${who} (รุ่น "${d.name}" เป็นรุ่นนักเรียน)${r.person_id ? ' กด "แก้ชื่อ/โรงเรียน" ที่ชื่อ' : ''}`;
          for (const m of p.mates) {
            if (!m.first_name.trim() || !m.last_name.trim()) return `กรุณากรอกชื่อและนามสกุลคู่ของ ${who} ในรุ่น "${d.name}"`;
            if (nameKey(m) === nameKey(r)) return `คู่ของ ${who} ต้องเป็นคนละคนกัน`;
            if (d.school_required && !mateSchool(m, r)) return `กรุณากรอกโรงเรียน/สถาบันของคู่ ${m.first_name} (รุ่น "${d.name}" เป็นรุ่นนักเรียน)`;
            count(m);
          }
        }
      }
      if (!multi)
        for (const r of selected)
          for (const x of [r, ...r.picks.flatMap((p) => p.mates)])
            if ((seen.get(nameKey(x)) ?? 0) > 1) return `${fullName(x)} ถูกเลือกมากกว่า 1 รายการ งานนี้ลงได้คนละ 1 รุ่นเพราะทุกรุ่นแข่งพร้อมกัน`;
    }
    return '';
  }

  function go(next: number) {
    for (let s = step; s < next; s++) {
      const m = validate(s);
      if (m) {
        setErr(m);
        return;
      }
    }
    setErr('');
    setStep(next);
  }

  async function submit(ev: FormEvent) {
    ev.preventDefault();
    if (step === 0 && !me && phoneState === 'idle' && phoneReady(contact.phone)) {
      await checkPhone(contact.phone);
      return;
    }
    if (step < 2) return go(step + 1);
    for (const s of [0, 1]) {
      const m = validate(s);
      if (m) {
        setErr(m);
        setStep(s);
        return;
      }
    }
    setErr('');
    // คนแรกของทีมมาก่อน แล้วสมาชิกที่เหลืออ้างถึงด้วยลำดับ (team_with)
    const participants: RegisterInput['participants'] = [];
    for (const r of selected)
      for (const p of r.picks) {
        const team = isTeam(p);
        const lead = participants.length;
        participants.push({
          person_id: r.person_id,
          prefix: r.prefix,
          first_name: r.first_name.trim(),
          last_name: r.last_name.trim(),
          school: schoolOf(r),
          division_id: p.division_id,
          team_mode: team ? 'new' : undefined,
        });
        for (const m of team ? p.mates : [])
          participants.push({
            person_id: m.person_id,
            prefix: m.prefix,
            first_name: m.first_name.trim(),
            last_name: m.last_name.trim(),
            school: mateSchool(m, r),
            division_id: p.division_id,
            team_mode: 'with',
            team_with: lead,
          });
      }
    setBusy(true);
    try {
      const res = await api.register(e.slug, {
        contact: me && !editContact ? undefined : contact,
        pin: me || guest ? undefined : pin,
        no_login: !me && guest ? true : undefined,
        consent: me ? undefined : consent,
        note,
        participants,
      });
      if (res.token) tokens.setAccount(res.token);
      nav(`/r/${res.code}`, { state: { fresh: true, noLogin: !me && guest } });
    } catch (ex) {
      const ae = ex as ApiError;
      if (ae.code === 'phone_exists') {
        setPhoneState('exists');
        setStep(0);
      }
      setErr(ae.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="stack-lg wizard" noValidate>
      <ol className="stepper" aria-label="ขั้นตอนการสมัคร">
        {STEPS.map((s, i) => (
          <li key={s} className={i === step ? 'current' : i < step ? 'done' : ''} aria-current={i === step ? 'step' : undefined}>
            <button type="button" disabled={i >= step} onClick={() => go(i)}>
              <span className="step-num" aria-hidden>
                {i < step ? '✓' : i + 1}
              </span>
              <span className="step-label">{s}</span>
            </button>
          </li>
        ))}
      </ol>

      {/* ---------- ขั้น 1: ผู้ติดต่อ ---------- */}
      {step === 0 && (
        <section className="card stack">
          <h2 ref={heading} tabIndex={-1}>
            1. ผู้ติดต่อ
          </h2>
          {me ? (
            <ContactSummary contact={contact} editing={editContact} onEdit={() => setEditContact(true)} onLogout={logout}>
              {editContact && <ContactFields contact={contact} setContact={setContact} />}
            </ContactSummary>
          ) : (
            <>
              <p className="muted">เริ่มจากเบอร์โทร ถ้าเคยสมัครแล้ว ระบบจะดึงรายชื่อเดิมมาให้ ไม่ต้องกรอกใหม่</p>
              <Field label="เบอร์โทรผู้ติดต่อ *" hint="ใช้เข้าระบบครั้งต่อไป กรุณาตรวจให้ถูกต้อง">
                <input
                  className="input input-xl"
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  placeholder="08x-xxx-xxxx"
                  value={contact.phone}
                  onChange={(x) => setContact({ ...contact, phone: x.target.value })}
                />
              </Field>
              <div aria-live="polite">
                {phoneState === 'checking' && <p className="small muted">กำลังตรวจสอบเบอร์…</p>}
                {phoneState === 'new' && (
                  <p className="small text-success">
                    เบอร์ใหม่ กรอกข้อมูลด้านล่างครั้งเดียว ครั้งต่อไปใช้เบอร์ {formatPhone(contact.phone)} + PIN ได้เลย
                  </p>
                )}
              </div>

              {guestKnown && !guest && (
                <div className="welcome-back">
                  <h3>ยินดีต้อนรับกลับ</h3>
                  <p className="muted small">เบอร์ {formatPhone(contact.phone)} เคยสมัครแล้ว เข้าสู่ระบบเพื่อดึงรายชื่อเดิมมาเลือกได้เลย</p>
                  <LoginForm
                    lockPhone
                    compact
                    initialPhone={contact.phone}
                    initialMode={phoneState === 'reset' ? 'newpin' : 'pin'}
                    onGuest={() => {
                      setErr('');
                      setGuest(true);
                    }}
                  />
                </div>
              )}

              {guestKnown && guest && (
                <div className="guest-banner">
                  <div>
                    <strong>สมัครโดยไม่เข้าระบบ</strong>
                    <p className="small">
                      กรอกข้อมูลผู้ติดต่อและผู้เข้าแข่งขันใหม่ ใบสมัครจะผูกกับเบอร์ {formatPhone(contact.phone)} · ข้อมูลเดิมในบัญชีไม่ถูกแก้ไข
                    </p>
                  </div>
                  <button type="button" className="btn btn-sm btn-ghost" onClick={() => setGuest(false)}>
                    กลับไปใส่ PIN
                  </button>
                </div>
              )}

              {(phoneState === 'new' || (guestKnown && guest)) && (
                <>
                  <ContactFields contact={contact} setContact={setContact} />
                  {!guest && (
                  <fieldset className="pin-box">
                    <legend>ตั้ง PIN 6 หลัก</legend>
                    <p className="muted small">ครั้งต่อไปใช้เบอร์โทร + PIN นี้ ระบบจะดึงรายชื่อเดิมให้ (เปลี่ยน PIN ได้ที่ "บัญชีของฉัน")</p>
                    <div className="grid-2">
                      <Field label="PIN">
                        <PinInput value={pin} onChange={setPin} />
                      </Field>
                      <Field label="ยืนยัน PIN อีกครั้ง">
                        <PinInput value={pin2} onChange={setPin2} />
                      </Field>
                    </div>
                  </fieldset>
                  )}
                  <label className="check consent">
                    <input type="checkbox" checked={consent} onChange={(x) => setConsent(x.target.checked)} />
                    <span>
                      ยินยอมให้ผู้จัดเก็บข้อมูลเพื่อใช้ในการจัดงาน และแสดง <strong>ชื่อ โรงเรียน รุ่น และสถานะ</strong> ในรายชื่อผู้สมัคร/ผลการแข่งขัน
                      (กรณีผู้เข้าแข่งขันอายุต่ำกว่า 20 ปี ผู้สมัครยืนยันว่าเป็นผู้ปกครองหรือครูที่ได้รับความยินยอมแล้ว)
                    </span>
                  </label>
                </>
              )}
            </>
          )}
        </section>
      )}

      {/* ---------- ขั้น 2: ผู้เข้าแข่งขัน ---------- */}
      {step === 1 && (
        <section className="card stack">
          <h2 ref={heading} tabIndex={-1}>
            2. ผู้เข้าแข่งขัน
          </h2>
          <p className="muted">
            {me && me.people.length > 0 ? 'ติ๊กคนที่จะแข่งงานนี้ แล้วเลือกรุ่น' : 'กรอกชื่อผู้เข้าแข่งขัน แล้วเลือกรุ่น'}
            {e.divisions.some((d) => d.team_size > 1) && ' · รุ่นแข่งคู่: ติ๊กคนแรก เลือกรุ่นคู่ แล้วแตะชื่อคู่ (ไม่ต้องติ๊กคู่แยก)'}
            {!multi && e.divisions.length > 1 && ' · ลงได้คนละ 1 รุ่น เพราะทุกรุ่นแข่งพร้อมกัน'}
          </p>
          {isUsable(e.prizes) && (
            <details className="fold-inline prize-inline">
              <summary>
                ดูตารางรางวัล
                {maxAmount(e.prizes) > 0 && <span className="muted small"> · เงินรางวัลสูงสุด {money(maxAmount(e.prizes))} บาท</span>}
              </summary>
              <PrizeTable p={e.prizes} highlight={selected.flatMap((r) => r.picks.map((p) => p.division_id))} />
            </details>
          )}
          <div className="people-pick">
            {rows.map((r) => {
              // ถูกเลือกเป็นคู่ของคนอื่นในใบนี้แล้ว: ไม่ต้องติ๊กซ้ำ (ลงคนละ 1 รุ่น)
              const partner = r.person_id ? partnerOf.get(r.person_id) : undefined;
              const blocked = !multi && (r.already.length > 0 || (!!partner && !r.checked));
              return (
                <div key={r.key} className={`person-card ${r.checked ? 'on' : ''} ${partner && !r.checked ? 'is-partner' : ''}`}>
                  <div className="person-head">
                    {r.person_id ? (
                      <label className="check big">
                        <input type="checkbox" checked={r.checked} disabled={blocked} onChange={(x) => update(r.key, { checked: x.target.checked })} />
                        <span>
                          <strong>{fullName(r)}</strong>
                          {schoolOf(r) && <small className="muted"> {schoolOf(r)}</small>}
                          {r.already.length > 0 && <small className="text-warn block">สมัครงานนี้แล้ว: {r.already.join(', ')}</small>}
                          {partner && <small className="text-primary block">✓ แข่งคู่กับ {partner}</small>}
                        </span>
                      </label>
                    ) : (
                      <strong>{me?.people.length ? 'ผู้เข้าแข่งขันคนใหม่' : `ผู้เข้าแข่งขันคนที่ ${newRows.indexOf(r) + 1}`}</strong>
                    )}
                    <div className="row-wrap">
                      {r.person_id && r.checked && (
                        <button type="button" className="btn btn-sm btn-ghost" onClick={() => update(r.key, { editing: !r.editing })}>
                          {r.editing ? 'เสร็จ' : 'แก้ชื่อ/โรงเรียน'}
                        </button>
                      )}
                      {!r.person_id && rows.length > 1 && (
                        <button type="button" className="btn btn-sm btn-ghost" onClick={() => setRows((rs) => rs.filter((x) => x.key !== r.key))}>
                          ลบ
                        </button>
                      )}
                    </div>
                  </div>

                  {r.checked && r.editing && (
                    <NameFields
                      value={r}
                      schoolPlaceholder={contact.affiliation || 'ชื่อโรงเรียน/สถาบัน'}
                      schoolRequired={r.picks.some((p) => !!divById.get(p.division_id)?.school_required)}
                      onChange={(patch) => update(r.key, patch)}
                    />
                  )}

                  {r.checked && (
                    <DivisionPicker
                      e={e}
                      sports={sports}
                      sportLabel={sportLabel}
                      row={r}
                      multi={multi}
                      onSport={(s) => update(r.key, { sport: s })}
                      onToggle={(d) => {
                        const has = r.picks.some((p) => p.division_id === d.id);
                        update(r.key, { picks: has ? r.picks.filter((p) => p.division_id !== d.id) : [...(multi ? r.picks : []), pickOf(d)] });
                      }}
                      renderTeam={(p) => (
                        <TeamMates
                          d={divById.get(p.division_id)!}
                          pick={p}
                          lead={r}
                          schoolPlaceholder={schoolOf(r) || 'ชื่อโรงเรียน/สถาบัน'}
                          options={(current) => mateOptions(r, current)}
                          onChange={(i, patch) => setMate(r.key, p.division_id, i, patch)}
                        />
                      )}
                    />
                  )}
                </div>
              );
            })}
          </div>
          <datalist id="prefixes">
            {PREFIXES.map((p) => (
              <option key={p} value={p} />
            ))}
          </datalist>
          <button type="button" className="btn btn-ghost add-btn" onClick={() => setRows((rs) => [...rs, newRow()])}>
            + เพิ่มผู้เข้าแข่งขัน{me?.people.length ? 'คนใหม่' : 'อีกคน'}
          </button>
        </section>
      )}

      {/* ---------- ขั้น 3: ตรวจสอบและยืนยัน ---------- */}
      {step === 2 && (
        <>
          <section className="card stack">
            <h2 ref={heading} tabIndex={-1}>
              3. ตรวจสอบก่อนยืนยัน
            </h2>
            <div className="review-phone">
              <div>
                <div className="muted small">เบอร์โทร{me ? 'ของบัญชี' : guest ? ' (ใบสมัครผูกกับบัญชีของเบอร์นี้)' : ' (ใช้เข้าระบบครั้งต่อไป)'}</div>
                <div className="phone-big">{formatPhone(contact.phone)}</div>
                <div className="small">
                  {contact.name}
                  {contact.affiliation && ` · ${contact.affiliation}`}
                </div>
              </div>
              {me ? (
                <Link to="/me" className="btn btn-sm btn-ghost">
                  แก้เบอร์ที่บัญชีของฉัน
                </Link>
              ) : (
                <button type="button" className="btn btn-sm btn-ghost" onClick={() => go(0)}>
                  เบอร์ผิด? แก้ไข
                </button>
              )}
            </div>
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>ผู้เข้าแข่งขัน</th>
                    <th>รุ่น</th>
                    <th className="num">ค่าสมัคร</th>
                  </tr>
                </thead>
                <tbody>
                  {selected.flatMap((r) =>
                    r.picks.map((p) => {
                      const d = divById.get(p.division_id)!;
                      return (
                        <tr key={`${r.key}-${p.division_id}`}>
                          <td>
                            <strong>{fullName(r)}</strong>
                            {schoolOf(r) && <div className="muted small">{schoolOf(r)}</div>}
                            {p.mates.map((m, i) => (
                              <div key={i} className="mate-line">
                                <strong>& {fullName(m)}</strong>
                                {mateSchool(m, r) !== schoolOf(r) && <div className="muted small">{mateSchool(m, r)}</div>}
                              </div>
                            ))}
                          </td>
                          <td>
                            {divisionLabel(d)}
                            {d.team_size > 1 && <span className="tag">{teamLabel(d.team_size)}</span>}
                          </td>
                          <td className="num">
                            {feeOf(p) ? baht(feeOf(p)) : 'ฟรี'}
                            {d.team_size > 1 && feeOf(p) > 0 && <div className="muted small">ต่อทีม</div>}
                          </td>
                        </tr>
                      );
                    }),
                  )}
                </tbody>
                <tfoot>
                  <tr>
                    <td colSpan={2}>รวมทั้งหมด</td>
                    <td className="num">
                      <strong>{total ? baht(total) : 'ฟรี'}</strong>
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
            <button type="button" className="btn btn-sm btn-ghost self-start" onClick={() => go(1)}>
              แก้ผู้เข้าแข่งขันหรือรุ่น
            </button>
          </section>

          <section className="card">
            <Field label="หมายเหตุถึงผู้จัด (ถ้ามี)">
              <textarea className="input" rows={2} value={note} onChange={(x) => setNote(x.target.value)} />
            </Field>
          </section>
          {total > 0 && <Notice tone="warn">{NO_REFUND} กรุณาตรวจชื่อ โรงเรียน และรุ่นให้ถูกต้องก่อนยืนยัน</Notice>}
        </>
      )}

      <div aria-live="assertive">
        <ErrorBox>{err}</ErrorBox>
      </div>

      <div className="sticky-summary">
        <div>
          <div className="muted small">{entries ? `${headcount} คน · ${entries} รายการ` : 'ยังไม่ได้เลือกรุ่น'}</div>
          <div className="total">{total ? baht(total) : entries ? 'ฟรี' : '–'}</div>
        </div>
        <div className="row-wrap">
          {step > (me ? 1 : 0) && (
            <button type="button" className="btn btn-ghost btn-lg" onClick={() => go(step - 1)}>
              ย้อนกลับ
            </button>
          )}
          {!(step === 0 && !me && guestKnown && !guest) && (
            <button className="btn btn-primary btn-lg" disabled={busy || (step === 0 && !me && phoneState === 'checking')}>
              {step < 2 ? 'ถัดไป' : busy ? 'กำลังส่ง…' : total ? 'ยืนยันและไปหน้าชำระเงิน' : 'ยืนยันการสมัคร'}
            </button>
          )}
        </div>
      </div>
    </form>
  );
}

function ContactFields({ contact, setContact }: { contact: Contact; setContact: (c: Contact) => void }) {
  return (
    <div className="grid-2">
      <Field label="ชื่อ-นามสกุล ผู้ติดต่อ *">
        <input className="input" value={contact.name} onChange={(x) => setContact({ ...contact, name: x.target.value })} autoComplete="name" />
      </Field>
      <Field label="สังกัด / โรงเรียน" hint="ใช้เป็นโรงเรียนเริ่มต้นของผู้เข้าแข่งขัน">
        <input className="input" value={contact.affiliation} onChange={(x) => setContact({ ...contact, affiliation: x.target.value })} />
      </Field>
      <Field label="อีเมล (ถ้ามี)">
        <input className="input" type="email" value={contact.email} onChange={(x) => setContact({ ...contact, email: x.target.value })} autoComplete="email" />
      </Field>
    </div>
  );
}

/** ช่องชื่อผู้เข้าแข่งขัน (ใช้ทั้งคนหลักและคู่) */
function NameFields({
  value,
  schoolPlaceholder,
  schoolRequired = false,
  onChange,
}: {
  value: { prefix: string; first_name: string; last_name: string; school: string };
  schoolPlaceholder: string;
  /** รุ่นนักเรียน: ต้องมีโรงเรียน (ช่องนี้ หรือสังกัดของผู้ติดต่อ) */
  schoolRequired?: boolean;
  onChange: (patch: Partial<Mate>) => void;
}) {
  return (
    <div className="grid-name">
      <Field label="คำนำหน้า">
        <input className="input" list="prefixes" value={value.prefix} onChange={(x) => onChange({ prefix: x.target.value })} placeholder="ด.ช." />
      </Field>
      <Field label="ชื่อ *">
        <input className="input" value={value.first_name} onChange={(x) => onChange({ first_name: x.target.value })} autoComplete="off" />
      </Field>
      <Field label="นามสกุล *">
        <input className="input" value={value.last_name} onChange={(x) => onChange({ last_name: x.target.value })} autoComplete="off" />
      </Field>
      <Field label={schoolRequired ? 'โรงเรียน/สถาบัน *' : 'โรงเรียน/สถาบัน'}>
        <input className="input" value={value.school} placeholder={schoolPlaceholder} onChange={(x) => onChange({ school: x.target.value })} />
      </Field>
    </div>
  );
}

function ContactSummary({
  contact,
  editing,
  onEdit,
  onLogout,
  children,
}: {
  contact: Contact;
  editing: boolean;
  onEdit: () => void;
  onLogout: () => void;
  children?: ReactNode;
}) {
  return (
    <div className="stack">
      <div className="review-phone">
        <div>
          <div className="phone-big">{formatPhone(contact.phone)}</div>
          <div className="small">
            {contact.name}
            {contact.affiliation && ` · ${contact.affiliation}`}
          </div>
        </div>
        <div className="row-wrap">
          {!editing && (
            <button type="button" className="btn btn-sm btn-ghost" onClick={onEdit}>
              แก้ไข
            </button>
          )}
          <button type="button" className="btn btn-sm btn-ghost" onClick={onLogout}>
            ไม่ใช่ฉัน
          </button>
        </div>
      </div>
      {children}
    </div>
  );
}

/** เลือกกีฬาก่อน แล้วเห็นเฉพาะรุ่นของกีฬานั้น (รุ่นเยอะก็ไม่รก) */
function DivisionPicker({
  e,
  sports,
  sportLabel,
  row,
  multi,
  onSport,
  onToggle,
  renderTeam,
}: {
  e: EventDetail;
  sports: string[];
  sportLabel: (s: string) => string;
  row: Row;
  multi: boolean;
  onSport: (s: string) => void;
  onToggle: (d: Division) => void;
  renderTeam: (p: Pick) => ReactNode;
}) {
  const divOf = (id: number) => e.divisions.find((d) => d.id === id);
  const divs = row.sport === null ? [] : e.divisions.filter((d) => d.sport === row.sport);
  const teamPicks = row.picks.filter((p) => (divOf(p.division_id)?.team_size ?? 1) > 1);
  const chosen = row.picks.map((p) => divOf(p.division_id)).filter((d): d is Division => !!d);
  return (
    <div className="picker">
      {sports.length > 1 && (
        <div role="group" aria-label="เลือกกีฬา">
          <div className="picker-label">เลือกกีฬา</div>
          <div className="sport-tabs">
            {sports.map((s) => {
              const n = row.picks.filter((p) => divOf(p.division_id)?.sport === s).length;
              return (
                <button type="button" key={s} aria-pressed={row.sport === s} className={`sport-tab ${row.sport === s ? 'on' : ''}`} onClick={() => onSport(s)}>
                  {sportLabel(s)}
                  {n > 0 && (
                    <span className="sport-dot" aria-label="เลือกรุ่นแล้ว">
                      ✓
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}
      {row.sport !== null && (
        <div role={multi ? 'group' : 'radiogroup'} aria-label="เลือกรุ่น">
          <div className="picker-label">
            เลือกรุ่น{sports.length > 1 ? ` ${sportLabel(row.sport)}` : ''}
            {multi ? ' (เลือกได้หลายรุ่น)' : ''}
          </div>
          <div className="div-list">
            {divs.map((d) => {
              const on = row.picks.some((p) => p.division_id === d.id);
              const full = isFull(d) && !on;
              const left = d.capacity !== null ? d.capacity - d.taken : null;
              return (
                <button
                  type="button"
                  key={d.id}
                  role={multi ? 'checkbox' : 'radio'}
                  aria-checked={on}
                  disabled={full}
                  className={`div-option ${on ? 'on' : ''}`}
                  onClick={() => onToggle(d)}
                >
                  <span className="div-option-mark" aria-hidden>
                    {on ? '✓' : ''}
                  </span>
                  <span className="div-option-main">
                    <strong>{d.name}</strong>
                    {d.team_size > 1 && <span className="tag">{teamLabel(d.team_size)}</span>}
                    {d.description && <small className="muted block">{d.description}</small>}
                    <TopPrize e={e} divisionId={d.id} />
                  </span>
                  <span className="div-option-side">
                    <strong>{full ? 'เต็ม' : d.fee ? baht(d.fee) : 'ฟรี'}</strong>
                    {!full && d.fee > 0 && <small className="muted block">{d.team_size > 1 ? 'ต่อทีม' : 'ต่อคน'}</small>}
                    {left !== null && !full && left <= 10 && (
                      <small className="text-warn block">
                        เหลือ {left} {d.team_size > 1 ? 'ทีม' : 'ที่'}
                      </small>
                    )}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}
      {sports.length > 1 && chosen.some((d) => d.sport !== row.sport) && (
        <p className="small muted">เลือกไว้แล้ว: {chosen.map((d) => `${sportLabel(d.sport)} · ${d.name}`).join(', ')}</p>
      )}
      {teamPicks.map((p) => (
        <div key={p.division_id}>{renderTeam(p)}</div>
      ))}
    </div>
  );
}

/**
 * รุ่นคู่/ทีม: เลือกคู่ในการ์ดเดียวกัน (จ่ายค่าสมัครครั้งเดียวต่อคู่)
 * มีรายชื่อในบัญชี → แตะชื่อเลือกได้ทันที ไม่ต้องกรอก · คนใหม่ → กด "+ คนใหม่" แล้วกรอกชื่อ
 */
function TeamMates({
  d,
  pick,
  lead,
  schoolPlaceholder,
  options,
  onChange,
}: {
  d: Division;
  pick: Pick;
  lead: Row;
  schoolPlaceholder: string;
  options: (current: number | null) => Person[];
  onChange: (i: number, patch: Partial<Mate>) => void;
}) {
  const who = lead.first_name.trim() || 'ผู้เข้าแข่งขัน';
  const pair = d.team_size === 2;
  const [typing, setTyping] = useState<Record<number, boolean>>({});
  return (
    <fieldset className="team-mates">
      <legend>
        {d.name} · {teamLabel(d.team_size)}
      </legend>
      <p className="small muted">
        ค่าสมัคร {d.fee ? `${baht(d.fee)} ต่อ${pair ? 'คู่' : 'ทีม'}` : 'ฟรี'} จ่ายครั้งเดียว (รวม {d.team_size} คน)
      </p>
      {pick.mates.map((m, i) => {
        const opts = options(m.person_id);
        const chosen = !!m.person_id;
        const showFields = !chosen && (opts.length === 0 || typing[i] || !!(m.first_name || m.last_name));
        return (
          <div key={i} className="mate-card">
            <div className="mate-title">{pair ? `ใครแข่งคู่กับ ${who}?` : `สมาชิกคนที่ ${i + 2}`}</div>
            {chosen ? (
              <div className="mate-chosen">
                <span>
                  <strong>{fullName(m)}</strong>
                  {(m.school || schoolPlaceholder) && <small className="muted block">{m.school || schoolPlaceholder}</small>}
                </span>
                <button type="button" className="btn btn-sm btn-ghost" onClick={() => onChange(i, blankMate())}>
                  เปลี่ยน
                </button>
              </div>
            ) : (
              opts.length > 0 && (
                <div className="mate-chips" role="group" aria-label={pair ? 'เลือกคู่จากรายชื่อในบัญชี' : 'เลือกสมาชิกจากรายชื่อในบัญชี'}>
                  {opts.map((o) => (
                    <button
                      key={o.id}
                      type="button"
                      className="mate-chip"
                      onClick={() => {
                        setTyping((t) => ({ ...t, [i]: false }));
                        onChange(i, { person_id: o.id, prefix: o.prefix, first_name: o.first_name, last_name: o.last_name, school: o.school });
                      }}
                    >
                      {fullName(o)}
                    </button>
                  ))}
                  <button type="button" className={`mate-chip is-new ${showFields ? 'on' : ''}`} onClick={() => setTyping((t) => ({ ...t, [i]: true }))}>
                    + คนใหม่
                  </button>
                </div>
              )
            )}
            {showFields && (
              <NameFields value={m} schoolPlaceholder={schoolPlaceholder} schoolRequired={!!d.school_required} onChange={(patch) => onChange(i, patch)} />
            )}
          </div>
        );
      })}
    </fieldset>
  );
}

/** รางวัลสูงสุดของรุ่น (ย่อ) บนตัวเลือกรุ่น */
function TopPrize({ e, divisionId }: { e: EventDetail; divisionId: number }) {
  const t = topPrizeOf(e.prizes, divisionId);
  if (!t) return null;
  return (
    <small className="div-prize">
      <PrizeIcon kind={itemKind(t.item) ?? 'trophy'} />
      <span>
        {t.place}
        {t.amount !== null && ` ${money(t.amount)} บาท`}
        {t.item && (t.amount !== null ? ` + ${t.item}` : ` ${t.item}`)}
      </span>
    </small>
  );
}
