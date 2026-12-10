import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../../api';
import { useAccount, useSite } from '../../components/context';
import { LoginForm, PayCountdown } from '../../components/shared';
import { Empty, ErrorBox, StatusBadge, useTitle } from '../../components/ui';
import { baht, thaiDateTime } from '../../lib/format';

type Result = Awaited<ReturnType<typeof api.lookup>>;

/** รหัสใบสมัคร = ตัวอักษร/ตัวเลข 6 ตัว (เบอร์โทรมี 9–10 หลัก จึงแยกกันได้) */
const isCode = (v: string) => /^[A-Z0-9]{6}$/.test(v);

/**
 * ตรวจสอบสถานะ (ไม่ต้องเข้าระบบ)
 * - เบอร์โทร: เห็นว่ามีใบสมัครงานไหนบ้าง สถานะ และเวลาที่เหลือส่งสลิป (ไม่เห็นชื่อ ไม่ได้รหัส)
 * - รหัสใบสมัคร 6 ตัว: เปิดใบสมัคร ชำระเงิน และแนบสลิปได้
 */
export function Check() {
  const { site } = useSite();
  useTitle('ตรวจสอบสถานะ', site.site_name);
  const nav = useNavigate();
  const { loggedIn } = useAccount();
  const [q, setQ] = useState('');
  const [res, setRes] = useState<Result | null>(null);
  const [phone, setPhone] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setErr('');
    setRes(null);
    const v = q.trim().toUpperCase().replace(/[\s-]/g, '');
    if (isCode(v)) return nav(`/r/${v}`);
    setBusy(true);
    try {
      setRes(await api.lookup(v));
      setPhone(v);
    } catch (ex) {
      setErr((ex as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const waiting = res?.registrations.some((r) => r.status === 'awaiting_payment' || r.status === 'rejected');

  return (
    <div className="container section narrow stack-lg">
      <h1 className="page-title">ตรวจสอบสถานะการสมัคร</h1>
      <section className="card stack">
        <form className="stack" onSubmit={submit}>
          <label className="field">
            <span className="field-label">เบอร์โทรที่ใช้สมัคร หรือ รหัสใบสมัคร 6 ตัว</span>
            <div className="row-wrap">
              <input className="input grow" value={q} onChange={(e) => setQ(e.target.value)} placeholder="เช่น 0812345678 หรือ K7F3QX" required />
              <button className="btn btn-primary" disabled={busy}>
                {busy ? 'กำลังค้นหา…' : 'ตรวจสอบ'}
              </button>
            </div>
          </label>
        </form>
        <ErrorBox>{err}</ErrorBox>
      </section>

      {res && (
        <section className="card stack">
          <h2>ใบสมัครของเบอร์ {phone}</h2>
          {res.registrations.length ? (
            <ul className="lookup-list">
              {res.registrations.map((r, i) => (
                <li key={i}>
                  <div>
                    <Link to={`/events/${r.event_slug}`}>
                      <strong>{r.event_name}</strong>
                    </Link>
                    <div className="muted small">
                      {r.participant_count} คน · {r.amount ? baht(r.amount) : 'ฟรี'} · สมัคร {thaiDateTime(r.created_at)}
                    </div>
                  </div>
                  <div className="lookup-status">
                    <StatusBadge status={r.status} />
                    <PayCountdown deadline={r.pay_deadline} />
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <Empty>ไม่พบใบสมัครของเบอร์นี้ (ใบสมัครที่ไม่ส่งสลิปภายใน 15 นาทีจะถูกลบอัตโนมัติ)</Empty>
          )}
          {waiting && <CodeJump />}
          {res.has_account && !loggedIn && (
            <div className="sub-card">
              <h3>หรือเข้าสู่ระบบเพื่อดูทุกใบสมัคร</h3>
              <LoginForm initialPhone={phone} compact onDone={() => nav('/me')} />
            </div>
          )}
          {loggedIn && (
            <Link to="/me" className="btn">
              ไปที่บัญชีของฉัน
            </Link>
          )}
        </section>
      )}
    </div>
  );
}

/** มีใบสมัครที่ยังต้องชำระ: กรอกรหัส 6 ตัวเพื่อไปหน้าชำระเงิน */
function CodeJump() {
  const nav = useNavigate();
  const [code, setCode] = useState('');
  const v = code.trim().toUpperCase();
  return (
    <form
      className="sub-card stack"
      onSubmit={(e) => {
        e.preventDefault();
        if (isCode(v)) nav(`/r/${v}`);
      }}
    >
      <h3>ชำระเงิน / แนบสลิป</h3>
      <p className="muted small">กรอกรหัสใบสมัคร 6 ตัวที่ได้ตอนสมัครเสร็จ (อยู่ในหน้าจอหลังสมัคร)</p>
      <div className="row-wrap">
        <input className="input grow code-input" value={code} maxLength={6} onChange={(e) => setCode(e.target.value)} placeholder="รหัส 6 ตัว" aria-label="รหัสใบสมัคร" />
        <button className="btn btn-primary" disabled={!isCode(v)}>
          ไปชำระเงิน
        </button>
      </div>
    </form>
  );
}
