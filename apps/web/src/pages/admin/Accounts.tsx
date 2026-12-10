import { useState } from 'react';
import { admin, type AdminAccount } from '../../api';
import { Empty, ErrorBox, Field, Modal, Spinner, useLoad } from '../../components/ui';
import { formatPhone, thaiDate } from '../../lib/format';

export function Accounts() {
  const [q, setQ] = useState('');
  const [query, setQuery] = useState('');
  const { data, loading, error, reload } = useLoad(() => admin.accounts(query), [query]);
  const [reset, setReset] = useState<{ acc: AdminAccount; until: string } | null>(null);
  const [phoneFor, setPhoneFor] = useState<AdminAccount | null>(null);

  return (
    <div className="stack-lg">
      <h1 className="page-title">บัญชีผู้สมัคร</h1>
      <ul className="muted help-list">
        <li>
          <strong>ลืม PIN:</strong> กู้คืนผ่านผู้จัดเท่านั้น ยืนยันตัวตนทางโทรศัพท์/LINE แล้วกด "รีเซ็ต PIN" ผู้สมัครกรอกเบอร์เดิมครั้งถัดไป (ภายใน 3 วัน)
          ระบบจะแจ้งว่าเบอร์นี้ถูกรีเซ็ตและให้ตั้ง PIN ใหม่เอง ผู้จัดไม่ต้องรู้ PIN · ระหว่างรอ ผู้สมัครเลือก "สมัครโดยไม่เข้าระบบ" ได้ ใบสมัครยังผูกกับบัญชีของเบอร์นั้น
        </li>
        <li>
          <strong>กรอกเบอร์ผิดตอนสมัคร:</strong> ค้นด้วยชื่อผู้ติดต่อ ชื่อนักเรียน หรือรหัสใบสมัคร แล้วกด "แก้เบอร์" ใบสมัครทั้งหมดของบัญชีจะย้ายไปเบอร์ใหม่
        </li>
      </ul>
      <form
        className="card row-wrap"
        onSubmit={(e) => {
          e.preventDefault();
          setQuery(q);
        }}
      >
        <input
          className="input grow"
          placeholder="ค้นหาเบอร์โทร ชื่อผู้ติดต่อ ชื่อนักเรียน สังกัด หรือรหัสใบสมัคร"
          aria-label="ค้นหาบัญชี"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <button className="btn btn-primary">ค้นหา</button>
      </form>
      {loading ? (
        <Spinner />
      ) : error ? (
        <ErrorBox onRetry={reload}>{error}</ErrorBox>
      ) : data?.length ? (
        <div className="table-wrap card flush">
          <table className="table">
            <thead>
              <tr>
                <th>เบอร์โทร</th>
                <th>ผู้ติดต่อ</th>
                <th className="num">คนในบัญชี</th>
                <th className="num">ใบสมัคร</th>
                <th>สร้างเมื่อ</th>
                <th className="num">จัดการ</th>
              </tr>
            </thead>
            <tbody>
              {data.map((a) => (
                <tr key={a.id}>
                  <td>
                    {formatPhone(a.phone)}
                    {a.locked_until && Date.parse(a.locked_until) > Date.now() && <div className="text-error small">ล็อกชั่วคราว (ใส่ PIN ผิด)</div>}
                    {a.pin_reset_until && Date.parse(a.pin_reset_until) > Date.now() && (
                      <div className="text-warn small">รอผู้สมัครตั้ง PIN ใหม่ (ถึง {thaiDate(a.pin_reset_until, 'short')})</div>
                    )}
                  </td>
                  <td>
                    {a.contact_name}
                    <div className="muted small">{a.affiliation}</div>
                  </td>
                  <td className="num">{a.people_count}</td>
                  <td className="num">{a.reg_count}</td>
                  <td className="muted small">{thaiDate(a.created_at, 'short')}</td>
                  <td className="num">
                    <div className="acct-actions">
                    <button className="btn btn-sm btn-ghost" onClick={() => setPhoneFor(a)}>
                      แก้เบอร์
                    </button>
                    <button
                      className="btn btn-sm"
                      onClick={async () => {
                        if (
                          !confirm(
                            `รีเซ็ต PIN ของ ${a.contact_name} (${formatPhone(a.phone)})?\nPIN เดิมจะใช้ไม่ได้ และผู้สมัครต้องตั้ง PIN ใหม่เองตอนเข้าระบบครั้งถัดไป (ภายใน 3 วัน)`,
                          )
                        )
                          return;
                        try {
                          const r = await admin.resetPin(a.id);
                          setReset({ acc: a, until: r.until });
                          reload();
                        } catch (ex) {
                          alert((ex as Error).message);
                        }
                      }}
                    >
                      รีเซ็ต PIN
                    </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <Empty>ไม่พบบัญชี</Empty>
      )}
      <PhoneModal acc={phoneFor} onClose={() => setPhoneFor(null)} onSaved={reload} />
      <Modal open={!!reset} onClose={() => setReset(null)} title="รีเซ็ต PIN แล้ว">
        {reset && (
          <div className="stack">
            <p>
              แจ้ง {reset.acc.contact_name} ว่า <strong>เข้าระบบด้วยเบอร์ {formatPhone(reset.acc.phone)}</strong> ภายใน {thaiDate(reset.until, 'short')} แล้วระบบจะให้ตั้ง PIN
              ใหม่เอง
            </p>
            <p className="muted small">ถ้าเลยเวลา กด "รีเซ็ต PIN" ให้ใหม่ได้</p>
          </div>
        )}
      </Modal>
    </div>
  );
}

/** แก้เบอร์โทรของบัญชี (ผู้สมัครกรอกผิดตอนสมัครครั้งแรก) */
function PhoneModal({ acc, onClose, onSaved }: { acc: AdminAccount | null; onClose: () => void; onSaved: () => void }) {
  const [phone, setPhone] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <Modal open={!!acc} onClose={onClose} title="แก้เบอร์โทรของบัญชี">
      {acc && (
        <form
          className="stack"
          onSubmit={async (e) => {
            e.preventDefault();
            setErr('');
            setBusy(true);
            try {
              await admin.setPhone(acc.id, phone);
              setPhone('');
              onSaved();
              onClose();
            } catch (ex) {
              setErr((ex as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          <p>
            {acc.contact_name} · เบอร์ปัจจุบัน <strong>{formatPhone(acc.phone)}</strong>
          </p>
          <Field label="เบอร์ที่ถูกต้อง" hint="ตรวจกับผู้สมัครให้แน่ใจก่อนบันทึก ใบสมัครทั้งหมดของบัญชีจะย้ายไปเบอร์นี้">
            <input className="input input-lg" type="tel" inputMode="tel" placeholder="08x-xxx-xxxx" value={phone} onChange={(e) => setPhone(e.target.value)} autoFocus />
          </Field>
          <ErrorBox>{err}</ErrorBox>
          <div className="row-wrap">
            <button className="btn btn-primary" disabled={busy || phone.replace(/\D/g, '').length < 9}>
              {busy ? 'กำลังบันทึก…' : 'บันทึกเบอร์ใหม่'}
            </button>
            <button type="button" className="btn btn-ghost" onClick={onClose}>
              ยกเลิก
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
}
