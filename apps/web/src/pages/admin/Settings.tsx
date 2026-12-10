import { useEffect, useState, type FormEvent } from 'react';
import { admin } from '../../api';
import { useSite } from '../../components/context';
import { PromptPayQR } from '../../components/shared';
import { ErrorBox, Field, Spinner, useLoad } from '../../components/ui';
import { thaiDate } from '../../lib/format';
import { isValidPromptPayId } from '../../lib/promptpay';

const SVC = [1, 2, 3, 4] as const;
const KEYS = [
  'home_title',
  'home_intro',
  ...SVC.flatMap((i) => [`svc${i}_title`, `svc${i}_text`]),
  'site_name',
  'site_tagline',
  'promptpay_id',
  'promptpay_name',
  'contact_phone',
  'contact_line',
  'contact_facebook',
  'contact_email',
] as const;

export function Settings() {
  const { reload: reloadSite } = useSite();
  const { data, loading, error, reload } = useLoad(() => admin.settings(), []);
  const [f, setF] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  useEffect(() => {
    if (data) setF(Object.fromEntries(KEYS.map((k) => [k, data[k] ?? ''])));
  }, [data]);

  if (loading) return <Spinner />;
  if (error) return <ErrorBox onRetry={reload}>{error}</ErrorBox>;
  const set = (k: string) => (e: { target: { value: string } }) => setF((s) => ({ ...s, [k]: e.target.value }));

  async function save(e: FormEvent) {
    e.preventDefault();
    setErr('');
    setMsg('');
    try {
      await admin.saveSettings(f);
      setMsg('บันทึกแล้ว');
      reloadSite();
      reload();
    } catch (ex) {
      setErr((ex as Error).message);
    }
  }

  return (
    <form className="stack-lg" onSubmit={save}>
      <h1 className="page-title">ตั้งค่า</h1>
      <section className="card stack">
        <h2>เว็บไซต์</h2>
        <div className="grid-2">
          <Field label="ชื่อเว็บ">
            <input className="input" value={f.site_name ?? ''} onChange={set('site_name')} />
          </Field>
          <Field label="คำอธิบายสั้น">
            <input className="input" value={f.site_tagline ?? ''} onChange={set('site_tagline')} />
          </Field>
        </div>
      </section>

      <section className="card stack">
        <h2>หน้าแรก</h2>
        <Field label="หัวข้อใหญ่">
          <input className="input" value={f.home_title ?? ''} onChange={set('home_title')} maxLength={300} />
        </Field>
        <Field label="แนะนำบริษัท" hint="ข้อความใต้หัวข้อใหญ่">
          <textarea className="input" rows={2} value={f.home_intro ?? ''} onChange={set('home_intro')} maxLength={400} />
        </Field>
        <p className="muted small">บริการของเรา (4 ช่อง) · เว้นชื่อว่าง = ไม่แสดงช่องนั้น</p>
        <div className="grid-2">
          {SVC.map((i) => (
            <div key={i} className="stack svc-edit">
              <Field label={`บริการที่ ${i}`}>
                <input className="input" value={f[`svc${i}_title`] ?? ''} onChange={set(`svc${i}_title`)} maxLength={300} />
              </Field>
              <textarea className="input" rows={3} aria-label={`คำอธิบายบริการที่ ${i}`} value={f[`svc${i}_text`] ?? ''} onChange={set(`svc${i}_text`)} maxLength={400} />
            </div>
          ))}
        </div>
      </section>

      <PinsCard />

      <section className="card stack">
        <h2>รับชำระเงิน (PromptPay)</h2>
        <div className="pay-grid">
          <div className="stack">
            <Field label="PromptPay" hint="เบอร์มือถือ 10 หลัก / เลขบัตรประชาชนหรือผู้เสียภาษี 13 หลัก / e-Wallet 15 หลัก">
              <input className="input" inputMode="numeric" value={f.promptpay_id ?? ''} onChange={set('promptpay_id')} />
            </Field>
            <Field label="ชื่อบัญชี" hint="ให้ผู้สมัครตรวจว่าตรงกับชื่อที่แอปธนาคารแสดงก่อนโอน">
              <input className="input" value={f.promptpay_name ?? ''} onChange={set('promptpay_name')} />
            </Field>
            <p className="muted small">ทดลองสแกน QR ด้านข้างด้วยแอปธนาคาร (ยังไม่ต้องโอน) เพื่อตรวจว่าชื่อบัญชีถูกต้อง</p>
          </div>
          {isValidPromptPayId(f.promptpay_id ?? '') && <PromptPayQR id={f.promptpay_id} name={f.promptpay_name} amount={1} />}
        </div>
      </section>

      <section className="card stack">
        <h2>ช่องทางติดต่อ (แสดงท้ายเว็บ)</h2>
        <div className="grid-2">
          <Field label="LINE">
            <input className="input" value={f.contact_line ?? ''} onChange={set('contact_line')} placeholder="@bkk" />
          </Field>
          <Field label="โทรศัพท์">
            <input className="input" value={f.contact_phone ?? ''} onChange={set('contact_phone')} />
          </Field>
          <Field label="Facebook">
            <input className="input" value={f.contact_facebook ?? ''} onChange={set('contact_facebook')} placeholder="ลิงก์เพจ หรือชื่อเพจ" />
          </Field>
          <Field label="อีเมล">
            <input className="input" type="email" value={f.contact_email ?? ''} onChange={set('contact_email')} />
          </Field>
        </div>
      </section>

      <div className="save-bar">
        <ErrorBox>{err}</ErrorBox>
        {msg && <span className="text-success">{msg} ✓</span>}
        <button className="btn btn-primary">บันทึก</button>
      </div>
    </form>
  );
}

