import { useState } from 'react';
import { admin, type AdminRegistration } from '../../api';
import { Empty, ErrorBox, Spinner, useLoad } from '../../components/ui';
import { baht, formatPhone, thaiDateTime } from '../../lib/format';
import { SlipReview } from './common';

export function Pending() {
  const { data, loading, error, reload } = useLoad(() => admin.pending(), []);
  const [review, setReview] = useState<AdminRegistration | null>(null);
  return (
    <div className="stack-lg">
      <div className="card-head">
        <h1 className="page-title">รอตรวจสลิป</h1>
        <button className="btn btn-sm btn-ghost" onClick={reload}>
          รีเฟรช
        </button>
      </div>
      {loading && !data ? (
        <Spinner />
      ) : error ? (
        <ErrorBox onRetry={reload}>{error}</ErrorBox>
      ) : data?.length ? (
        <>
          <p className="muted">เรียงจากแนบสลิปก่อน · กดเพื่อเปิดสลิปเทียบยอด แล้วยืนยันหรือปฏิเสธ</p>
          <div className="pending-grid">
            {data.map((r) => (
              <button key={r.id} className="pending-card" onClick={() => setReview(r)}>
                <div className="pending-amount">{baht(r.amount)}</div>
                <div>
                  <strong>{r.contact_name}</strong> · {formatPhone(r.contact_phone)}
                </div>
                <div className="muted small">
                  {r.event_name} · {r.participants.length} รายการ · รหัส {r.code}
                </div>
                <div className="muted small">แนบสลิป {thaiDateTime(r.slip_uploaded_at)}</div>
              </button>
            ))}
          </div>
        </>
      ) : (
        <Empty>ไม่มีสลิปที่รอตรวจ 🎉</Empty>
      )}
      <SlipReview reg={review} onClose={() => setReview(null)} onChanged={reload} />
    </div>
  );
}
