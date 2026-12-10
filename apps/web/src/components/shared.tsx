import QRCode from 'qrcode';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, ApiError, fileUrl, tokens, type EventSummary, type Site } from '../api';
import { useSite } from './context';
import { buildPdf, isTemplateReady, type DocData, type DocTemplate } from '../lib/doc';
import { safeFilename } from '../lib/docdata';
import { baht, formatPhone, thaiDate, thaiDateRangeShort, thaiDateTime, timeLeft } from '../lib/format';
import { LogoMark } from './Logo';
import { downloadBlob } from '../lib/image';
import { isValidPromptPayId, promptPayPayload } from '../lib/promptpay';
import { ErrorBox, Field, Notice, PinInput } from './ui';

export function PromptPayQR({ id, name, amount }: { id: string; name: string; amount: number }) {
  const [src, setSrc] = useState('');
  const valid = isValidPromptPayId(id);
  useEffect(() => {
    if (!valid) return;
    QRCode.toDataURL(promptPayPayload(id, amount), { margin: 2, width: 560, errorCorrectionLevel: 'M' })
      .then(setSrc)
      .catch(() => setSrc(''));
  }, [id, amount, valid]);
  if (!valid) return <div className="alert alert-warn">ผู้จัดยังไม่ได้ตั้งค่า PromptPay กรุณาติดต่อผู้จัดงาน</div>;
  return (
    <div className="qr-card">
      <div className="qr-head">PromptPay</div>
      {src ? <img src={src} alt={`QR PromptPay ยอด ${baht(amount)}`} className="qr-img" /> : <div className="qr-img qr-loading" />}
      <div className="qr-amount">{baht(amount)}</div>
      {name && <div className="qr-name">ชื่อบัญชี: {name}</div>}
      {src && (
        <a className="btn btn-sm btn-ghost" href={src} download={`promptpay-${amount}.png`}>
          บันทึกรูป QR
        </a>
      )}
    </div>
  );
}

export function regWindowText(e: Pick<EventSummary, 'reg_open' | 'reg_open_at' | 'reg_close_at' | 'status'>): string {
  if (e.status === 'finished') return 'จบงานแล้ว';
  if (e.reg_open) return e.reg_close_at ? `ปิดรับ ${thaiDateTime(e.reg_close_at)} (${timeLeft(e.reg_close_at)})` : 'เปิดรับสมัคร';
  if (e.reg_open_at && Date.parse(e.reg_open_at) > Date.now()) return `เปิดรับ ${thaiDateTime(e.reg_open_at)}`;
  return 'ปิดรับสมัครแล้ว';
}

const Icon = {
  date: (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
      <rect x="3" y="5" width="18" height="16" rx="2" />
      <path d="M3 10h18M8 3v4M16 3v4" />
    </svg>
  ),
  place: (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
      <path d="M12 21s-7-6.1-7-11.5a7 7 0 0 1 14 0C19 14.9 12 21 12 21z" />
      <circle cx="12" cy="9.5" r="2.5" />
    </svg>
  ),
};

/** สถานะสั้น ๆ ท้ายการ์ด */
function cardStatus(e: EventSummary): { text: string; tone: 'open' | 'soon' | 'closed' | 'done' } {
  if (e.status === 'finished') return { text: e.cert_published ? 'จบแล้ว · มีเกียรติบัตร' : 'จบงานแล้ว', tone: 'done' };
  if (e.reg_open) {
    if (e.seats_left === 0) return { text: 'เต็มแล้ว', tone: 'closed' };
    if (!e.reg_close_at) return { text: 'เปิดรับสมัคร', tone: 'open' };
    return { text: `ปิดรับสมัคร${timeLeft(e.reg_close_at)}`, tone: 'open' };
  }
  if (e.reg_open_at && Date.parse(e.reg_open_at) > Date.now()) return { text: `เปิดรับ ${thaiDate(e.reg_open_at, 'short')}`, tone: 'soon' };
  return { text: 'ปิดรับสมัครแล้ว', tone: 'closed' };
}