const EV_STATUS = { draft: 'ร่าง', published: 'เผยแพร่', finished: 'จบแล้ว' } as const;

/** ปักหมุดงานและข่าว (บันทึกแยกจากการตั้งค่าอื่น) */
function PinsCard() {
  const events = useLoad(() => admin.events(), []);
  const news = useLoad(() => admin.news(), []);
  const [ev, setEv] = useState<Set<number> | null>(null);
  const [nw, setNw] = useState<Set<number> | null>(null);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  useEffect(() => {
    if (events.data) setEv(new Set(events.data.filter((e) => e.pinned).map((e) => e.id)));
  }, [events.data]);
  useEffect(() => {
    if (news.data) setNw(new Set(news.data.filter((n) => n.pinned).map((n) => n.id)));
  }, [news.data]);
  if (!events.data || !news.data || !ev || !nw) return <Spinner />;
  const toggle = (set: Set<number>, id: number, on: boolean) => {
    const next = new Set(set);
    if (on) next.add(id);
    else next.delete(id);
    return next;
  };
  async function save() {
    setErr('');
    setMsg('');
    try {
      await admin.savePins([...ev!], [...nw!]);
      setMsg('บันทึกการปักหมุดแล้ว');
      events.reload();
      news.reload();
    } catch (ex) {
      setErr((ex as Error).message);
    }
  }
  return (
    <section className="card stack">
      <h2>ปักหมุด</h2>
      <p className="muted small">
        รายการที่ปักหมุดขึ้นก่อนในหน้ารายการ · <strong>งานเด่นบนหน้าแรก</strong> = งานที่ปักหมุด (งานล่าสุด) ถ้าไม่มีใช้ข่าวที่ปักหมุด ถ้าไม่มีทั้งคู่ใช้งานที่เปิดรับสมัครและใกล้ที่สุด
      </p>
      <div className="pin-lists">
        <fieldset className="pin-list">
          <legend>งานแข่งขัน</legend>
          {events.data.length ? (
            events.data.map((e) => (
              <label key={e.id} className="check">
                <input type="checkbox" checked={ev.has(e.id)} onChange={(x) => setEv(toggle(ev, e.id, x.target.checked))} />
                <span>
                  {e.name}{' '}
                  <span className="muted small">
                    · {EV_STATUS[e.status]}
                    {e.event_date && ` · ${thaiDate(e.event_date, 'short')}`}
                  </span>
                </span>
              </label>
            ))
          ) : (
            <span className="muted small">ยังไม่มีงาน</span>
          )}
        </fieldset>
        <fieldset className="pin-list">
          <legend>ข่าว</legend>
          {news.data.length ? (
            news.data.map((n) => (
              <label key={n.id} className="check">
                <input type="checkbox" checked={nw.has(n.id)} onChange={(x) => setNw(toggle(nw, n.id, x.target.checked))} />
                <span>
                  {n.title} <span className="muted small">· {thaiDate(n.published_at, 'short')}</span>
                </span>
              </label>
            ))
          ) : (
            <span className="muted small">ยังไม่มีข่าว</span>
          )}
        </fieldset>
      </div>
      <ErrorBox>{err}</ErrorBox>
      <div className="row-wrap">
        <button type="button" className="btn btn-primary" onClick={save}>
          บันทึกการปักหมุด
        </button>
        {msg && <span className="text-success">{msg} ✓</span>}
      </div>
    </section>
  );
}
