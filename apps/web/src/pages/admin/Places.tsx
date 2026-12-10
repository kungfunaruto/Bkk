import { useMemo, useState } from 'react';
import { admin, type AdminEvent, type AdminParticipant } from '../../api';
import { ErrorBox, Notice, Spinner, useLoad } from '../../components/ui';
import { divisionLabel, fullName, thaiCollator } from '../../lib/format';

/** รายการแข่ง 1 รายการ (คนเดี่ยว หรือ ทีม/คู่ รวมเป็นรายการเดียว) */
interface Entry {
  key: string;
  division_id: number;
  members: AdminParticipant[];
  label: string;
  place: number | null;
}

// ชื่อสำหรับเทียบ: ตัดคำนำหน้า จุด ช่องว่าง ตัวพิมพ์
const PREFIX = /^(ด\.?\s?ช\.?|ด\.?\s?ญ\.?|เด็กชาย|เด็กหญิง|นางสาว|น\.?\s?ส\.?|นาง|นาย|master|miss|mrs\.?|mr\.?|ms\.?)\s*/i;
export const normName = (s: string) => s.trim().replace(PREFIX, '').replace(/[\s.]+/g, '').toLowerCase();

function entriesOf(regs: { status: string; participants: AdminParticipant[] }[]): Entry[] {
  const map = new Map<string, Entry>();
  for (const r of regs) {
    if (r.status !== 'paid') continue;
    for (const p of r.participants) {
      const key = p.team_id ? `t${p.team_id}` : `p${p.id}`;
      const en = map.get(key) ?? { key, division_id: p.division_id, members: [], label: '', place: p.place };
      en.members.push(p);
      map.set(key, en);
    }
  }
  for (const en of map.values()) {
    en.members.sort((a, b) => a.id - b.id);
    en.label = en.members.map((m) => fullName(m)).join(' / ');
  }
  return [...map.values()];
}

interface Row {
  line: number;
  place: number;
  text: string;
  division_id: number | null;
  /** key ของรายการที่ตรงกัน ('' = ไม่พบ) */
  match: string;
  fuzzy: boolean;
}

/** แยกตารางที่วางจาก Excel: แต่ละบรรทัดต้องมีเลขอันดับ 1 ช่อง (บรรทัดหัวตารางข้ามไปเอง) */
function parse(text: string, ev: AdminEvent, entries: Entry[], divisionId: number | 'all'): { rows: Row[]; skipped: number } {
  const rows: Row[] = [];
  let skipped = 0;
  const divNames = ev.divisions.map((d) => ({ id: d.id, keys: [normName(d.name), normName(divisionLabel(d))] }));
  text.split(/\r?\n/).forEach((raw, i) => {
    if (!raw.trim()) return;
    const cells = (raw.includes('\t') ? raw.split('\t') : raw.split(/\s{2,}|[,;]/)).map((c) => c.trim()).filter(Boolean);
    const rankIdx = cells.findIndex((c) => /^(อันดับ(ที่)?\s*)?\d{1,5}\.?$/.test(c));
    if (rankIdx < 0) return void skipped++;
    const place = Number(cells[rankIdx].replace(/\D/g, ''));
    const rest = cells.filter((_, j) => j !== rankIdx && !/^[\d.\-+:/ ]+$/.test(cells[j]));
    // คอลัมน์รุ่น (ถ้ามี)
    let div: number | null = divisionId === 'all' ? null : divisionId;
    const names: string[] = [];
    for (const c of rest) {
      const n = normName(c);
      const d = divisionId === 'all' ? divNames.find((x) => x.keys.includes(n)) : undefined;
      if (d) div = d.id;
      else names.push(c);
    }
    const scope = entries.filter((en) => div === null || en.division_id === div);
    let match = '';
    let fuzzy = false;
    for (const c of names) {
      // ทีม/คู่: "ชื่อ A / ชื่อ B" ตรงคนใดคนหนึ่งก็พอ
      for (const part of c.split(/\s*(?:\/|&|\+|,| และ )\s*/)) {
        const n = normName(part);
        if (n.length < 2) continue;
        const exact = scope.filter((en) => en.members.some((m) => normName(m.first_name + m.last_name) === n));
        if (exact.length === 1) match = exact[0].key;
        else if (!exact.length && n.length >= 4) {
          const near = scope.filter((en) => en.members.some((m) => normName(m.first_name + m.last_name).includes(n) || n.includes(normName(m.first_name + m.last_name))));
          if (near.length === 1) (match = near[0].key), (fuzzy = true);
        }
        if (match) break;
      }
      if (match) break;
    }
    rows.push({ line: i + 1, place, text: names.join(' · ') || cells.join(' '), division_id: div, match, fuzzy });
  });
  return { rows, skipped };
}

