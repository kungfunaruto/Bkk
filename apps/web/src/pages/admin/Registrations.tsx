import { Fragment, useMemo, useState, type FormEvent } from 'react';
import { admin, type AdminEvent, type AdminParticipant, type AdminRegistration } from '../../api';
import { Empty, ErrorBox, Field, Modal, Spinner, StatusBadge, useLoad } from '../../components/ui';
import { baht, divisionLabel, formatPhone, fullName, STATUS_LABEL, thaiCollator, thaiDateTime, type RegStatus } from '../../lib/format';
import { downloadBlob } from '../../lib/image';
import { SlipReview } from './common';

const csvCell = (v: unknown) => {
  const s = String(v ?? '');
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

function exportCsv(e: AdminEvent, regs: AdminRegistration[]) {
  const head = ['รหัสใบสมัคร', 'สถานะ', 'กีฬา', 'รุ่น', 'รหัสทีม', 'คำนำหน้า', 'ชื่อ', 'นามสกุล', 'โรงเรียน', 'ค่าสมัคร', 'รางวัล', 'ผู้ติดต่อ', 'เบอร์โทร', 'อีเมล', 'สังกัด', 'วันที่สมัคร'];
  const lines = [head.map(csvCell).join(',')];
  const divOrder = new Map(e.divisions.map((d, i) => [d.id, i]));
  const rows = regs
    .flatMap((r) => r.participants.map((p) => ({ r, p })))
    .sort((a, b) => (divOrder.get(a.p.division_id) ?? 0) - (divOrder.get(b.p.division_id) ?? 0) || thaiCollator.compare(a.p.first_name, b.p.first_name));
  for (const { r, p } of rows) {
    lines.push(
      [r.code, STATUS_LABEL[r.status], p.sport, p.division_name, p.team_code ?? '', p.prefix, p.first_name, p.last_name, p.school, p.fee, p.award, r.contact_name, r.contact_phone, r.contact_email, r.affiliation, thaiDateTime(r.created_at)]
        .map(csvCell)
        .join(','),
    );
  }
  // BOM ให้ Excel อ่านภาษาไทยถูก
  downloadBlob(new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' }), `ผู้สมัคร ${e.name}.csv`);
}

export function Registrations({ e }: { e: AdminEvent }) {
  const { data, loading, error, reload } = useLoad(() => admin.registrations(e.id), [e.id]);
  const [status, setStatus] = useState<RegStatus | 'all' | 'active'>('active');
  const [div, setDiv] = useState<number | 'all'>('all');
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<number | null>(null);
  const [review, setReview] = useState<AdminRegistration | null>(null);
  const [editP, setEditP] = useState<AdminParticipant | null>(null);

  const regs = useMemo(() => data ?? [], [data]);
  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    return regs.filter((r) => {
      if (status === 'active' ? r.status === 'cancelled' : status !== 'all' && r.status !== status) return false;
      if (div !== 'all' && !r.participants.some((p) => p.division_id === div)) return false;
      if (!s) return true;
      return (
        r.code.toLowerCase().includes(s) ||
        r.contact_name.toLowerCase().includes(s) ||
        r.contact_phone.includes(s.replace(/\D/g, '') || '@@') ||
        r.affiliation.toLowerCase().includes(s) ||
        r.participants.some((p) => fullName(p).toLowerCase().includes(s) || p.school.toLowerCase().includes(s))
      );
    });
  }, [regs, status, div, q]);

  const counts = useMemo(() => {
    const c: Record<string, number> = {};
    for (const r of regs) c[r.status] = (c[r.status] ?? 0) + 1;
    return c;
  }, [regs]);

  if (loading && !data) return <Spinner />;
  if (error) return <ErrorBox onRetry={reload}>{error}</ErrorBox>;

  async function setRegStatus(r: AdminRegistration, s: RegStatus) {
    const msg = s === 'cancelled' ? `ยกเลิกใบสมัคร ${r.code}? (ที่นั่งจะว่างให้คนอื่น)` : `เปลี่ยนสถานะ ${r.code} เป็น "${STATUS_LABEL[s]}"?`;
    if (!confirm(msg)) return;
    try {
      await admin.setStatus(r.id, s);
      reload();
    } catch (ex) {
      alert((ex as Error).message);
    }
  }

  const paidTotal = regs.filter((r) => r.status === 'paid').reduce((s, r) => s + r.amount, 0);

  return (
    <div className="stack">
      <div className="stats">
        <div className="stat">
          <span>ใบสมัคร</span>
          <strong>{regs.filter((r) => r.status !== 'cancelled').length}</strong>
        </div>
        <div className="stat">
          <span>ผู้เข้าแข่งขัน</span>
          <strong>{regs.filter((r) => r.status !== 'cancelled').reduce((s, r) => s + r.participants.length, 0)}</strong>
        </div>
        <div className="stat">
          <span>รอตรวจสลิป</span>
          <strong>{counts.pending_review ?? 0}</strong>
        </div>
        <div className="stat">
          <span>ยอดที่ยืนยันแล้ว</span>
          <strong>{baht(paidTotal)}</strong>
        </div>
      </div>

      <div className="card filters">
        <select className="input" value={status} onChange={(x) => setStatus(x.target.value as typeof status)}>
          <option value="active">ทุกสถานะ (ยกเว้นยกเลิก)</option>
          <option value="all">ทั้งหมด</option>
          {(Object.keys(STATUS_LABEL) as RegStatus[]).map((s) => (
            <option key={s} value={s}>
              {STATUS_LABEL[s]} ({counts[s] ?? 0})
            </option>
          ))}
        </select>
        <select className="input" value={div} onChange={(x) => setDiv(x.target.value === 'all' ? 'all' : Number(x.target.value))}>
          <option value="all">ทุกรุ่น</option>
          {e.divisions.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
        </select>
        <input className="input grow" placeholder="ค้นหา รหัส ชื่อ เบอร์ โรงเรียน" value={q} onChange={(x) => setQ(x.target.value)} />
        <button className="btn" onClick={() => exportCsv(e, filtered)} disabled={!filtered.length}>
          ดาวน์โหลด Excel (CSV)
        </button>
      </div>

      {filtered.length ? (
        <div className="table-wrap card flush">
          <table className="table">
            <thead>
              <tr>
                <th>รหัส</th>
                <th>ผู้ติดต่อ</th>
                <th>ผู้เข้าแข่งขัน</th>
                <th className="num">ยอด</th>
                <th>สถานะ</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {filtered.map((r) => (
                <Fragment key={r.id}>
                  <tr className="clickable" onClick={() => setOpen(open === r.id ? null : r.id)}>
                    <td>
                      <code>{r.code}</code>
                      <div className="muted small">{thaiDateTime(r.created_at)}</div>
                    </td>
                    <td>
                      {r.contact_name}
                      <div className="muted small">
                        {formatPhone(r.contact_phone)}
                        {r.affiliation && ` · ${r.affiliation}`}
                      </div>
                    </td>
                    <td className="small">
                      {r.participants.slice(0, 3).map((p) => (
                        <div key={p.id}>
                          {fullName(p)} <span className="muted">({p.division_name})</span>
                        </div>
                      ))}
                      {r.participants.length > 3 && <div className="muted">+ อีก {r.participants.length - 3} รายการ</div>}
                    </td>
                    <td className="num">{baht(r.amount)}</td>
                    <td>
                      <StatusBadge status={r.status} />
                    </td>
                    <td onClick={(x) => x.stopPropagation()}>
                      <div className="row-wrap nowrap">
                        {r.slip_key && (
                          <button className="btn btn-sm" onClick={() => setReview(r)}>
                            {r.status === 'pending_review' ? 'ตรวจสลิป' : 'ดูสลิป'}
                          </button>
                        )}
                        {r.status === 'awaiting_payment' && r.amount > 0 && (
                          <button className="btn btn-sm btn-ghost" onClick={() => setRegStatus(r, 'paid')} title="กรณีรับเงินสด/โอนแล้วแจ้งทางอื่น">
                            รับเงินแล้ว
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                  {open === r.id && (
                    <tr className="detail-row">
                      <td colSpan={6}>
                        <RegDetail r={r} onEditParticipant={setEditP} onStatus={(s) => setRegStatus(r, s)} onSaved={reload} />
                      </td>
                    </tr>
                  )}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <Empty>{regs.length ? 'ไม่พบใบสมัครตามเงื่อนไข' : 'ยังไม่มีใบสมัคร'}</Empty>
      )}

      <SlipReview reg={review} onClose={() => setReview(null)} onChanged={reload} />
      <ParticipantModal p={editP} e={e} onClose={() => setEditP(null)} onSaved={reload} />
    </div>
  );
}

function RegDetail({
  r,
  onEditParticipant,
  onStatus,
  onSaved,
}: {
  r: AdminRegistration;
  onEditParticipant: (p: AdminParticipant) => void;
  onStatus: (s: RegStatus) => void;
  onSaved: () => void;
}) {
  const [edit, setEdit] = useState(false);
  const [f, setF] = useState({ contact_name: r.contact_name, contact_email: r.contact_email, affiliation: r.affiliation, note: r.note });
  const [err, setErr] = useState('');
  async function save(ev: FormEvent) {
    ev.preventDefault();
    try {
      await admin.updateRegistration(r.id, f);
      setEdit(false);
      onSaved();
    } catch (ex) {
      setErr((ex as Error).message);
    }
  }
  return (
    <div className="reg-detail stack">
      <table className="table table-inner">
        <tbody>
          {r.participants.map((p) => (
            <tr key={p.id}>
              <td>{fullName(p)}</td>
              <td className="muted">{p.school}</td>
              <td>
                {divisionLabel({ name: p.division_name, sport: p.sport })}
                {p.team_code && <div className="muted small">ทีม {p.team_code}</div>}
              </td>
              <td className="num">{baht(p.fee)}</td>
              <td className="muted">{p.award}</td>
              <td>
                <button className="btn btn-sm btn-ghost" onClick={() => onEditParticipant(p)}>
                  แก้ไข
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {edit ? (
        <form className="grid-2" onSubmit={save}>
          <Field label="ผู้ติดต่อ">
            <input className="input" value={f.contact_name} onChange={(x) => setF({ ...f, contact_name: x.target.value })} />
          </Field>
          <Field label="อีเมล">
            <input className="input" value={f.contact_email} onChange={(x) => setF({ ...f, contact_email: x.target.value })} />
          </Field>
          <Field label="สังกัด">
            <input className="input" value={f.affiliation} onChange={(x) => setF({ ...f, affiliation: x.target.value })} />
          </Field>
          <Field label="หมายเหตุ">
            <input className="input" value={f.note} onChange={(x) => setF({ ...f, note: x.target.value })} />
          </Field>
          <ErrorBox>{err}</ErrorBox>
          <div className="row-wrap">
            <button className="btn btn-sm btn-primary">บันทึก</button>
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => setEdit(false)}>
              ยกเลิก
            </button>
          </div>
        </form>
      ) : (
        <div className="small muted">
          {r.contact_email && <>อีเมล {r.contact_email} · </>}
          {r.note && <>หมายเหตุ: {r.note} · </>}
          {r.reject_reason && <>เหตุผลที่ปฏิเสธ: {r.reject_reason} · </>}
          <a href={`/r/${r.code}`} target="_blank" rel="noreferrer">
            เปิดหน้าใบสมัคร ↗
          </a>
        </div>
      )}
      <div className="row-wrap">
        {!edit && (
          <button className="btn btn-sm btn-ghost" onClick={() => setEdit(true)}>
            แก้ข้อมูลผู้ติดต่อ
          </button>
        )}
        {r.status !== 'cancelled' ? (
          <button className="btn btn-sm btn-danger-ghost" onClick={() => onStatus('cancelled')}>
            ยกเลิกใบสมัคร
          </button>
        ) : (
          <button className="btn btn-sm btn-ghost" onClick={() => onStatus(r.slip_key ? 'pending_review' : 'awaiting_payment')}>
            กู้ใบสมัครคืน
          </button>
        )}
        {r.status === 'paid' && (
          <button className="btn btn-sm btn-ghost" onClick={() => onStatus(r.slip_key ? 'pending_review' : 'awaiting_payment')}>
            ย้อนสถานะเป็นยังไม่ชำระ
          </button>
        )}
      </div>
    </div>
  );
}

function ParticipantModal({ p, e, onClose, onSaved }: { p: AdminParticipant | null; e: AdminEvent; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState<AdminParticipant | null>(null);
  const [err, setErr] = useState('');
  const cur = f && p && f.id === p.id ? f : p;
  if (!p || !cur) return null;
  const set = (patch: Partial<AdminParticipant>) => setF({ ...cur, ...patch });
  return (
    <Modal open onClose={() => { setF(null); onClose(); }} title="แก้ไขผู้เข้าแข่งขัน">
      <form
        className="stack"
        onSubmit={async (ev) => {
          ev.preventDefault();
          setErr('');
          try {
            await admin.updateParticipant(cur.id, cur);
            setF(null);
            onClose();
            onSaved();
          } catch (ex) {
            setErr((ex as Error).message);
          }
        }}
      >
        <div className="grid-2">
          <Field label="คำนำหน้า">
            <input className="input" value={cur.prefix} onChange={(x) => set({ prefix: x.target.value })} />
          </Field>
          <Field label="ชื่อ">
            <input className="input" value={cur.first_name} onChange={(x) => set({ first_name: x.target.value })} />
          </Field>
          <Field label="นามสกุล">
            <input className="input" value={cur.last_name} onChange={(x) => set({ last_name: x.target.value })} />
          </Field>
          <Field label="โรงเรียน/สถาบัน">
            <input className="input" value={cur.school} onChange={(x) => set({ school: x.target.value })} />
          </Field>
          <Field label="รุ่น" hint={cur.team_id ? 'อยู่ในทีม ย้ายรุ่นไม่ได้' : 'ย้ายรุ่นไม่เปลี่ยนค่าสมัครที่จ่ายแล้ว · ย้ายได้เฉพาะรุ่นเดี่ยว'}>
            <select className="input" value={cur.division_id} disabled={!!cur.team_id} onChange={(x) => set({ division_id: Number(x.target.value) })}>
              {e.divisions
                .filter((d) => d.id === cur.division_id || (!cur.team_id && d.team_size === 1))
                .map((d) => (
                  <option key={d.id} value={d.id}>
                    {divisionLabel(d)}
                  </option>
                ))}
            </select>
          </Field>
          <Field label="รางวัล (บนเกียรติบัตร)">
            <input className="input" value={cur.award} placeholder={e.cert_default_award} onChange={(x) => set({ award: x.target.value })} />
          </Field>
        </div>
        <ErrorBox>{err}</ErrorBox>
        <button className="btn btn-primary">บันทึก</button>
      </form>
    </Modal>
  );
}
