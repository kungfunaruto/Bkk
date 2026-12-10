import { useRef, useState, type ReactNode } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { api, type Registration as Reg } from '../../api';
import { useSite } from '../../components/context';
import { DocButton, PayCountdown, PromptPayQR, useCountdown } from '../../components/shared';
import { CopyButton, ErrorBox, Notice, Spinner, StatusBadge, useLoad, useTitle } from '../../components/ui';
import { isTemplateReady } from '../../lib/doc';
import { docData } from '../../lib/docdata';
import { baht, divisionLabel, fullName, NO_REFUND, thaiDateRange, thaiDateTime } from '../../lib/format';
import { compressImage } from '../../lib/image';

export function Registration() {
  const { code = '' } = useParams();
  const { site } = useSite();
  const loc = useLocation();
  const st = loc.state as { fresh?: boolean; noLogin?: boolean } | null;
  const fresh = st?.fresh;
  const { data: r, loading, error, reload, setData } = useLoad(() => api.registration(code), [code]);
  const [cancelled, setCancelled] = useState<{ slug: string; name: string } | null>(null);
  useTitle(r ? `ใบสมัคร ${r.code}` : 'ใบสมัคร', site.site_name);

  if (cancelled)
    return (
      <div className="container section narrow stack">
        <Notice tone="success">ยกเลิกใบสมัคร {code.toUpperCase()} เรียบร้อยแล้ว ที่นั่งถูกคืนให้ผู้อื่น</Notice>
        <div className="row-wrap">
          <Link to={`/events/${cancelled.slug}/register`} className="btn btn-primary">
            สมัครใหม่
          </Link>
          <Link to={`/events/${cancelled.slug}`} className="btn">
            กลับไปหน้างาน {cancelled.name}
          </Link>
        </div>
      </div>
    );

  if (loading && !r) return <div className="container section"><Spinner /></div>;
  if (error || !r) return <div className="container section narrow"><ErrorBox onRetry={reload}>{error ?? 'ไม่พบใบสมัคร'}</ErrorBox></div>;

  const needPay = r.status === 'awaiting_payment' || r.status === 'rejected';
  // ข้อมูลเก่า: สมาชิกทีมที่เคยเข้าทีมด้วยรหัส แต่คนสร้างทีมยังไม่ได้รับการยืนยันการชำระ
  const waitingTeam = r.status === 'paid' && r.participants.some((p) => p.team && !p.team.creator && !p.team.paid);
  const ev = r.event;
  const certOk = ev.cert_published && isTemplateReady(ev.cert_template) && r.status === 'paid' && !waitingTeam;
  const docs = r.participants.map((p) => docData(p, ev));

  return (
    <div className="container section narrow stack-lg">
      {fresh && (
        <Notice tone="success">
          สมัครเรียบร้อย! {needPay ? 'สแกน QR ด้านล่างเพื่อชำระเงิน แล้วแนบสลิปภายใน 15 นาที' : ''}{' '}
          {st?.noLogin
            ? 'คุณสมัครโดยไม่เข้าระบบ กรุณาจดรหัสใบสมัครหรือแคปหน้าจอนี้ไว้ เมื่อผู้จัดรีเซ็ต PIN ให้แล้วจะเห็นใบสมัครนี้ใน "บัญชีของฉัน"'
            : 'บันทึกหน้านี้ไว้ หรือเข้าดูภายหลังที่เมนู "บัญชีของฉัน"'}
        </Notice>
      )}

      <section className="card reg-head">
        <div>
          <Link to={`/events/${ev.slug}`} className="muted small">
            {ev.name}
          </Link>
          <h1 className="page-title">ใบสมัคร</h1>
          <div className="reg-code">
            รหัส <strong>{r.code}</strong> <CopyButton text={r.code} />
          </div>
        </div>
        <div className="reg-status">
          {waitingTeam ? <span className="badge badge-awaiting_payment">รอผู้สร้างทีมชำระ</span> : <StatusBadge status={r.status} />}
          <div className="muted small">สมัครเมื่อ {thaiDateTime(r.created_at)}</div>
        </div>
      </section>

      {r.status === 'rejected' && (
        <Notice tone="error">
          สลิปไม่ผ่านการตรวจสอบ{r.reject_reason && <>: <strong>{r.reject_reason}</strong></>} กรุณาแนบสลิปใหม่
        </Notice>
      )}
      {r.status === 'pending_review' && (
        <Notice tone="info">ได้รับสลิปแล้ว ({thaiDateTime(r.slip_uploaded_at)}) รอผู้จัดตรวจสอบ ถ้าแนบผิดสามารถแนบใหม่ได้ด้านล่าง</Notice>
      )}
      {r.status === 'paid' && !waitingTeam && <Notice tone="success">ยืนยันการสมัครเรียบร้อยแล้ว พบกัน {thaiDateRange(ev.event_date, ev.event_end_date)}</Notice>}
      {r.status === 'cancelled' && <Notice tone="warn">ใบสมัครนี้ถูกยกเลิกแล้ว หากมีข้อสงสัยกรุณาติดต่อผู้จัด</Notice>}

      {(needPay || r.status === 'pending_review') && r.amount > 0 && (
        <PaySection r={r}>
          <div className="pay-grid">
            <PromptPayQR id={r.promptpay_id} name={r.promptpay_name} amount={r.amount} />
            <div className="stack">
              <ol className="steps">
                <li>สแกน QR ด้วยแอปธนาคาร (ยอดเงินขึ้นให้อัตโนมัติ)</li>
                <li>ตรวจชื่อบัญชีให้ตรงกับ “{r.promptpay_name || 'ผู้จัดงาน'}” แล้วโอน</li>
                <li>บันทึกรูปสลิป กด "เลือกรูปสลิป" ด้านล่าง ตรวจรูปแล้วกด <strong>"ส่งสลิป"</strong></li>
              </ol>
              {ev.payment_note && <p className="muted small pre">{ev.payment_note}</p>}
              <p className="muted small">{NO_REFUND}</p>
              <SlipUpload code={r.code} again={r.has_slip} onDone={() => api.registration(code).then(setData)} />
            </div>
          </div>
        </PaySection>
      )}

      <section className="card">
        <h2>ผู้เข้าแข่งขัน</h2>
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>ชื่อ</th>
                <th>รุ่น</th>
                <th className="num">ค่าสมัคร</th>
                {certOk && <th>เกียรติบัตร</th>}
              </tr>
            </thead>
            <tbody>
              {r.participants.map((p, i) => (
                <tr key={p.id}>
                  <td>
                    <strong>{fullName(p)}</strong>
                    {p.school && <div className="muted small">{p.school}</div>}
                  </td>
                  <td>
                    {divisionLabel({ name: p.division_name, sport: p.sport })}
                    {p.team && p.team.others.length > 0 && (
                      <div className="muted small">
                        {p.team.size === 2 ? 'คู่กับ' : 'ทีมเดียวกับ'} {p.team.others.map((m) => m.name).join(', ')}
                      </div>
                    )}
                  </td>
                  <td className="num">{p.fee ? baht(p.fee) : p.team ? 'รวมในทีม' : 'ฟรี'}</td>
                  {certOk && (
                    <td>
                      <DocButton template={ev.cert_template} items={[docs[i]]} filename={`เกียรติบัตร ${fullName(p)} ${p.division_name}`} label="ดาวน์โหลด" />
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td colSpan={2}>รวม</td>
                <td className="num">
                  <strong>{r.amount ? baht(r.amount) : 'ฟรี'}</strong>
                </td>
                {certOk && <td />}
              </tr>
            </tfoot>
          </table>
        </div>
        {r.participants.length > 1 && certOk && (
          <div className="row-wrap">
            <DocButton template={ev.cert_template} items={docs} filename={`เกียรติบัตร ${r.code}`} label="เกียรติบัตรทุกคน (PDF รวม)" className="btn" />
          </div>
        )}
      </section>

      <section className="card muted small">
        ผู้ติดต่อ: {r.contact_name} ({r.contact_phone}){r.affiliation && ` · ${r.affiliation}`}
        {r.note && <div>หมายเหตุ: {r.note}</div>}
      </section>

      {r.status === 'awaiting_payment' && !r.has_slip && (
        <CancelBox code={r.code} onDone={() => setCancelled({ slug: ev.slug, name: ev.name })} />
      )}
    </div>
  );
}

/** ส่วนชำระเงิน: มีเวลา 15 นาทีหลังสมัคร หมดเวลาแล้วซ่อน QR และบอกให้สมัครใหม่ */
function PaySection({ r, children }: { r: Reg; children: ReactNode }) {
  const left = useCountdown(r.pay_deadline);
  if (left === 0)
    return (
      <Notice tone="error">
        หมดเวลาชำระเงินแล้ว (ต้องส่งสลิปภายใน 15 นาทีหลังสมัคร) ใบสมัครนี้ถูกยกเลิก{' '}
        <Link to={`/events/${r.event.slug}/register`}>สมัครใหม่</Link>
      </Notice>
    );
  return (
    <section className="card pay">
      <div className="pay-head">
        <h2>ชำระเงิน</h2>
        <PayCountdown deadline={r.pay_deadline} big />
      </div>
      {r.pay_deadline && <p className="muted small">โอนเงินและส่งสลิปภายใน 15 นาทีหลังสมัคร ถ้าไม่ส่งสลิป ใบสมัครจะถูกลบอัตโนมัติและต้องสมัครใหม่</p>}
      {children}
    </section>
  );
}

/** ยกเลิกใบสมัครเอง: ได้เฉพาะก่อนส่งสลิป (ยืนยัน 2 ขั้นในหน้า ไม่ใช้ป๊อปอัป) */
function CancelBox({ code, onDone }: { code: string; onDone: () => void }) {
  const [ask, setAsk] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  async function cancel() {
    setBusy(true);
    setErr('');
    try {
      await api.cancelRegistration(code);
      onDone();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className={`cancel-box ${ask ? 'is-asking' : ''}`}>
      {ask ? (
        <>
          <p>
            <strong>ยืนยันยกเลิกใบสมัครนี้?</strong> ผู้เข้าแข่งขันทุกคนในใบนี้จะถูกนำออก และต้องสมัครใหม่หากเปลี่ยนใจ
          </p>
          <div className="row-wrap">
            <button type="button" className="btn btn-danger" disabled={busy} onClick={cancel}>
              {busy ? 'กำลังยกเลิก…' : 'ยืนยันยกเลิก'}
            </button>
            <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => setAsk(false)}>
              ไม่ยกเลิก
            </button>
          </div>
          <ErrorBox>{err}</ErrorBox>
        </>
      ) : (
        <>
          <span className="muted small">สมัครผิดหรือเปลี่ยนใจ? ยกเลิกเองได้ก่อนส่งสลิป</span>
          <button type="button" className="btn btn-sm btn-ghost text-error" onClick={() => setAsk(true)}>
            ยกเลิกใบสมัคร
          </button>
        </>
      )}
    </section>
  );
}

/** แนบสลิป: เลือกรูป → ดูตัวอย่าง → กด "ส่งสลิป" (ยังไม่ส่งจนกว่าจะกดปุ่ม) */
function SlipUpload({ code, again, onDone }: { code: string; again: boolean; onDone: () => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [sent, setSent] = useState(false);

  function choose(f: File | undefined) {
    if (input.current) input.current.value = '';
    if (!f) return;
    if (!f.type.startsWith('image/')) return setErr('กรุณาเลือกไฟล์รูปภาพ (ภาพหน้าจอสลิป)');
    setErr('');
    setSent(false);
    if (preview) URL.revokeObjectURL(preview);
    setFile(f);
    setPreview(URL.createObjectURL(f));
  }

  async function send() {
    if (!file) return;
    setErr('');
    setBusy(true);
    try {
      await api.uploadSlip(code, await compressImage(file));
      setSent(true);
      setFile(null);
      onDone();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="slip-upload stack">
      <input ref={input} type="file" accept="image/*" hidden onChange={(e) => choose(e.target.files?.[0])} />
      {again && !file && !sent && <p className="muted small">ส่งสลิปใหม่ได้ ผู้จัดจะตรวจเฉพาะสลิปล่าสุดที่ส่ง</p>}
      {file && preview ? (
        <div className="slip-confirm">
          <img src={preview} alt="ตัวอย่างสลิปที่เลือก" className="slip-preview" />
          <div className="stack">
            <strong>ตรวจสลิปก่อนส่ง</strong>
            <span className="muted small">ยอดเงินและชื่อบัญชีผู้รับต้องอ่านได้ชัด</span>
            <button type="button" className="btn btn-primary btn-lg" disabled={busy} onClick={send}>
              {busy ? 'กำลังส่ง…' : 'ส่งสลิป'}
            </button>
            <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => input.current?.click()}>
              เลือกรูปอื่น
            </button>
          </div>
        </div>
      ) : (
        <button type="button" className="btn btn-primary btn-lg" onClick={() => input.current?.click()}>
          {again || sent ? 'เลือกรูปสลิปใหม่' : 'เลือกรูปสลิปการโอน'}
        </button>
      )}
      {sent && (
        <div className="slip-done">
          <Notice tone="success">ส่งสลิปแล้ว ✓ รอผู้จัดตรวจสอบ (ถ้าส่งผิด เลือกรูปใหม่แล้วส่งอีกครั้งได้ ผู้จัดจะตรวจเฉพาะสลิปล่าสุด)</Notice>
          <div className="row-wrap">
            <Link to="/" className="btn btn-primary">
              กลับหน้าหลัก
            </Link>
            <Link to="/events" className="btn">
              ดูงานแข่งขันอื่น
            </Link>
          </div>
        </div>
      )}
      <ErrorBox>{err}</ErrorBox>
    </div>
  );
}

export type { Reg };