export function Places({ e }: { e: AdminEvent }) {
  const regs = useLoad(() => admin.registrations(e.id), [e.id]);
  const entries = useMemo(() => entriesOf(regs.data ?? []), [regs.data]);
  const [div, setDiv] = useState<number | 'all'>(e.divisions.length === 1 ? e.divisions[0].id : 'all');
  const [text, setText] = useState('');
  const [rows, setRows] = useState<Row[] | null>(null);
  const [skipped, setSkipped] = useState(0);
  const [clear, setClear] = useState(true);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  if (regs.loading) return <Spinner />;
  if (regs.error) return <ErrorBox onRetry={regs.reload}>{regs.error}</ErrorBox>;

  const byKey = new Map(entries.map((en) => [en.key, en]));
  const divLabel = (id: number) => {
    const d = e.divisions.find((x) => x.id === id);
    return d ? divisionLabel(d) : '';
  };
  const dupKeys = new Set((rows ?? []).map((r) => r.match).filter((k, i, a) => k && a.indexOf(k) !== i));
  const matched = (rows ?? []).filter((r) => r.match && !dupKeys.has(r.match));
  const missing = (rows ?? []).filter((r) => !r.match).length;

  function check() {
    setMsg('');
    const p = parse(text, e, entries, div);
    setRows(p.rows);
    setSkipped(p.skipped);
  }

  async function save() {
    if (!rows) return;
    setErr('');
    setBusy(true);
    try {
      const places = matched.flatMap((r) => byKey.get(r.match)!.members.map((m) => ({ id: m.id, place: r.place })));
      const divs = clear ? [...new Set(matched.map((r) => byKey.get(r.match)!.division_id))] : [];
      await admin.savePlaces(e.id, places, divs);
      setMsg(`บันทึกอันดับแล้ว ${matched.length} รายการ`);
      setRows(null);
      setText('');
      regs.reload();
    } catch (ex) {
      setErr((ex as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function clearDivision(id: number) {
    if (!confirm(`ล้างอันดับทั้งหมดของรุ่น ${divLabel(id)}?`)) return;
    await admin.savePlaces(e.id, [], [id]);
    regs.reload();
  }

  const ranked = e.divisions
    .map((d) => ({ d, list: entries.filter((en) => en.division_id === d.id && en.place).sort((a, b) => a.place! - b.place!) }))
    .filter((x) => x.list.length);

  return (
    <div className="stack-lg">
      <section className="card stack">
        <h2>นำเข้าอันดับจาก Excel</h2>
        <p className="muted small">
          คัดลอกตารางผลจาก Excel หรือโปรแกรม Pairing แล้ววางด้านล่าง ต้องมีคอลัมน์ <strong>อันดับ</strong> และ <strong>ชื่อ-นามสกุล</strong> (คำนำหน้า ด.ช./ด.ญ.
          และช่องว่างไม่มีผล) · ให้คอลัมน์อันดับมาก่อนคอลัมน์คะแนน (ระบบถือว่าตัวเลขช่องแรกคืออันดับ) · คู่/ทีม ใส่ชื่อคนใดคนหนึ่งก็พอ · แถวหัวตารางข้ามไปเอง · ใช้เฉพาะผู้ที่ชำระเงินแล้ว
        </p>
        <label className="field">
          <span className="field-label">รุ่น</span>
          <select className="input" value={div} onChange={(x) => setDiv(x.target.value === 'all' ? 'all' : Number(x.target.value))}>
            <option value="all">หลายรุ่นในตารางเดียว (มีคอลัมน์ชื่อรุ่น)</option>
            {e.divisions.map((d) => (
              <option key={d.id} value={d.id}>
                {divisionLabel(d)}
              </option>
            ))}
          </select>
        </label>
        <textarea
          className="input mono"
          rows={8}
          value={text}
          onChange={(x) => setText(x.target.value)}
          placeholder={div === 'all' ? 'ครอสเวิร์ด ประถม\t1\tด.ช.สมชาย ใจดี\nครอสเวิร์ด ประถม\t2\tด.ญ.สมหญิง รักเรียน' : '1\tด.ช.สมชาย ใจดี\n2\tด.ญ.สมหญิง รักเรียน'}
        />
        <div className="row-wrap">
          <button className="btn btn-primary" disabled={!text.trim()} onClick={check}>
            ตรวจรายชื่อ
          </button>
          {msg && <span className="text-success">{msg} ✓</span>}
        </div>

        {rows && (
          <div className="stack">
            <Notice tone={missing || dupKeys.size ? 'warn' : 'success'}>
              ตรงกัน {matched.length} รายการ{missing > 0 && ` · ไม่พบ ${missing} รายการ (เลือกเองในตาราง หรือปล่อยไว้ = ไม่บันทึก)`}
              {dupKeys.size > 0 && ` · ชื่อซ้ำ ${dupKeys.size} รายการ (ไม่บันทึกจนกว่าจะแก้)`}
              {skipped > 0 && ` · ข้าม ${skipped} บรรทัดที่ไม่มีเลขอันดับ`}
            </Notice>
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th className="num">อันดับ</th>
                    <th>ชื่อที่วาง</th>
                    <th>ผู้เข้าแข่งขันในระบบ</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r, i) => {
                    const scope = entries
                      .filter((en) => r.division_id === null || en.division_id === r.division_id)
                      .sort((a, b) => thaiCollator.compare(a.label, b.label));
                    const tone = !r.match ? 'is-missing' : dupKeys.has(r.match) ? 'is-dup' : r.fuzzy ? 'is-fuzzy' : '';
                    return (
                      <tr key={i} className={`place-row ${tone}`}>
                        <td className="num">
                          <strong>{r.place}</strong>
                        </td>
                        <td>{r.text}</td>
                        <td>
                          <select
                            className="input input-sm"
                            value={r.match}
                            onChange={(x) => setRows((all) => all!.map((y, j) => (j === i ? { ...y, match: x.target.value, fuzzy: false } : y)))}
                          >
                            <option value="">— ไม่พบ / ไม่บันทึก —</option>
                            {scope.map((en) => (
                              <option key={en.key} value={en.key}>
                                {en.label}
                                {r.division_id === null ? ` (${divLabel(en.division_id)})` : ''}
                                {en.members[0].school ? ` · ${en.members[0].school}` : ''}
                              </option>
                            ))}
                          </select>
                          {r.fuzzy && <div className="small text-warn">ชื่อใกล้เคียง ตรวจอีกครั้ง</div>}
                          {r.match && dupKeys.has(r.match) && <div className="small text-error">ชื่อนี้ถูกจับคู่มากกว่า 1 แถว</div>}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <label className="check">
              <input type="checkbox" checked={clear} onChange={(x) => setClear(x.target.checked)} />
              <span>ล้างอันดับเดิมของรุ่นที่นำเข้าก่อนบันทึก</span>
            </label>
            <ErrorBox>{err}</ErrorBox>
            <div className="row-wrap">
              <button className="btn btn-primary" disabled={busy || !matched.length || dupKeys.size > 0} onClick={save}>
                {busy ? 'กำลังบันทึก…' : `บันทึกอันดับ ${matched.length} รายการ`}
              </button>
              <button className="btn btn-ghost" onClick={() => setRows(null)}>
                ยกเลิก
              </button>
            </div>
          </div>
        )}
      </section>

      <section className="card stack">
        <h2>อันดับปัจจุบัน</h2>
        <p className="muted small">อันดับ 1 ของแต่ละรุ่นแสดงบนหน้างานเมื่อเปลี่ยนสถานะงานเป็น "จบแล้ว" · อันดับใช้บนเกียรติบัตร (ตั้งค่าที่แท็บเกียรติบัตร)</p>
        {ranked.length ? (
          <div className="place-groups">
            {ranked.map(({ d, list }) => (
              <div key={d.id} className="place-group">
                <div className="place-group-head">
                  <strong>{divisionLabel(d)}</strong>
                  <span className="muted small">{list.length} รายการ</span>
                  <button className="btn btn-sm btn-ghost" onClick={() => clearDivision(d.id)}>
                    ล้าง
                  </button>
                </div>
                <ol className="place-list">
                  {list.slice(0, 5).map((en) => (
                    <li key={en.key}>
                      <span className="place-no">{en.place}</span> {en.label}
                    </li>
                  ))}
                </ol>
                {list.length > 5 && <span className="muted small">และอีก {list.length - 5} รายการ</span>}
              </div>
            ))}
          </div>
        ) : (
          <p className="muted">ยังไม่มีอันดับ</p>
        )}
      </section>
    </div>
  );
}