/** การ์ดงานแข่งขันแบบกะทัดรัด: โปสเตอร์แนวตั้งหรือแนวนอนก็แสดงเต็มภาพ ไม่ถูกตัด */
/** ช่องทางติดต่อ (Facebook และโทรศัพท์เป็นช่องทางหลัก) ใช้ทั้งหน้าแรกและท้ายเว็บ */
export function contactLinks(site: Site) {
  const fb = site.contact_facebook.trim();
  const line = site.contact_line.trim();
  const phone = site.contact_phone.replace(/\D/g, '');
  return [
    fb && { key: 'fb', href: fb.startsWith('http') ? fb : `https://facebook.com/${fb}`, label: 'Facebook', external: true },
    phone && { key: 'tel', href: `tel:${phone}`, label: `โทร ${formatPhone(phone)}`, external: false },
    line && { key: 'line', href: line.startsWith('@') ? `https://line.me/R/ti/p/${encodeURIComponent(line)}` : '', label: `LINE ${line}`, external: true },
    site.contact_email && { key: 'mail', href: `mailto:${site.contact_email}`, label: site.contact_email, external: false },
  ].filter(Boolean) as { key: string; href: string; label: string; external: boolean }[];
}

export function EventCard({ e }: { e: EventSummary }) {
  const st = cardStatus(e);
  const poster = e.poster_key ? fileUrl(e.poster_key) : '';
  return (
    <Link to={`/events/${e.slug}`} className="event-card">
      {e.pinned && <span className="pin-flag">ปักหมุด</span>}
      <div className="event-card-media">
        {poster ? (
          <>
            <img className="ec-poster-bg" src={poster} alt="" aria-hidden loading="lazy" />
            <img className="ec-poster" src={poster} alt={`โปสเตอร์ ${e.name}`} loading="lazy" />
          </>
        ) : (
          <div className="event-card-placeholder">
            <LogoMark size={56} />
          </div>
        )}
      </div>
      <div className="event-card-body">
        <h3>{e.name}</h3>
        <ul className="ec-facts">
          {e.event_date && (
            <li>
              {Icon.date}
              <span>{thaiDateRangeShort(e.event_date, e.event_end_date)}</span>
            </li>
          )}
          {e.venue && (
            <li>
              {Icon.place}
              <span>{e.venue}</span>
            </li>
          )}
        </ul>
        <div className="ec-foot">
          <span className={`ec-status is-${st.tone}`}>{st.text}</span>
        </div>
      </div>
    </Link>
  );
}

/** ปุ่มสร้าง PDF จากแม่แบบ (ทำงานในเบราว์เซอร์) */
export function DocButton({
  template,
  items,
  filename,
  label,
  className = 'btn btn-sm',
  open = false,
}: {
  template: DocTemplate | null | undefined;
  items: DocData[];
  filename: string;
  label: string;
  className?: string;
  /** true = เปิด PDF ในแท็บใหม่ (สำหรับพิมพ์) แทนการดาวน์โหลด */
  open?: boolean;
}) {
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState('');
  if (!isTemplateReady(template) || !items.length) return null;
  return (
    <>
      <button
        type="button"
        className={className}
        disabled={!!busy}
        onClick={async () => {
          setErr('');
          setBusy('กำลังสร้าง…');
          // เปิดแท็บทันทีตอนกด (ไม่งั้นเบราว์เซอร์บล็อกป๊อปอัป) แล้วค่อยใส่ PDF เมื่อสร้างเสร็จ
          const win = open ? window.open('', '_blank') : null;
          try {
            const blob = await buildPdf(template, items, (d, t) => t > 1 && setBusy(`กำลังสร้าง ${d}/${t}`));
            if (win) win.location.href = URL.createObjectURL(blob);
            else downloadBlob(blob, `${safeFilename(filename)}.pdf`);
          } catch (e) {
            win?.close();
            setErr((e as Error).message || 'สร้างไฟล์ไม่สำเร็จ');
          } finally {
            setBusy(null);
          }
        }}
      >
        {busy ?? label}
      </button>
      {err && <span className="text-error small">{err}</span>}
    </>
  );
}

/** เข้าสู่ระบบด้วยเบอร์โทร + PIN */
type LoginMode = 'pin' | 'newpin' | 'forgot';

