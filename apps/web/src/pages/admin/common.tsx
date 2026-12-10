import { useEffect, useRef, useState } from 'react';
import { admin, type AdminRegistration } from '../../api';
import { ErrorBox, Modal, StatusBadge } from '../../components/ui';
import { baht, formatPhone, fullName, thaiDateTime } from '../../lib/format';
import { compressImage } from '../../lib/image';

/** ปุ่มอัปโหลดไฟล์ไป R2 (รูปถูกย่อก่อนส่ง ยกเว้นแม่แบบเอกสารที่ต้องการความคมชัด) */
export function UploadButton({
  onUploaded,
  accept = 'image/*',
  label = 'อัปโหลดรูป',
  compress = true,
  multiple = false,
  className = 'btn btn-sm',
}: {
  onUploaded: (r: { key: string; name: string; file: File }) => void;
  accept?: string;
  label?: string;
  compress?: boolean;
  multiple?: boolean;
  className?: string;
}) {
  const ref = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  return (
    <span className="upload">
      <input
        ref={ref}
        type="file"
        accept={accept}
        multiple={multiple}
        hidden
        onChange={async (e) => {
          const files = [...(e.target.files ?? [])];
          setErr('');
          for (let i = 0; i < files.length; i++) {
            const f = files[i];
            setBusy(files.length > 1 ? `กำลังอัปโหลด ${i + 1}/${files.length}` : 'กำลังอัปโหลด…');
            try {
              const blob = compress && f.type.startsWith('image/') && f.type !== 'image/gif' ? await compressImage(f, 2000, 0.88) : f;
              const ext = blob.type === 'image/jpeg' ? '.jpg' : '';
              const r = await admin.upload(blob, ext ? f.name.replace(/\.\w+$/, ext) : f.name);
              onUploaded({ key: r.key, name: f.name, file: f });
            } catch (ex) {
              setErr((ex as Error).message);
            }
          }
          setBusy('');
          if (ref.current) ref.current.value = '';
        }}
      />
      <button type="button" className={className} disabled={!!busy} onClick={() => ref.current?.click()}>
        {busy || label}
      </button>
      {err && <span className="text-error small">{err}</span>}
    </span>
  );
}

export const REJECT_REASONS = ['ยอดเงินไม่ตรง', 'สลิปไม่ชัด / อ่านไม่ได้', 'ไม่พบรายการโอนเข้าบัญชี', 'สลิปซ้ำกับใบสมัครอื่น'];

/** ดูสลิป + ยืนยัน / ปฏิเสธ */
export function SlipReview({ reg, onClose, onChanged }: { reg: AdminRegistration | null; onClose: () => void; onChanged: () => void }) {
  const [url, setUrl] = useState<string | null>(null);
  const [err, setErr] = useState('');
  const [reason, setReason] = useState('');
  const [rejecting, setRejecting] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setUrl(null);
    setErr('');
    setReason('');
    setRejecting(false);
    if (!reg?.slip_key) return;
    let u = '';
    admin
      .slipBlob(reg.id)
      .then((b) => {
        u = URL.createObjectURL(b);
        setUrl(u);
      })
      .catch((e) => setErr(e.message));
    return () => {
      if (u) URL.revokeObjectURL(u);
    };
  }, [reg]);

  if (!reg) return null;
  async function act(status: 'paid' | 'rejected') {
    setBusy(true);
    setErr('');
    try {
      await admin.setStatus(reg!.id, status, status === 'rejected' ? reason : undefined);
      onChanged();
      onClose();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open onClose={onClose} title={`ตรวจสลิป · ${reg.code}`} wide>
      <div className="slip-review">
        <div className="slip-image">
          {reg.slip_key ? url ? <a href={url} target="_blank" rel="noreferrer"><img src={url} alt="สลิป" /></a> : <div className="muted">กำลังโหลดสลิป…</div> : <div className="muted">ยังไม่มีสลิป</div>}
        </div>
        <div className="stack">
          <div className="slip-amount">
            ยอดที่ต้องได้รับ <strong>{baht(reg.amount)}</strong>
          </div>
          <div>
            <StatusBadge status={reg.status} />
            {reg.event_name && <div className="muted small">{reg.event_name}</div>}
          </div>
          <div className="small">
            <div>
              <strong>{reg.contact_name}</strong> · {formatPhone(reg.contact_phone)}
            </div>
            {reg.affiliation && <div className="muted">{reg.affiliation}</div>}
            <div className="muted">แนบสลิป {thaiDateTime(reg.slip_uploaded_at)}</div>
          </div>
          <ul className="small plain">
            {reg.participants.map((p) => (
              <li key={p.id}>
                {fullName(p)} — {p.division_name} ({baht(p.fee)})
              </li>
            ))}
          </ul>
          {reg.note && <div className="small">หมายเหตุ: {reg.note}</div>}
          <ErrorBox>{err}</ErrorBox>
          {!rejecting ? (
            <div className="row-wrap">
              <button className="btn btn-success btn-lg" disabled={busy} onClick={() => act('paid')}>
                ✓ ยืนยันการชำระเงิน
              </button>
              <button className="btn btn-danger-ghost" disabled={busy} onClick={() => setRejecting(true)}>
                ✗ ปฏิเสธ
              </button>
            </div>
          ) : (
            <div className="stack">
              <div className="row-wrap">
                {REJECT_REASONS.map((r) => (
                  <button key={r} type="button" className={`btn btn-sm ${reason === r ? 'btn-primary' : 'btn-ghost'}`} onClick={() => setReason(r)}>
                    {r}
                  </button>
                ))}
              </div>
              <input className="input" placeholder="เหตุผล (ผู้สมัครจะเห็นข้อความนี้)" value={reason} onChange={(e) => setReason(e.target.value)} />
              <div className="row-wrap">
                <button className="btn btn-danger" disabled={busy || !reason.trim()} onClick={() => act('rejected')}>
                  ยืนยันการปฏิเสธ
                </button>
                <button className="btn btn-ghost" onClick={() => setRejecting(false)}>
                  ย้อนกลับ
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
}
