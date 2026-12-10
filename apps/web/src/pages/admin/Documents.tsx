import { useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import { admin, type AdminEvent, type AdminParticipant, type Coach } from '../../api';
import { DocButton } from '../../components/shared';
import { ErrorBox, Field, Notice, Spinner, useLoad } from '../../components/ui';
import { DOC_FONTS, DOC_VARS, isTemplateReady, newLine, renderPreview, type DocData, type DocLine, type DocTemplate } from '../../lib/doc';
import { awardOf, docData, SAMPLE_COACH, SAMPLE_DATA } from '../../lib/docdata';
import { divisionLabel, fullName, thaiCollator, thaiDateRange } from '../../lib/format';
import { imageSize } from '../../lib/image';
import { UploadButton } from './common';
import { TemplateBar } from './Templates';

/** เกียรติบัตรในเทมเพลต: แบบเกียรติบัตร 2 แบบ + ข้อความรางวัล (ไม่รวมการเผยแพร่) */
interface CertTemplateData {
  cert_template: DocTemplate | null;
  coach_cert_template: DocTemplate | null;
  cert_default_award: string;
  cert_rank_limit: number | null;
  coach_cert_award: string;
}

/** แท็บเกียรติบัตร: ผู้เข้าแข่งขัน (ตามอันดับ) + ครูผู้ฝึกสอน (ผู้จัดนำเข้ารายชื่อเอง) */
export function Documents({ e, onSaved }: { e: AdminEvent; onSaved: () => void }) {
  const regs = useLoad(() => admin.registrations(e.id), [e.id]);
  const coaches = useLoad(() => admin.coaches(e.id), [e.id]);
  const [cert, setCert] = useState<DocTemplate | null>(e.cert_template);
  const [coachCert, setCoachCert] = useState<DocTemplate | null>(e.coach_cert_template);
  const [certPublished, setCertPublished] = useState(e.cert_published);
  const [defaultAward, setDefaultAward] = useState(e.cert_default_award);
  const [limitOn, setLimitOn] = useState(e.cert_rank_limit !== null);
  const [limit, setLimit] = useState(String(e.cert_rank_limit ?? 5));
  const [coachAward, setCoachAward] = useState(e.coach_cert_award);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const paid = useMemo(
    () => (regs.data ?? []).filter((r) => r.status === 'paid').flatMap((r) => r.participants),
    [regs.data],
  );
  const rankLimit = limitOn ? Math.max(1, Number(limit) || 1) : null;
  const ev = { ...e, cert_default_award: defaultAward, cert_rank_limit: rankLimit, coach_cert_award: coachAward };
  const base = { event: e.name, date: thaiDateRange(e.event_date, e.event_end_date) || SAMPLE_DATA.date, venue: e.venue || SAMPLE_DATA.venue };
  const firstRanked = paid.find((p) => p.place) ?? paid[0];
  const sample: DocData = firstRanked ? docData(firstRanked, ev) : { ...SAMPLE_DATA, ...base };
  const firstCoach = coaches.data?.[0];
  const coachSample: DocData = firstCoach ? docData(firstCoach, ev, { coach: true }) : { ...SAMPLE_COACH, ...base, award: coachAward };

  async function save() {
    setErr('');
    setMsg('');
    try {
      await admin.updateEvent(e.id, {
        cert_template: cert,
        coach_cert_template: coachCert,
        cert_published: certPublished,
        cert_default_award: defaultAward,
        cert_rank_limit: rankLimit,
        coach_cert_award: coachAward,
      });
      setMsg('บันทึกแล้ว');
      onSaved();
      setTimeout(() => setMsg(''), 2500);
    } catch (ex) {
      setErr((ex as Error).message);
    }
  }

  function applyTemplate(t: CertTemplateData) {
    if ((cert || coachCert) && !confirm('แทนที่แบบเกียรติบัตรและข้อความรางวัลที่ตั้งไว้ด้วยเทมเพลตนี้?')) return;
    setCert(t.cert_template ?? null);
    setCoachCert(t.coach_cert_template ?? null);
    setDefaultAward(t.cert_default_award ?? '');
    setLimitOn(t.cert_rank_limit != null);
    setLimit(String(t.cert_rank_limit ?? 5));
    setCoachAward(t.coach_cert_award ?? '');
  }

  return (
    <div className="stack-lg">
      <TemplateBar<CertTemplateData>
        kind="certificates"
        current={() =>
          cert || coachCert
            ? { cert_template: cert, coach_cert_template: coachCert, cert_default_award: defaultAward, cert_rank_limit: rankLimit, coach_cert_award: coachAward }
            : null
        }
        onApply={applyTemplate}
        applyHint="เทมเพลตเก็บแบบเกียรติบัตร (รูปพื้นหลัง ตำแหน่งข้อความ) และข้อความรางวัล · ไม่รวมรายชื่อครูและการเผยแพร่"
      />
      <section className="card stack">
        <h2>เกียรติบัตรผู้เข้าแข่งขัน</h2>
        <fieldset className="stack radio-stack">
          <legend className="field-label">ข้อความรางวัล (ตัวแปร {'{award}'})</legend>
          <label className="check">
            <input type="radio" name="rank-mode" checked={!limitOn} onChange={() => setLimitOn(false)} />
            <span>
              <strong>ทุกคนได้อันดับของตัวเอง</strong> <span className="muted small">เช่น "อันดับที่ 1", "อันดับที่ 37"</span>
            </span>
          </label>
          <label className="check">
            <input type="radio" name="rank-mode" checked={limitOn} onChange={() => setLimitOn(true)} />
            <span className="row-wrap">
              <strong>ให้อันดับเฉพาะที่ 1 ถึง</strong>
              <input className="input input-sm input-num" inputMode="numeric" value={limit} disabled={!limitOn} onChange={(x) => setLimit(x.target.value.replace(/\D/g, ''))} />
              <span className="muted small">ที่เหลือได้ข้อความด้านล่าง</span>
            </span>
          </label>
        </fieldset>
        <Field label="ข้อความสำหรับผู้ที่ไม่ได้อันดับ / ยังไม่มีอันดับ">
          <input className="input" value={defaultAward} onChange={(x) => setDefaultAward(x.target.value)} />
        </Field>
        <p className="muted small">นำเข้าอันดับที่แท็บ "ผลและอันดับ" · กรอกรางวัลรายคนในตารางด้านล่างได้ (ใช้แทนอันดับ)</p>
        <TemplateEditor value={cert} onChange={setCert} sample={sample} kind="เกียรติบัตร" />
      </section>

      <section className="card stack">
        <h2>เกียรติบัตรครูผู้ฝึกสอน</h2>
        <Field label="ข้อความรางวัลของครู (ตัวแปร {award})">
          <input className="input" value={coachAward} onChange={(x) => setCoachAward(x.target.value)} />
        </Field>
        <TemplateEditor value={coachCert} onChange={setCoachCert} sample={coachSample} kind="เกียรติบัตรครู" />
        {coaches.loading ? <Spinner /> : <CoachList e={ev} template={coachCert} initial={coaches.data ?? []} onSaved={coaches.reload} />}
      </section>

      <section className="card stack">
        <label className="check">
          <input type="checkbox" checked={certPublished} onChange={(x) => setCertPublished(x.target.checked)} disabled={!isTemplateReady(cert) && !isTemplateReady(coachCert)} />
          <span>
            <strong>เผยแพร่เกียรติบัตร</strong> — ค้นชื่อและดาวน์โหลดได้ที่หน้างาน หน้า "เกียรติบัตร" และหน้าใบสมัคร
          </span>
        </label>
      </section>

      <div className="save-bar">
        <ErrorBox>{err}</ErrorBox>
        {msg && <span className="text-success">{msg} ✓</span>}
        <button className="btn btn-primary" onClick={save}>
          บันทึกการตั้งค่าเกียรติบัตร
        </button>
      </div>

      <section className="card stack">
        <h2>พิมพ์เกียรติบัตรทั้งรุ่น และแก้รางวัลรายคน</h2>
        {regs.loading ? <Spinner /> : <AwardsEditor e={ev} rows={paid} cert={cert} onSaved={regs.reload} />}
      </section>
    </div>
  );
}

/** รายชื่อครูผู้ฝึกสอน: วางจาก Excel (ชื่อ | โรงเรียน | รางวัล) แล้วแก้ในตาราง */
function CoachList({ e, template, initial, onSaved }: { e: AdminEvent; template: DocTemplate | null; initial: Coach[]; onSaved: () => void }) {
  const [list, setList] = useState<Coach[]>(initial);
  const [paste, setPaste] = useState('');
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  useEffect(() => setList(initial), [initial]);
  const dirty = JSON.stringify(list.map(({ name, school, award }) => [name, school, award])) !== JSON.stringify(initial.map(({ name, school, award }) => [name, school, award]));

  function add() {
    const rows = paste
      .split(/\r?\n/)
      .map((l) => (l.includes('\t') ? l.split('\t') : l.split(/\s{2,}|,/)).map((c) => c.trim()))
      .filter((c) => c[0] && !/^ชื่อ/.test(c[0]))
      .map((c) => ({ name: c[0], school: c[1] ?? '', award: c[2] ?? '' }));
    setList((l) => [...l, ...rows]);
    setPaste('');
  }
  async function save() {
    setErr('');
    try {
      const r = await admin.saveCoaches(e.id, list);
      setMsg(`บันทึกรายชื่อครู ${r.count} คนแล้ว`);
      onSaved();
    } catch (ex) {
      setErr((ex as Error).message);
    }
  }
  const items = list.filter((c) => c.name.trim()).map((c) => docData(c, e, { coach: true }));

  return (
    <div className="stack">
      <h3>รายชื่อครู ({list.length} คน)</h3>
      <Field label="วางจาก Excel" hint="คอลัมน์: ชื่อ-นามสกุล | โรงเรียน | รางวัล (ถ้ามี เว้นว่าง = ใช้ข้อความด้านบน) · 1 บรรทัดต่อ 1 คน">
        <textarea className="input mono" rows={4} value={paste} onChange={(x) => setPaste(x.target.value)} placeholder={'นางสาวสมศรี ใจงาม\tโรงเรียนตัวอย่าง\nนายสมชาย รักสอน\tโรงเรียนตัวอย่าง 2'} />
      </Field>
      <div className="row-wrap">
        <button className="btn" disabled={!paste.trim()} onClick={add}>
          + เพิ่มจากที่วาง
        </button>
        <button className="btn btn-ghost" onClick={() => setList((l) => [...l, { name: '', school: '', award: '' }])}>
          + เพิ่มทีละคน
        </button>
      </div>
      {list.length > 0 && (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>ชื่อ-นามสกุล</th>
                <th>โรงเรียน</th>
                <th>รางวัล</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {list.map((c, i) => {
                const set = (k: keyof Coach, v: string) => setList((l) => l.map((x, j) => (j === i ? { ...x, [k]: v } : x)));
                return (
                  <tr key={i}>
                    <td>
                      <input className="input input-sm" value={c.name} onChange={(x) => set('name', x.target.value)} aria-label="ชื่อ" />
                    </td>
                    <td>
                      <input className="input input-sm" value={c.school} onChange={(x) => set('school', x.target.value)} aria-label="โรงเรียน" />
                    </td>
                    <td>
                      <input className="input input-sm" value={c.award} placeholder={e.coach_cert_award} onChange={(x) => set('award', x.target.value)} aria-label="รางวัล" />
                    </td>
                    <td>
                      <button className="icon-btn" aria-label="ลบ" onClick={() => setList((l) => l.filter((_, j) => j !== i))}>
                        ✕
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <ErrorBox>{err}</ErrorBox>
      <div className="row-wrap">
        <button className="btn btn-primary" disabled={!dirty} onClick={save}>
          บันทึกรายชื่อครู
        </button>
        {msg && !dirty && <span className="text-success">{msg} ✓</span>}
        <DocButton template={template} items={items} filename={`เกียรติบัตรครู ${e.name}`} label={`เกียรติบัตรครูทั้งหมด (${items.length} ใบ)`} className="btn" />
      </div>
    </div>
  );
}

type PaidRow = AdminParticipant;

function AwardsEditor({ e, rows, cert, onSaved }: { e: AdminEvent; rows: PaidRow[]; cert: DocTemplate | null; onSaved: () => void }) {
  const [div, setDiv] = useState<number>(e.divisions[0]?.id ?? 0);
  const [awards, setAwards] = useState<Record<number, string>>({});
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  useEffect(() => setAwards(Object.fromEntries(rows.map((r) => [r.id, r.award]))), [rows]);

  const list = rows
    .filter((r) => r.division_id === div)
    .sort((a, b) => (a.place ?? 1e9) - (b.place ?? 1e9) || thaiCollator.compare(a.first_name, b.first_name));
  const items = list.map((r) => docData({ ...r, award: awards[r.id] ?? r.award }, e));
  const d = e.divisions.find((x) => x.id === div);
  const divName = d ? divisionLabel(d) : '';
  const dirty = rows.some((r) => (awards[r.id] ?? '') !== r.award);

  if (!rows.length) return <Notice tone="info">ยังไม่มีผู้เข้าแข่งขันที่ชำระเงินแล้ว</Notice>;
  return (
    <div className="stack">
      <div className="tabs-scroll">
        {e.divisions.map((x) => (
          <button key={x.id} className={`tab ${div === x.id ? 'active' : ''}`} onClick={() => setDiv(x.id)}>
            {divisionLabel(x)} <span className="count">{rows.filter((r) => r.division_id === x.id).length}</span>
          </button>
        ))}
      </div>
      <div className="row-wrap">
        <DocButton template={cert} items={items} filename={`เกียรติบัตร ${divName}`} label={`เกียรติบัตรทั้งรุ่น (${items.length} ใบ)`} className="btn" />
        {dirty && <span className="muted small">มีรางวัลที่ยังไม่บันทึก (PDF ใช้ค่าที่กรอกอยู่)</span>}
      </div>
      <div className="table-wrap">
        <table className="table">
          <thead>
            <tr>
              <th className="num">อันดับ</th>
              <th>ชื่อ</th>
              <th>โรงเรียน</th>
              <th>ข้อความบนเกียรติบัตร</th>
            </tr>
          </thead>
          <tbody>
            {list.map((r) => (
              <tr key={r.id}>
                <td className="num">{r.place ?? '–'}</td>
                <td>{fullName(r)}</td>
                <td className="muted">{r.school}</td>
                <td>
                  <input
                    className="input input-sm"
                    value={awards[r.id] ?? ''}
                    placeholder={awardOf({ place: r.place }, e)}
                    onChange={(x) => setAwards((a) => ({ ...a, [r.id]: x.target.value }))}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="save-bar">
        <ErrorBox>{err}</ErrorBox>
        {msg && <span className="text-success">{msg} ✓</span>}
        <button
          className="btn btn-primary"
          disabled={!dirty}
          onClick={async () => {
            setErr('');
            try {
              await admin.saveAwards(
                e.id,
                rows.filter((r) => (awards[r.id] ?? '') !== r.award).map((r) => ({ id: r.id, award: awards[r.id] ?? '' })),
              );
              setMsg('บันทึกรางวัลแล้ว');
              onSaved();
            } catch (ex) {
              setErr((ex as Error).message);
            }
          }}
        >
          บันทึกรางวัลรายคน
        </button>
      </div>
    </div>
  );
}

/** ตัวแก้แม่แบบ: อัปโหลดรูป เพิ่มบรรทัดข้อความ ลากวางบนพรีวิว */
function TemplateEditor({ value, onChange, sample, kind }: { value: DocTemplate | null; onChange: (t: DocTemplate | null) => void; sample: DocData; kind: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [sel, setSel] = useState<string | null>(value?.lines[0]?.id ?? null);
  const [err, setErr] = useState('');
  const drag = useRef<{ id: string; dx: number; dy: number } | null>(null);

  useEffect(() => {
    if (!value || !canvas.current) return;
    renderPreview(canvas.current, value, sample, sel ?? undefined).catch((e) => setErr(e.message));
  }, [value, sample, sel]);

  const line = value?.lines.find((l) => l.id === sel) ?? null;
  const setLine = (patch: Partial<DocLine>) => value && sel && onChange({ ...value, lines: value.lines.map((l) => (l.id === sel ? { ...l, ...patch } : l)) });

  function pos(ev: RPointerEvent<HTMLCanvasElement>) {
    const r = ev.currentTarget.getBoundingClientRect();
    return { x: (ev.clientX - r.left) / r.width, y: (ev.clientY - r.top) / r.height };
  }
  function onDown(ev: RPointerEvent<HTMLCanvasElement>) {
    if (!value) return;
    const p = pos(ev);
    // เลือกบรรทัดที่ใกล้จุดที่แตะที่สุด (แนวตั้ง) ถ้าห่างเกินไปให้ย้ายบรรทัดที่เลือกอยู่มาที่จุดนี้
    let best: DocLine | null = null;
    let bestD = Infinity;
    for (const l of value.lines) {
      const d = Math.abs(l.y - p.y) * 3 + Math.abs(l.x - p.x) * (l.align === 'center' ? 0.3 : 1);
      if (d < bestD) {
        bestD = d;
        best = l;
      }
    }
    const tol = 0.08;
    if (best && bestD < tol) {
      setSel(best.id);
      drag.current = { id: best.id, dx: p.x - best.x, dy: p.y - best.y };
    } else if (line) {
      setLine({ x: p.x, y: p.y });
      drag.current = { id: line.id, dx: 0, dy: 0 };
    }
    ev.currentTarget.setPointerCapture(ev.pointerId);
  }
  function onMove(ev: RPointerEvent<HTMLCanvasElement>) {
    if (!drag.current || !value) return;
    const p = pos(ev);
    const d = drag.current;
    onChange({
      ...value,
      lines: value.lines.map((l) =>
        l.id === d.id ? { ...l, x: Math.min(1, Math.max(0, +(p.x - d.dx).toFixed(4))), y: Math.min(1, Math.max(0, +(p.y - d.dy).toFixed(4))) } : l,
      ),
    });
  }

  if (!value)
    return (
      <div className="template-empty">
        <p className="muted">
          อัปโหลดแม่แบบ{kind}เป็นรูป PNG/JPG (ออกแบบใน Canva/Word แล้ว export เป็นรูป เว้นที่ว่างไว้สำหรับชื่อ) แนะนำขนาด A4 กว้างอย่างน้อย 2000px
        </p>
        <UploadButton
          accept="image/png,image/jpeg"
          compress={false}
          label={`อัปโหลดแม่แบบ${kind}`}
          className="btn btn-primary"
          onUploaded={async (r) => {
            const { width, height } = await imageSize(r.file);
            const lines = kind === 'เกียรติบัตร'
              ? [newLine({ text: '{name}', y: 0.45, size: 56, font: 'Charm' }), newLine({ text: '{award} รุ่น {division}', y: 0.56, size: 30, bold: false }), newLine({ text: '{school}', y: 0.63, size: 26, bold: false })]
              : [newLine({ text: '{name}', y: 0.4, size: 32, align: 'left', x: 0.2 }), newLine({ text: 'นักเรียน{school}', y: 0.45, size: 26, align: 'left', x: 0.2, bold: false })];
            onChange({ image_key: r.key, width, height, lines });
            setSel(lines[0].id);
          }}
        />
      </div>
    );

  return (
    <div className="template-editor">
      <div className="template-canvas">
        <canvas ref={canvas} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={() => (drag.current = null)} onPointerCancel={() => (drag.current = null)} />
        <p className="muted small">ลากข้อความบนภาพเพื่อย้ายตำแหน่ง · พรีวิวใช้ข้อมูลของ {sample.name}</p>
        <ErrorBox>{err}</ErrorBox>
      </div>
      <div className="template-side stack">
        <div className="line-list">
          {value.lines.map((l) => (
            <button key={l.id} type="button" className={`line-item ${sel === l.id ? 'active' : ''}`} onClick={() => setSel(l.id)}>
              {l.text || '(ว่าง)'}
            </button>
          ))}
          <button
            type="button"
            className="btn btn-sm btn-ghost"
            onClick={() => {
              const l = newLine({ text: 'ข้อความ', y: 0.7, size: 28, bold: false });
              onChange({ ...value, lines: [...value.lines, l] });
              setSel(l.id);
            }}
          >
            + เพิ่มบรรทัด
          </button>
        </div>
        {line && (
          <div className="stack line-props">
            <Field label="ข้อความ">
              <input className="input" value={line.text} onChange={(x) => setLine({ text: x.target.value })} />
            </Field>
            <div className="var-chips">
              {DOC_VARS.map((v) => (
                <button key={v.key} type="button" className="chip chip-var" onClick={() => setLine({ text: `${line.text}{${v.key}}` })} title={v.label}>
                  {v.label}
                </button>
              ))}
            </div>
            <div className="grid-2">
              <Field label="ฟอนต์">
                <select className="input" value={line.font} onChange={(x) => setLine({ font: x.target.value })}>
                  {DOC_FONTS.map((f) => (
                    <option key={f} value={f} style={{ fontFamily: f }}>
                      {f}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label={`ขนาด ${line.size}`}>
                <input type="range" min={10} max={120} value={line.size} onChange={(x) => setLine({ size: Number(x.target.value) })} />
              </Field>
              <Field label="สี">
                <input className="input input-color" type="color" value={line.color} onChange={(x) => setLine({ color: x.target.value })} />
              </Field>
              <Field label="จัดแนว">
                <select className="input" value={line.align} onChange={(x) => setLine({ align: x.target.value as DocLine['align'] })}>
                  <option value="left">ชิดซ้าย</option>
                  <option value="center">กึ่งกลาง</option>
                  <option value="right">ชิดขวา</option>
                </select>
              </Field>
            </div>
            <div className="row-wrap">
              <label className="check">
                <input type="checkbox" checked={line.bold} onChange={(x) => setLine({ bold: x.target.checked })} />
                <span>ตัวหนา</span>
              </label>
              <button type="button" className="btn btn-sm btn-ghost" onClick={() => setLine({ x: 0.5, align: 'center' })}>
                กึ่งกลางหน้า
              </button>
              <button
                type="button"
                className="btn btn-sm btn-danger-ghost"
                onClick={() => {
                  const rest = value.lines.filter((l) => l.id !== line.id);
                  onChange({ ...value, lines: rest });
                  setSel(rest[0]?.id ?? null);
                }}
              >
                ลบบรรทัด
              </button>
            </div>
          </div>
        )}
        <div className="row-wrap">
          <DocButton template={value} items={[sample]} filename={`ตัวอย่าง${kind}`} label="ทดลองดาวน์โหลด PDF" />
          <UploadButton
            accept="image/png,image/jpeg"
            compress={false}
            label="เปลี่ยนรูปแม่แบบ"
            className="btn btn-sm btn-ghost"
            onUploaded={async (r) => {
              const { width, height } = await imageSize(r.file);
              onChange({ ...value, image_key: r.key, width, height });
            }}
          />
          <button type="button" className="btn btn-sm btn-danger-ghost" onClick={() => confirm(`ลบแม่แบบ${kind}?`) && onChange(null)}>
            ลบแม่แบบ
          </button>
        </div>
      </div>
    </div>
  );
}