/**
 * เข้าสู่ระบบด้วยเบอร์ + PIN · ถ้าผู้จัดรีเซ็ต PIN ให้ตั้ง PIN ใหม่เอง
 * ลืม PIN: กู้คืนผ่านผู้จัดเท่านั้น (ในหน้าสมัคร เลือกสมัครโดยไม่เข้าระบบได้ ผ่าน onGuest)
 * ไม่ใช้ <form> ซ้อน (ใช้ในฟอร์มสมัครได้) · กด Enter ในช่องใดก็ได้ = กดปุ่มหลัก
 */
export function LoginForm({
  initialPhone = '',
  lockPhone,
  initialMode = 'pin',
  onDone,
  onGuest,
  compact,
}: {
  initialPhone?: string;
  /** ซ่อนช่องเบอร์ (กรอกไว้ด้านบนแล้ว) */
  lockPhone?: boolean;
  initialMode?: LoginMode;
  onDone?: () => void;
  /** ลืม PIN แล้วเลือกสมัครโดยไม่เข้าระบบ (เฉพาะหน้าสมัคร) */
  onGuest?: () => void;
  compact?: boolean;
}) {
  const { site } = useSite();
  const [mode, setMode] = useState<LoginMode>(initialMode);
  const [phone, setPhone] = useState(initialPhone);
  const [pin, setPin] = useState('');
  const [pin2, setPin2] = useState('');
  const [err, setErr] = useState('');
  const [info, setInfo] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => setPhone(initialPhone), [initialPhone]);
  useEffect(() => setMode(initialMode), [initialMode]);

  const switchMode = (m: LoginMode, message = '') => {
    setMode(m);
    setPin('');
    setPin2('');
    setErr('');
    setInfo(message);
  };

  function check(): string {
    if (!/^(0\d{8,9}|66\d{8,9})$/.test(phone.replace(/\D/g, ''))) return 'กรุณากรอกเบอร์โทรที่ใช้สมัคร';
    if (pin.length !== 6) return mode === 'pin' ? 'กรุณาใส่ PIN 6 หลัก' : 'กรุณาตั้ง PIN ใหม่ 6 หลัก';
    if (mode === 'newpin' && pin !== pin2) return 'PIN ทั้ง 2 ช่องไม่ตรงกัน';
    return '';
  }

  async function submit() {
    if (busy || mode === 'forgot') return;
    const m = check();
    if (m) return setErr(m);
    setErr('');
    setBusy(true);
    try {
      const r = mode === 'pin' ? await api.login(phone, pin) : await api.newPin(phone, pin);
      tokens.setAccount(r.token);
      onDone?.();
    } catch (ex) {
      const ae = ex as ApiError;
      if (ae.code === 'need_new_pin') return switchMode('newpin');
      if (ae.code === 'reset_expired') return switchMode('forgot', ae.message);
      setErr(ae.message);
      setPin('');
      setPin2('');
    } finally {
      setBusy(false);
    }
  }

  const contacts = [
    site.contact_line && `LINE ${site.contact_line}`,
    site.contact_phone && `โทร ${formatPhone(site.contact_phone)}`,
    site.contact_email,
  ].filter(Boolean);

  if (mode === 'forgot')
    return (
      <div className={`stack ${compact ? '' : 'login-form'}`}>
        {info && <Notice tone="warn">{info}</Notice>}
        <div className="forgot-box">
          <strong>ลืม PIN</strong>
          <ol className="forgot-steps">
            <li>
              ติดต่อผู้จัดเพื่อขอรีเซ็ต PIN
              {contacts.length > 0 && (
                <span className="forgot-contacts">
                  {contacts.map((c) => (
                    <span key={c as string}>{c}</span>
                  ))}
                </span>
              )}
            </li>
            <li>ผู้จัดตรวจสอบแล้วกดรีเซ็ตให้</li>
            <li>กลับมากรอกเบอร์นี้อีกครั้ง ระบบจะให้ตั้ง PIN ใหม่เอง (ภายใน 3 วันหลังรีเซ็ต)</li>
          </ol>
        </div>
        {onGuest && (
          <div className="guest-offer">
            <div>
              <strong>สมัครเลยโดยไม่ต้องรอ</strong>
              <p className="small muted">
                กรอกข้อมูลผู้ติดต่อและผู้เข้าแข่งขันใหม่ ใบสมัครยังผูกกับเบอร์{' '}
                <span className="text-strong">{formatPhone(phone)}</span> เมื่อได้ PIN ใหม่จะเห็นใบสมัครนี้ในบัญชี
              </p>
            </div>
            <button type="button" className="btn btn-secondary" onClick={onGuest}>
              สมัครโดยไม่เข้าระบบ
            </button>
          </div>
        )}
        <button type="button" className="link-btn self-start" onClick={() => switchMode('pin')}>
          ← กลับไปใส่ PIN
        </button>
      </div>
    );

  return (
    <div
      className={`stack ${compact ? '' : 'login-form'}`}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && (e.target as HTMLElement).tagName === 'INPUT') {
          e.preventDefault();
          submit();
        }
      }}
    >
      {mode === 'newpin' && (
        <Notice tone="info">
          <span>
            <strong>เบอร์นี้ได้รับการรีเซ็ต PIN แล้ว</strong> ตั้ง PIN ใหม่ 6 หลักที่จำง่ายสำหรับคุณได้เลย
          </span>
        </Notice>
      )}
      {info && <Notice tone="warn">{info}</Notice>}
      {lockPhone ? (
        <div className="small muted">
          เบอร์ <strong className="text-strong">{formatPhone(phone)}</strong>
        </div>
      ) : (
        <Field label="เบอร์โทรที่ใช้สมัคร">
          <input className="input input-lg" type="tel" inputMode="tel" autoComplete="tel" placeholder="08x-xxx-xxxx" value={phone} onChange={(e) => setPhone(e.target.value)} />
        </Field>
      )}
      {mode === 'pin' ? (
        <Field label="PIN 6 หลัก">
          <PinInput value={pin} onChange={setPin} autoFocus={!!initialPhone} />
        </Field>
      ) : (
        <div className="grid-2">
          <Field label="PIN ใหม่ 6 หลัก">
            <PinInput value={pin} onChange={setPin} autoFocus />
          </Field>
          <Field label="ยืนยัน PIN ใหม่">
            <PinInput value={pin2} onChange={setPin2} />
          </Field>
        </div>
      )}
      <div aria-live="assertive">
        <ErrorBox>{err}</ErrorBox>
      </div>
      <button type="button" className="btn btn-primary btn-lg" disabled={busy} onClick={submit}>
        {busy ? 'กำลังตรวจสอบ…' : mode === 'pin' ? 'เข้าสู่ระบบ' : 'ตั้ง PIN ใหม่และเข้าสู่ระบบ'}
      </button>
      {mode === 'pin' && (
        <button type="button" className="link-btn self-start" onClick={() => switchMode('forgot')}>
          ลืม PIN?
        </button>
      )}
    </div>
  );
}

/** นับถอยหลังถึงเวลาที่กำหนด (มิลลิวินาทีที่เหลือ · null = ไม่มีกำหนด) */
export function useCountdown(deadline: string | null | undefined) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!deadline) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [deadline]);
  return deadline ? Math.max(0, Date.parse(deadline) - now) : null;
}

/** เวลาที่เหลือสำหรับส่งสลิป (15 นาทีหลังสมัคร) */
export function PayCountdown({ deadline, big = false }: { deadline: string | null | undefined; big?: boolean }) {
  const ms = useCountdown(deadline);
  if (ms === null) return null;
  if (ms <= 0) return <span className={`pay-timer is-over ${big ? 'is-big' : ''}`}>หมดเวลาส่งสลิป</span>;
  const m = Math.floor(ms / 60_000);
  const s = Math.floor((ms % 60_000) / 1000);
  return (
    <span className={`pay-timer ${ms < 3 * 60_000 ? 'is-low' : ''} ${big ? 'is-big' : ''}`} role="timer">
      เหลือเวลาส่งสลิป <strong>{`${m}:${String(s).padStart(2, '0')}`}</strong> นาที
    </span>
  );
}

