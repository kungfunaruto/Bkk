import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { api, tokens, type Person } from '../../api';
import { useAccount, useSite } from '../../components/context';
import { contactLinks, LoginForm, PayCountdown } from '../../components/shared';
import { Empty, ErrorBox, Field, Modal, Notice, PinInput, Spinner, StatusBadge, useTitle } from '../../components/ui';
import { baht, formatPhone, fullName, thaiDateTime } from '../../lib/format';

export function Me() {
  const { site } = useSite();
  useTitle('บัญชีของฉัน', site.site_name);
  const { loggedIn, me, loading, error, refresh, logout } = useAccount();

  if (!loggedIn)
    return (
      <div className="container section narrow">
        <h1 className="page-title">เข้าสู่ระบบ</h1>
        <div className="card">
          <p className="muted">สำหรับผู้ที่เคยสมัครแล้ว ใช้เบอร์โทรและ PIN ที่ตั้งไว้ตอนสมัครครั้งแรก</p>
          <LoginForm />
        </div>
        <p className="muted center">
          ยังไม่เคยสมัคร? เลือกงานที่ <Link to="/events">หน้างานแข่งขัน</Link> แล้วกด "สมัครเลย"
        </p>
      </div>
    );
  if (!me) return <div className="container section">{loading ? <Spinner /> : <ErrorBox onRetry={refresh}>{error}</ErrorBox>}</div>;

  const active = me.registrations.filter((r) => r.event_status !== 'finished');
  const past = me.registrations.filter((r) => r.event_status === 'finished');

  return (
    <div className="container section narrow stack-lg">
      <div className="card-head">
        <h1 className="page-title">บัญชีของฉัน</h1>
        <button className="btn btn-sm btn-ghost" onClick={logout}>
          ออกจากระบบ
        </button>
      </div>

      <ContactCard />

      <section className="card">
        <h2>ใบสมัครของฉัน</h2>
        {active.length || past.length ? (
          <ul className="reg-list">
            {[...active, ...past].map((r) => (
              <li key={r.code}>
                <Link to={`/r/${r.code}`} className="reg-item">
                  <div>
                    <strong>{r.event_name}</strong>
                    <div className="muted small">
                      {r.participants.map((p) => `${p.name} (${p.division_name})`).join(', ')}
                    </div>
                    <div className="muted small">
                      รหัส {r.code} · {r.amount ? baht(r.amount) : 'ฟรี'} · {thaiDateTime(r.created_at)}
                    </div>
                  </div>
                  <div className="reg-item-status">
                    <StatusBadge status={r.status} />
                    <PayCountdown deadline={r.pay_deadline} />
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <Empty>
            ยังไม่มีใบสมัคร <Link to="/events">ดูงานที่เปิดรับสมัคร</Link>
          </Empty>
        )}
      </section>

      <PeopleCard />

      <section className="card stack" id="security">
        <h2>เบอร์โทรและ PIN สำหรับเข้าระบบ</h2>
        <PhoneRow />
        <PinRow />
        <p className="muted small">
          ลืม PIN? ติดต่อผู้จัดงานให้รีเซ็ต แล้วเข้าระบบด้วยเบอร์เดิมเพื่อตั้ง PIN ใหม่เอง
          {contactLinks(site)
            .slice(0, 2)
            .map((c) => (
              <span key={c.key}>
                {' · '}
                {c.href ? (
                  <a href={c.href} {...(c.external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}>
                    {c.label}
                  </a>
                ) : (
                  c.label
                )}
              </span>
            ))}
        </p>
      </section>
    </div>
  );
}

function ContactCard() {
  const { me, refresh } = useAccount();
  const [edit, setEdit] = useState(false);
  const [f, setF] = useState({ contact_name: '', email: '', affiliation: '' });
  const [err, setErr] = useState('');
  if (!me) return null;
  const a = me.account;
  return (
    <section className="card">
      <div className="card-head">
        <h2>ข้อมูลผู้ติดต่อ</h2>
        {!edit && (
          <button
            className="btn btn-sm btn-ghost"
            onClick={() => {
              setF({ contact_name: a.contact_name, email: a.email, affiliation: a.affiliation });
              setEdit(true);
            }}
          >
            แก้ไข
          </button>
        )}
      </div>
      {edit ? (
        <form
          className="stack"
          onSubmit={async (e) => {
            e.preventDefault();
            setErr('');
            try {
              await api.updateMe(f);
              await refresh();
              setEdit(false);
            } catch (ex) {
              setErr((ex as Error).message);
            }
          }}
        >
          <div className="grid-2">
            <Field label="ชื่อผู้ติดต่อ">
              <input className="input" value={f.contact_name} onChange={(e) => setF({ ...f, contact_name: e.target.value })} required />
            </Field>
            <Field label="อีเมล">
              <input className="input" type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} />
            </Field>
            <Field label="สังกัด / โรงเรียน">
              <input className="input" value={f.affiliation} onChange={(e) => setF({ ...f, affiliation: e.target.value })} />
            </Field>
          </div>
          <ErrorBox>{err}</ErrorBox>
          <div className="row-wrap">
            <button className="btn btn-primary">บันทึก</button>
            <button type="button" className="btn btn-ghost" onClick={() => setEdit(false)}>
              ยกเลิก
            </button>
          </div>
        </form>
      ) : (
        <p>
          <strong>{a.contact_name}</strong> · {formatPhone(a.phone)}
          {a.email && <> · {a.email}</>}
          {a.affiliation && <> · {a.affiliation}</>}
        </p>
      )}
    </section>
  );
}

const emptyPerson = { prefix: '', first_name: '', last_name: '', school: '' };

function PeopleCard() {
  const { me, refresh } = useAccount();
  const [editing, setEditing] = useState<Person | 'new' | null>(null);
  const [f, setF] = useState(emptyPerson);
  const [err, setErr] = useState('');
  if (!me) return null;

  async function save(e: FormEvent) {
    e.preventDefault();
    setErr('');
    try {
      if (editing === 'new') await api.addPerson(f);
      else if (editing) await api.updatePerson(editing.id, f);
      await refresh();
      setEditing(null);
    } catch (ex) {
      setErr((ex as Error).message);
    }
  }

  return (
    <section className="card">
      <div className="card-head">
        <h2>รายชื่อผู้เข้าแข่งขันในบัญชี</h2>
        <button
          className="btn btn-sm"
          onClick={() => {
            setF({ ...emptyPerson, school: me.account.affiliation });
            setEditing('new');
          }}
        >
          + เพิ่มคน
        </button>
      </div>
      <p className="muted small">รายชื่อนี้จะขึ้นให้ติ๊กเลือกทุกครั้งที่สมัครงานใหม่ แก้ชื่อหรือโรงเรียนได้ที่นี่ (ใบสมัครที่ส่งไปแล้วไม่เปลี่ยน)</p>
      {me.people.length ? (
        <ul className="people-list">
          {me.people.map((p) => (
            <li key={p.id}>
              <div>
                <strong>{fullName(p)}</strong>
                <div className="muted small">
                  {p.school || 'ไม่ระบุโรงเรียน'}
                  {p.last_divisions.length > 0 && ` · ล่าสุด: ${p.last_divisions.join(', ')}`}
                </div>
              </div>
              <div className="row-wrap">
                <button
                  className="btn btn-sm btn-ghost"
                  onClick={() => {
                    setF({ prefix: p.prefix, first_name: p.first_name, last_name: p.last_name, school: p.school });
                    setEditing(p);
                  }}
                >
                  แก้ไข
                </button>
                <button
                  className="btn btn-sm btn-ghost"
                  onClick={async () => {
                    if (!confirm(`นำ ${fullName(p)} ออกจากรายชื่อในบัญชี? (ใบสมัครที่ส่งไปแล้วไม่ถูกลบ)`)) return;
                    await api.removePerson(p.id);
                    await refresh();
                  }}
                >
                  นำออก
                </button>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <Empty>ยังไม่มีรายชื่อ</Empty>
      )}

      <Modal open={!!editing} onClose={() => setEditing(null)} title={editing === 'new' ? 'เพิ่มผู้เข้าแข่งขัน' : 'แก้ไขรายชื่อ'}>
        <form className="stack" onSubmit={save}>
          <div className="grid-2">
            <Field label="คำนำหน้า">
              <input className="input" list="prefixes-me" value={f.prefix} onChange={(e) => setF({ ...f, prefix: e.target.value })} />
            </Field>
            <Field label="ชื่อ *">
              <input className="input" value={f.first_name} onChange={(e) => setF({ ...f, first_name: e.target.value })} required />
            </Field>
            <Field label="นามสกุล *">
              <input className="input" value={f.last_name} onChange={(e) => setF({ ...f, last_name: e.target.value })} required />
            </Field>
            <Field label="โรงเรียน/สถาบัน">
              <input className="input" value={f.school} onChange={(e) => setF({ ...f, school: e.target.value })} />
            </Field>
          </div>
          <datalist id="prefixes-me">
            {['ด.ช.', 'ด.ญ.', 'นาย', 'นางสาว', 'นาง'].map((p) => (
              <option key={p} value={p} />
            ))}
          </datalist>
          <ErrorBox>{err}</ErrorBox>
          <button className="btn btn-primary">บันทึก</button>
        </form>
      </Modal>
    </section>
  );
}

/** เปลี่ยนเบอร์โทร (เช่น กรอกผิดตอนสมัคร) ยืนยันด้วย PIN */
function PhoneRow() {
  const { me, refresh } = useAccount();
  const [open, setOpen] = useState(false);
  const [phone, setPhone] = useState('');
  const [pin, setPin] = useState('');
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  if (!me) return null;
  return (
    <div className="sub-card stack" id="phone">
      <div className="card-head">
        <div>
          <div className="muted small">เบอร์โทร</div>
          <strong className="phone-mid">{formatPhone(me.account.phone)}</strong>
        </div>
        {!open && (
          <button className="btn btn-sm" onClick={() => setOpen(true)}>
            เปลี่ยนเบอร์โทร
          </button>
        )}
      </div>
      {msg && <Notice tone="success">{msg}</Notice>}
      {open && (
        <form
          className="stack"
          onSubmit={async (e) => {
            e.preventDefault();
            setErr('');
            setBusy(true);
            try {
              const r = await api.changePhone(pin, phone);
              await refresh();
              setMsg(`เปลี่ยนเป็น ${formatPhone(r.phone)} แล้ว ครั้งต่อไปเข้าระบบด้วยเบอร์นี้ (ใบสมัครเดิมย้ายมาเบอร์ใหม่ทั้งหมด)`);
              setOpen(false);
              setPhone('');
              setPin('');
            } catch (ex) {
              setErr((ex as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          <div className="grid-2">
            <Field label="เบอร์โทรใหม่">
              <input className="input input-lg" type="tel" inputMode="tel" autoComplete="tel" placeholder="08x-xxx-xxxx" value={phone} onChange={(e) => setPhone(e.target.value)} />
            </Field>
            <Field label="PIN ปัจจุบัน (ยืนยันว่าเป็นเจ้าของบัญชี)">
              <PinInput value={pin} onChange={setPin} />
            </Field>
          </div>
          <ErrorBox>{err}</ErrorBox>
          <div className="row-wrap">
            <button className="btn btn-primary" disabled={busy || pin.length !== 6 || phone.replace(/\D/g, '').length < 9}>
              {busy ? 'กำลังบันทึก…' : 'บันทึกเบอร์ใหม่'}
            </button>
            <button type="button" className="btn btn-ghost" onClick={() => setOpen(false)}>
              ยกเลิก
            </button>
          </div>
        </form>
      )}
    </div>
  );
}

function PinRow() {
  const [open, setOpen] = useState(false);
  const [cur, setCur] = useState('');
  const [next, setNext] = useState('');
  const [next2, setNext2] = useState('');
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  return (
    <div className="sub-card stack" id="pin">
      <div className="card-head">
        <div>
          <div className="muted small">PIN 6 หลัก</div>
          <strong>••••••</strong>
        </div>
        {!open && (
          <button className="btn btn-sm" onClick={() => setOpen(true)}>
            เปลี่ยน PIN
          </button>
        )}
      </div>
      {msg && <Notice tone="success">{msg}</Notice>}
      {open && (
        <form
          className="stack"
          onSubmit={async (e) => {
            e.preventDefault();
            setErr('');
            if (next !== next2) return setErr('PIN ใหม่ทั้ง 2 ช่องไม่ตรงกัน');
            try {
              const r = await api.changePin(cur, next);
              tokens.setAccount(r.token);
              setMsg('เปลี่ยน PIN แล้ว เครื่องอื่นที่เคยเข้าระบบไว้ต้องเข้าระบบใหม่');
              setOpen(false);
              setCur('');
              setNext('');
              setNext2('');
            } catch (ex) {
              setErr((ex as Error).message);
            }
          }}
        >
          <div className="grid-3">
            <Field label="PIN ปัจจุบัน">
              <PinInput value={cur} onChange={setCur} />
            </Field>
            <Field label="PIN ใหม่">
              <PinInput value={next} onChange={setNext} />
            </Field>
            <Field label="ยืนยัน PIN ใหม่">
              <PinInput value={next2} onChange={setNext2} />
            </Field>
          </div>
          <ErrorBox>{err}</ErrorBox>
          <div className="row-wrap">
            <button className="btn btn-primary" disabled={cur.length !== 6 || next.length !== 6}>
              บันทึก PIN ใหม่
            </button>
            <button type="button" className="btn btn-ghost" onClick={() => setOpen(false)}>
              ยกเลิก
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
