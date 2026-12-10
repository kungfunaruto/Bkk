import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { admin, fileUrl, type AdminEvent, type Attachment } from '../../api';
import { ErrorBox, Field, Notice, Spinner, useLoad } from '../../components/ui';
import { isoToLocalInput, localInputToIso } from '../../lib/format';
import { UploadButton } from './common';
import { Documents } from './Documents';
import { Participants } from './Participants';
import { Places } from './Places';
import { PrizesEditor } from './PrizesEditor';
import { TemplateBar, type DivisionsTemplate } from './Templates';
import { Registrations } from './Registrations';

const TABS = [
  ['info', 'ข้อมูลงาน'],
  ['divisions', 'กีฬา / รุ่น / จำนวนรับ'],
  ['prizes', 'รางวัล'],
  ['participants', 'ผู้เข้าแข่งขัน'],
  ['registrations', 'ใบสมัคร'],
  ['results', 'ผลและอันดับ'],
  ['documents', 'เกียรติบัตร'],
] as const;
type Tab = (typeof TABS)[number][0];

export function EventEditor() {
  const { id = '' } = useParams();
  const eid = Number(id);
  const [sp, setSp] = useSearchParams();
  const tab = (sp.get('tab') as Tab) || 'info';
  const { data: e, loading, error, reload } = useLoad(() => admin.event(eid), [eid]);

  if (loading && !e) return <Spinner />;
  if (error || !e) return <ErrorBox onRetry={reload}>{error ?? 'ไม่พบงาน'}</ErrorBox>;

  return (
    <div className="stack-lg">
      <div>
        <Link to="/admin/events" className="muted small">
          ← งานทั้งหมด
        </Link>
        <div className="card-head">
          <h1 className="page-title">{e.name}</h1>
          {e.status !== 'draft' && (
            <a className="btn btn-sm btn-ghost" href={`/events/${e.slug}`} target="_blank" rel="noreferrer">
              ดูหน้างาน ↗
            </a>
          )}
        </div>
      </div>
      <div className="tabs-scroll" role="tablist">
        {TABS.map(([k, label]) => (
          <button key={k} role="tab" aria-selected={tab === k} className={`tab ${tab === k ? 'active' : ''}`} onClick={() => setSp({ tab: k })}>
            {label}
          </button>
        ))}
      </div>
      {tab === 'info' && <InfoTab e={e} onSaved={reload} />}
      {tab === 'divisions' && <DivisionsTab e={e} onSaved={reload} />}
      {tab === 'prizes' && <PrizesEditor e={e} onSaved={reload} />}
      {tab === 'participants' && <Participants e={e} />}
      {tab === 'registrations' && <Registrations e={e} />}
      {tab === 'documents' && <Documents e={e} onSaved={reload} />}
      {tab === 'results' && <ResultsTab e={e} onSaved={reload} />}
    </div>
  );
}

function useSaver(eid: number, onSaved: () => void) {
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  async function save(body: Record<string, unknown>) {
    setBusy(true);
    setErr('');
    setMsg('');
    try {
      await admin.updateEvent(eid, body);
      setMsg('บันทึกแล้ว');
      onSaved();
      setTimeout(() => setMsg(''), 2500);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return { save, msg, err, busy };
}

function InfoTab({ e, onSaved }: { e: AdminEvent; onSaved: () => void }) {
  const nav = useNavigate();
  const [f, setF] = useState(() => ({
    name: e.name,
    slug: e.slug,
    status: e.status,
    event_date: e.event_date ?? '',
    event_end_date: e.event_end_date ?? '',
    venue: e.venue,
    summary: e.summary,
    description: e.description,
    poster_key: e.poster_key ?? '',
    reg_open_at: isoToLocalInput(e.reg_open_at),
    reg_close_at: isoToLocalInput(e.reg_close_at),
    reg_closed: e.reg_closed,
    list_publish_at: isoToLocalInput(e.list_publish_at),
    allow_multi_division: e.allow_multi_division,
    payment_note: e.payment_note,
    attachments: e.attachments as Attachment[],
  }));
  const { save, msg, err, busy } = useSaver(e.id, onSaved);
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((s) => ({ ...s, [k]: v }));

  function submit(ev: FormEvent) {
    ev.preventDefault();
    save({
      ...f,
      reg_open_at: localInputToIso(f.reg_open_at),
      reg_close_at: localInputToIso(f.reg_close_at),
      list_publish_at: localInputToIso(f.list_publish_at),
    });
  }

  return (
    <form className="stack-lg" onSubmit={submit}>
      <section className="card stack">
        <h2>ข้อมูลทั่วไป</h2>
        <div className="grid-2">
          <Field label="ชื่องาน *">
            <input className="input" value={f.name} onChange={(x) => set('name', x.target.value)} required />
          </Field>
          <Field label="สถานะ" hint="ร่าง = ซ่อนจากหน้าเว็บ · จบแล้ว = ย้ายไปส่วนงานที่ผ่านมา">
            <select className="input" value={f.status} onChange={(x) => set('status', x.target.value as AdminEvent['status'])}>
              <option value="draft">ร่าง (ซ่อน)</option>
              <option value="published">เผยแพร่</option>
              <option value="finished">จบแล้ว</option>
            </select>
          </Field>
          <Field label="ลิงก์งาน" hint={`${location.origin}/events/${f.slug}`}>
            <input className="input" value={f.slug} onChange={(x) => set('slug', x.target.value.toLowerCase())} pattern="[a-z0-9][a-z0-9\-]+" />
          </Field>
          <Field label="สถานที่">
            <input className="input" value={f.venue} onChange={(x) => set('venue', x.target.value)} />
          </Field>
          <Field label="วันที่จัด">
            <input className="input" type="date" value={f.event_date} onChange={(x) => set('event_date', x.target.value)} />
          </Field>
          <Field label="ถึงวันที่ (ถ้าจัดหลายวัน)">
            <input className="input" type="date" value={f.event_end_date} onChange={(x) => set('event_end_date', x.target.value)} />
          </Field>
        </div>
        <Field label="คำโปรยสั้น ๆ" hint="แสดงบนการ์ดงานในหน้าแรก">
          <input className="input" value={f.summary} onChange={(x) => set('summary', x.target.value)} maxLength={500} />
        </Field>
        <Field label="รายละเอียด" hint='ขึ้นบรรทัดว่าง = ย่อหน้าใหม่ · "# หัวข้อ" · "- รายการ" · **ตัวหนา** · ลิงก์ http… กดได้'>
          <textarea className="input" rows={10} value={f.description} onChange={(x) => set('description', x.target.value)} />
        </Field>
        <div className="field">
          <span className="field-label">โปสเตอร์</span>
          <div className="row-wrap">
            {f.poster_key && <img src={fileUrl(f.poster_key)} alt="" className="thumb" />}
            <UploadButton onUploaded={(r) => set('poster_key', r.key)} label={f.poster_key ? 'เปลี่ยนโปสเตอร์' : 'อัปโหลดโปสเตอร์'} />
            {f.poster_key && (
              <button type="button" className="btn btn-sm btn-ghost" onClick={() => set('poster_key', '')}>
                นำออก
              </button>
            )}
          </div>
        </div>
      </section>

      <section className="card stack">
        <h2>การรับสมัคร</h2>
        <div className="grid-2">
          <Field label="เปิดรับสมัคร" hint="เว้นว่าง = เปิดทันทีเมื่อเผยแพร่">
            <input className="input" type="datetime-local" value={f.reg_open_at} onChange={(x) => set('reg_open_at', x.target.value)} />
          </Field>
          <Field label="ปิดรับสมัคร" hint="เว้นว่าง = ไม่มีกำหนด">
            <input className="input" type="datetime-local" value={f.reg_close_at} onChange={(x) => set('reg_close_at', x.target.value)} />
          </Field>
        </div>
        <label className="check">
          <input type="checkbox" checked={f.reg_closed} onChange={(x) => set('reg_closed', x.target.checked)} />
          <span>ปิดรับสมัครทันที (ไม่สนใจวันที่ด้านบน)</span>
        </label>
        <label className="check">
          <input type="checkbox" checked={f.allow_multi_division} onChange={(x) => set('allow_multi_division', x.target.checked)} />
          <span>
            ให้ 1 คนลงได้หลายรุ่น <span className="muted small">(ปกติปิดไว้ เพราะทุกรุ่นแข่งพร้อมกัน เปิดเฉพาะงานที่แข่งคนละวัน/คนละเวลา)</span>
          </span>
        </label>
        <div className="grid-2">
          <Field label="ประกาศรายชื่อผู้สมัคร" hint="เว้นว่าง = ยังไม่ประกาศ · แสดงเฉพาะผู้ที่ชำระเงินแล้ว ไม่แสดงสถานะการชำระเงิน">
            <div className="row-wrap">
              <input className="input" type="datetime-local" value={f.list_publish_at} onChange={(x) => set('list_publish_at', x.target.value)} />
              <button type="button" className="btn btn-sm btn-ghost" onClick={() => set('list_publish_at', isoToLocalInput(new Date().toISOString()))}>
                ประกาศตอนนี้
              </button>
            </div>
          </Field>
        </div>
        <Field label="ข้อความเพิ่มเติมในหน้าชำระเงิน" hint="เช่น โอนแล้วแนบสลิปภายใน 3 วัน มิฉะนั้นถือว่าสละสิทธิ์">
          <textarea className="input" rows={2} value={f.payment_note} onChange={(x) => set('payment_note', x.target.value)} />
        </Field>
      </section>

      <section className="card stack">
        <h2>เอกสารแนบ</h2>
        <p className="muted small">เช่น ระเบียบการ หนังสือเชิญฉบับกลาง (PDF หรือรูป) ผู้สนใจดาวน์โหลดได้จากหน้างาน</p>
        {f.attachments.length > 0 && (
          <ul className="plain stack">
            {f.attachments.map((a, i) => (
              <li key={a.key} className="row-wrap">
                <input
                  className="input grow"
                  value={a.name}
                  onChange={(x) => set('attachments', f.attachments.map((b, j) => (j === i ? { ...b, name: x.target.value } : b)))}
                />
                <a href={fileUrl(a.key)} target="_blank" rel="noreferrer" className="btn btn-sm btn-ghost">
                  เปิด
                </a>
                <button type="button" className="btn btn-sm btn-ghost" onClick={() => set('attachments', f.attachments.filter((_, j) => j !== i))}>
                  ลบ
                </button>
              </li>
            ))}
          </ul>
        )}
        <UploadButton
          accept="application/pdf,image/*"
          compress={false}
          label="+ แนบไฟล์"
          onUploaded={(r) => setF((s) => ({ ...s, attachments: [...s.attachments, { key: r.key, name: r.name.replace(/\.\w+$/, '') }] }))}
        />
      </section>

      <div className="save-bar">
        <ErrorBox>{err}</ErrorBox>
        {msg && <span className="text-success">{msg} ✓</span>}
        <button
          type="button"
          className="btn btn-danger-ghost"
          onClick={async () => {
            if (!confirm(`ลบงาน "${e.name}"? (ลบได้เฉพาะงานที่ยังไม่มีใบสมัคร)`)) return;
            try {
              await admin.deleteEvent(e.id);
              nav('/admin/events');
            } catch (ex) {
              alert((ex as Error).message);
            }
          }}
        >
          ลบงาน
        </button>
        <button className="btn btn-primary" disabled={busy}>
          {busy ? 'กำลังบันทึก…' : 'บันทึก'}
        </button>
      </div>
    </form>
  );
}

interface DivRow {
  id?: number;
  sport: string;
  name: string;
  description: string;
  fee: string;
  capacity: string;
  team_size: string;
  /** รุ่นนักเรียน: บังคับกรอกโรงเรียน/สถาบัน */
  school_required: boolean;
  taken: number;
}

/** รุ่นจัดกลุ่มตามกีฬา + จำนวนรับทั้งงาน */
function DivisionsTab({ e, onSaved }: { e: AdminEvent; onSaved: () => void }) {
  const toRows = (): DivRow[] =>
    e.divisions.map((d) => ({
      id: d.id,
      sport: d.sport,
      name: d.name,
      description: d.description,
      fee: String(d.fee),
      capacity: d.capacity ? String(d.capacity) : '',
      team_size: String(d.team_size),
      school_required: !!d.school_required,
      taken: d.taken,
    }));
  const [rows, setRows] = useState<DivRow[]>(toRows);
  const [cap, setCap] = useState(e.capacity ? String(e.capacity) : '');
  useEffect(() => setRows(toRows()), [e.divisions]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => setCap(e.capacity ? String(e.capacity) : ''), [e.capacity]);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  const sports = [...new Set(rows.map((r) => r.sport))];
  const set = (i: number, patch: Partial<DivRow>) => setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const renameSport = (from: string, to: string) => setRows((rs) => rs.map((r) => (r.sport === from ? { ...r, sport: to } : r)));
  /** สลับกับรุ่นก่อน/หลังในกีฬาเดียวกัน */
  const move = (i: number, dir: -1 | 1) =>
    setRows((rs) => {
      const same = rs.map((r, j) => [r, j] as const).filter(([r]) => r.sport === rs[i].sport).map(([, j]) => j);
      const k = same.indexOf(i) + dir;
      if (k < 0 || k >= same.length) return rs;
      const a = [...rs];
      [a[i], a[same[k]]] = [a[same[k]], a[i]];
      return a;
    });
  const blank = (sport: string): DivRow => ({ sport, name: '', description: '', fee: '0', capacity: '', team_size: '1', school_required: true, taken: 0 });
  const totalCap = rows.reduce((s, r) => s + (Number(r.capacity) || 0) * (Number(r.team_size) || 1), 0);

  async function save() {
    setErr('');
    setMsg('');
    setBusy(true);
    try {
      // เรียงตามกลุ่มกีฬา แล้วตามลำดับในกลุ่ม
      const ordered = sports.flatMap((sp) => rows.filter((r) => r.sport === sp));
      await admin.saveDivisions(
        e.id,
        ordered.map((r) => ({
          id: r.id,
          sport: r.sport.trim(),
          name: r.name,
          description: r.description,
          fee: Number(r.fee) || 0,
          capacity: r.capacity ? Number(r.capacity) : null,
          team_size: Number(r.team_size) || 1,
          school_required: r.school_required ? 1 : 0,
        })),
      );
      await admin.updateEvent(e.id, { capacity: cap ? Number(cap) : null });
      setMsg('บันทึกแล้ว');
      onSaved();
    } catch (ex) {
      setErr((ex as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const toTemplate = (): DivisionsTemplate | null =>
    rows.length
      ? {
          divisions: sports.flatMap((sp) =>
            rows
              .filter((r) => r.sport === sp)
              .map((r) => ({
                sport: r.sport.trim(),
                name: r.name.trim(),
                description: r.description,
                fee: Number(r.fee) || 0,
                capacity: r.capacity ? Number(r.capacity) : null,
                team_size: Number(r.team_size) || 1,
                school_required: r.school_required,
              })),
          ),
        }
      : null;
  function applyTemplate(t: DivisionsTemplate) {
    const have = new Set(rows.map((r) => `${r.sport.trim()}|${r.name.trim()}`));
    const add = (t.divisions ?? []).filter((d) => !have.has(`${d.sport}|${d.name}`));
    if (!add.length) return setMsg('รุ่นในเทมเพลตมีอยู่ในงานนี้ครบแล้ว');
    setRows((rs) => [
      ...rs,
      ...add.map((d) => ({
        sport: d.sport,
        name: d.name,
        description: d.description ?? '',
        fee: String(d.fee ?? 0),
        capacity: d.capacity ? String(d.capacity) : '',
        team_size: String(d.team_size ?? 1),
        school_required: d.school_required !== false,
        taken: 0,
      })),
    ]);
  }

  return (
    <div className="stack-lg">
      <TemplateBar<DivisionsTemplate>
        kind="divisions"
        current={toTemplate}
        onApply={applyTemplate}
        applyHint={'ใช้เทมเพลต = เพิ่มรุ่นที่ยังไม่มีต่อท้าย (รุ่นเดิมไม่หาย) แล้วกด "บันทึก" ด้านล่าง'}
      />
      <section className="card stack">
        <h2>จำนวนรับทั้งงาน</h2>
        <div className="grid-2">
          <Field label="รับผู้เข้าแข่งขันทั้งงานไม่เกิน (คน)" hint="เว้นว่าง = ไม่จำกัด · นับเป็นคน (ทีมคู่นับ 2 คน)">
            <input className="input" type="number" min={0} value={cap} onChange={(x) => setCap(x.target.value)} placeholder="เช่น 1000" />
          </Field>
          <div className="cap-stat">
            <div className="muted small">สมัครแล้ว (รวมที่จองให้คู่)</div>
            <strong>
              {(e.seats_taken ?? 0).toLocaleString('th-TH')}
              {cap && ` / ${Number(cap).toLocaleString('th-TH')}`} คน
            </strong>
            {totalCap > 0 && <div className="muted small">ผลรวมจำนวนรับของทุกรุ่น ≈ {totalCap.toLocaleString('th-TH')} คน</div>}
          </div>
        </div>
      </section>

      <section className="card stack">
        <h2>กีฬาและรุ่น</h2>
        <p className="muted small">
          จัดรุ่นเป็นกลุ่มตามกีฬา ผู้สมัครจะเลือกกีฬาก่อนแล้วเห็นเฉพาะรุ่นของกีฬานั้น · รุ่นแข่งคู่: ค่าสมัครและจำนวนรับคิด<strong>ต่อทีม</strong> · จำนวนรับเว้นว่าง =
          ไม่จำกัด · แก้ราคาภายหลังไม่กระทบใบสมัครที่ส่งแล้ว
        </p>
        {sports.map((sp, gi) => {
          const items = rows.map((r, i) => [r, i] as const).filter(([r]) => r.sport === sp);
          const locked = items.some(([r]) => r.taken > 0);
          return (
            // key ตามลำดับกลุ่ม (ไม่ใช้ชื่อกีฬา เพราะพิมพ์แก้ชื่อแล้วช่องจะหลุดโฟกัส)
            <div key={gi} className="sport-group">
              <div className="sport-group-head">
                <Field label="ชื่อกีฬา" hint={sp ? undefined : 'ว่าง = แสดงเป็น "รุ่นอื่น ๆ"'}>
                  <input className="input" value={sp} onChange={(x) => renameSport(sp, x.target.value)} placeholder="เช่น เอแม็ท" />
                </Field>
                <span className="muted small">{items.length} รุ่น</span>
                <button
                  type="button"
                  className="btn btn-sm btn-ghost"
                  disabled={locked}
                  title={locked ? 'มีรุ่นที่มีผู้สมัครแล้ว ลบไม่ได้' : ''}
                  onClick={() => setRows((rs) => rs.filter((r) => r.sport !== sp))}
                >
                  ลบกีฬานี้
                </button>
              </div>
              <div className="div-editor">
                {items.map(([r, i], k) => (
                  <div key={r.id ?? `new${i}`} className="div-row">
                    <div className="div-order">
                      <button type="button" className="icon-btn" disabled={k === 0} onClick={() => move(i, -1)} aria-label="เลื่อนขึ้น">
                        ↑
                      </button>
                      <button type="button" className="icon-btn" disabled={k === items.length - 1} onClick={() => move(i, 1)} aria-label="เลื่อนลง">
                        ↓
                      </button>
                    </div>
                    <Field label="ชื่อรุ่น">
                      <input className="input" value={r.name} onChange={(x) => set(i, { name: x.target.value })} placeholder="เช่น เอแม็ท ประถม" />
                    </Field>
                    <Field label="รูปแบบ">
                      <select
                        className="input"
                        value={r.team_size}
                        disabled={r.taken > 0}
                        title={r.taken > 0 ? 'มีผู้สมัครแล้ว เปลี่ยนไม่ได้' : ''}
                        onChange={(x) => set(i, { team_size: x.target.value })}
                      >
                        <option value="1">เดี่ยว</option>
                        <option value="2">คู่ (2 คน)</option>
                        <option value="3">ทีม 3 คน</option>
                        <option value="4">ทีม 4 คน</option>
                      </select>
                    </Field>
                    <Field label={r.team_size === '1' ? 'ค่าสมัคร/คน' : 'ค่าสมัคร/ทีม'}>
                      <input className="input" type="number" min={0} value={r.fee} onChange={(x) => set(i, { fee: x.target.value })} />
                    </Field>
                    <Field label={r.team_size === '1' ? 'รับสูงสุด (คน)' : 'รับสูงสุด (ทีม)'}>
                      <input className="input" type="number" min={0} value={r.capacity} onChange={(x) => set(i, { capacity: x.target.value })} placeholder="ไม่จำกัด" />
                    </Field>
                    <Field label="คำอธิบาย (ถ้ามี)" className="div-desc">
                      <input className="input" value={r.description} onChange={(x) => set(i, { description: x.target.value })} placeholder="เช่น ป.1–ป.6" />
                    </Field>
                    <div className="div-actions">
                      <span className="muted small">
                        สมัคร {r.taken}
                        {r.team_size !== '1' ? ' ทีม' : ''}
                      </span>
                      <button
                        type="button"
                        className="btn btn-sm btn-ghost"
                        disabled={r.taken > 0}
                        title={r.taken ? 'มีผู้สมัครแล้ว ลบไม่ได้' : ''}
                        onClick={() => setRows((rs) => rs.filter((_, j) => j !== i))}
                      >
                        ลบ
                      </button>
                    </div>
                    <label className="check div-school">
                      <input type="checkbox" checked={r.school_required} onChange={(x) => set(i, { school_required: x.target.checked })} />
                      <span>
                        รุ่นนักเรียน <span className="muted small">(บังคับกรอกโรงเรียน/สถาบัน · ไม่ติ๊ก = ประชาชนทั่วไป)</span>
                      </span>
                    </label>
                  </div>
                ))}
              </div>
              <button type="button" className="btn btn-sm btn-ghost self-start" onClick={() => setRows((rs) => [...rs, blank(sp)])}>
                + เพิ่มรุ่นใน{sp || 'กลุ่มนี้'}
              </button>
            </div>
          );
        })}
        <button
          type="button"
          className="btn btn-ghost self-start"
          onClick={() => {
            let name = 'กีฬาใหม่';
            for (let n = 2; sports.includes(name); n++) name = `กีฬาใหม่ ${n}`;
            setRows((rs) => [...rs, blank(name)]);
          }}
        >
          + เพิ่มกีฬา
        </button>
      </section>

      <div className="save-bar">
        <ErrorBox>{err}</ErrorBox>
        {msg && <span className="text-success">{msg} ✓</span>}
        <span className="muted small">
          {sports.length} กีฬา · {rows.length} รุ่น
        </span>
        <button className="btn btn-primary" disabled={busy} onClick={save}>
          บันทึก
        </button>
      </div>
    </div>
  );
}

function ResultsTab({ e, onSaved }: { e: AdminEvent; onSaved: () => void }) {
  const [results, setResults] = useState(e.results);
  const [gallery, setGallery] = useState<string[]>(e.gallery);
  const { save, msg, err, busy } = useSaver(e.id, onSaved);
  return (
    <div className="stack-lg">
      {e.status !== 'finished' && <Notice tone="info">เมื่องานจบ เปลี่ยนสถานะเป็น "จบแล้ว" ในแท็บข้อมูลงาน หน้างานจะแสดงผู้ชนะเลิศ ค้นหาเกียรติบัตร และภาพบรรยากาศ</Notice>}
      <Places e={e} />
      <section className="card stack">
        <h2>ผลการแข่งขันฉบับเต็ม (ไม่บังคับ)</h2>
        <Field label="ข้อความผลการแข่งขัน" hint='แสดงแบบพับไว้ใต้ผู้ชนะเลิศ · เช่น "# ครอสเวิร์ด ประถม" ขึ้นบรรทัดใหม่ "- อันดับ 2 ด.ช. ..." · ใส่ลิงก์ผลจากระบบ Pairing ได้'>
          <textarea className="input" rows={12} value={results} onChange={(x) => setResults(x.target.value)} />
        </Field>
      </section>
      <section className="card stack">
        <h2>ภาพบรรยากาศ</h2>
        {gallery.length > 0 && (
          <div className="gallery admin-gallery">
            {gallery.map((k) => (
              <div key={k} className="gallery-item">
                <img src={fileUrl(k)} alt="" />
                <button type="button" className="icon-btn" onClick={() => setGallery((g) => g.filter((x) => x !== k))} aria-label="ลบรูป">
                  ✕
                </button>
              </div>
            ))}
          </div>
        )}
        <UploadButton multiple label="+ เพิ่มรูป (เลือกได้หลายรูป)" onUploaded={(r) => setGallery((g) => [...g, r.key])} />
      </section>
      <div className="save-bar">
        <ErrorBox>{err}</ErrorBox>
        {msg && <span className="text-success">{msg} ✓</span>}
        <button className="btn btn-primary" disabled={busy} onClick={() => save({ results, gallery })}>
          บันทึก
        </button>
      </div>
    </div>
  );
}
