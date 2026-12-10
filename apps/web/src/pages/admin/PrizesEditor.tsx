import { useEffect, useState } from 'react';
import { admin, type AdminEvent } from '../../api';
import { PrizeTable } from '../../components/PrizeTable';
import { ErrorBox, Field } from '../../components/ui';
import { divisionLabel } from '../../lib/format';
import { cellKey, emptyPrizes, hasCell, isUsable, ITEM_SUGGEST, newId, PLACE_PRESET, type PrizeCell, type PrizeGroup, type Prizes } from '../../lib/prizes';
import { TemplateBar, type PrizesTemplate } from './Templates';

const norm = (s: string) => s.replace(/\s+/g, '').toLowerCase();

/** ชื่ออันดับถัดไป: ชนะเลิศ → อันดับ 2 → อันดับ 3 … */
function nextPlace(places: Prizes['places']) {
  if (!places.length) return 'ชนะเลิศ';
  const nums = places.map((p) => Number(/(\d+)\s*$/.exec(p.label)?.[1] ?? (/ชนะเลิศ|^1st|rank\s*1$/i.test(p.label) ? 1 : 0)));
  const n = Math.max(0, ...nums);
  return `อันดับ ${n + 1}`;
}

/** แท็บ "รางวัล" ในหน้าตั้งค่างาน: อันดับ × รุ่น · เงิน + ของรางวัล · หมายเหตุ · ตัวอย่างที่ผู้สมัครเห็น */
export function PrizesEditor({ e, onSaved }: { e: AdminEvent; onSaved: () => void }) {
  const init = () => (e.prizes ? (JSON.parse(JSON.stringify(e.prizes)) as Prizes) : emptyPrizes());
  const [p, setP] = useState<Prizes>(init);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  useEffect(() => setP(init()), [e.prizes]); // eslint-disable-line react-hooks/exhaustive-deps

  const patch = (x: Partial<Prizes>) => setP((s) => ({ ...s, ...x }));
  const setCell = (pid: string, gid: string, c: Partial<PrizeCell>) =>
    setP((s) => {
      const k = cellKey(pid, gid);
      const cur = s.cells[k] ?? { amount: null, item: '' };
      return { ...s, cells: { ...s.cells, [k]: { ...cur, ...c } } };
    });
  const setGroup = (id: string, x: Partial<PrizeGroup>) => setP((s) => ({ ...s, groups: s.groups.map((g) => (g.id === id ? { ...g, ...x } : g)) }));
  const move = <T,>(a: T[], i: number, d: -1 | 1) => {
    const j = i + d;
    if (j < 0 || j >= a.length) return a;
    const b = [...a];
    [b[i], b[j]] = [b[j], b[i]];
    return b;
  };
  const linked = new Set(p.groups.flatMap((g) => g.division_ids));
  const unlinked = e.divisions.filter((d) => !linked.has(d.id));

  function fromDivisions() {
    setP((s) => ({
      ...s,
      groups: [...s.groups, ...unlinked.map((d) => ({ id: newId(), label: d.name, sport: d.sport, division_ids: [d.id] }))],
    }));
  }

  function copyFirstGroup() {
    const [first, ...rest] = p.groups;
    if (!first || !rest.length) return;
    if (!confirm(`ใช้รางวัลของ "${first.label}" กับอีก ${rest.length} รุ่น (ช่องที่กรอกไว้จะถูกแทนที่)?`)) return;
    setP((s) => {
      const cells = { ...s.cells };
      for (const pl of s.places)
        for (const g of rest) {
          const c = s.cells[cellKey(pl.id, first.id)];
          if (c) cells[cellKey(pl.id, g.id)] = { ...c };
          else delete cells[cellKey(pl.id, g.id)];
        }
      return { ...s, cells };
    });
  }

  async function save(next: Prizes | null) {
    setErr('');
    setMsg('');
    setBusy(true);
    try {
      await admin.updateEvent(e.id, { prizes: next });
      setMsg(next ? 'บันทึกแล้ว' : 'ลบตารางรางวัลแล้ว');
      onSaved();
    } catch (ex) {
      setErr((ex as Error).message);
    } finally {
      setBusy(false);
    }
  }

  /** เทมเพลต: เก็บชื่อรุ่นแทน id · ตอนใช้จับคู่กับรุ่นของงานนี้ตามชื่อ */
  const toTemplate = (): PrizesTemplate | null =>
    p.places.length || p.groups.length
      ? {
          ...p,
          groups: p.groups.map((g) => ({
            ...g,
            division_ids: [],
            division_names: g.division_ids.map((id) => e.divisions.find((d) => d.id === id)?.name ?? '').filter(Boolean),
          })),
        }
      : null;
  function applyTemplate(t: PrizesTemplate) {
    if ((p.places.length || p.groups.length) && !confirm('แทนที่ตารางรางวัลที่แก้อยู่ด้วยเทมเพลตนี้?')) return;
    const byName = new Map(e.divisions.map((d) => [norm(d.name), d.id]));
    setP({
      layout: t.layout === 'places-down' ? 'places-down' : 'places-across',
      places: t.places ?? [],
      cells: t.cells ?? {},
      notes: t.notes ?? '',
      groups: (t.groups ?? []).map(({ division_names, ...g }) => ({
        ...g,
        division_ids: (division_names ?? [g.label]).map((n) => byName.get(norm(n))).filter((x): x is number => !!x),
      })),
    });
  }

  const sports = [...new Set(e.divisions.map((d) => d.sport).filter(Boolean))];

  return (
    <div className="stack-lg">
      <TemplateBar<PrizesTemplate>
        kind="prizes"
        current={toTemplate}
        onApply={applyTemplate}
        applyHint="ใช้เทมเพลตแล้ว ระบบผูกรุ่นให้อัตโนมัติจากชื่อรุ่นที่ตรงกัน"
      />

      <section className="card stack">
        <h2>รูปแบบตาราง</h2>
        <div className="layout-pick">
          <label className={`layout-opt ${p.layout === 'places-across' ? 'on' : ''}`}>
            <input type="radio" name="prize-layout" checked={p.layout === 'places-across'} onChange={() => patch({ layout: 'places-across' })} />
            <span>
              <strong>รุ่นเป็นแถว · อันดับเป็นคอลัมน์</strong>
              <small className="muted block">เหมาะกับอันดับไม่มาก เช่น ชนะเลิศ–อันดับ 5 (มีถ้วย/เหรียญ)</small>
            </span>
          </label>
          <label className={`layout-opt ${p.layout === 'places-down' ? 'on' : ''}`}>
            <input type="radio" name="prize-layout" checked={p.layout === 'places-down'} onChange={() => patch({ layout: 'places-down' })} />
            <span>
              <strong>อันดับเป็นแถว · รุ่นเป็นคอลัมน์ (หัวตารางแยกกีฬา)</strong>
              <small className="muted block">เหมาะกับอันดับยาว เช่น Rank 1–12 หลายรุ่นหลายกีฬา</small>
            </span>
          </label>
        </div>
        <p className="muted small">มือถือแสดงเป็นการ์ดทีละรุ่นเสมอ</p>
      </section>

      <section className="card stack">
        <h2>อันดับที่ได้รางวัล</h2>
        <p className="muted small">{'พิมพ์ชื่ออันดับได้อิสระ เช่น "อันดับ 6–10", "Best of >60", "Flight B" · เลื่อนลำดับด้วย ← →'}</p>
        <div className="prize-place-list">
          {p.places.map((pl, i) => (
            <div key={pl.id} className="prize-place-edit">
              <input
                className="input input-sm"
                value={pl.label}
                onChange={(x) => patch({ places: p.places.map((q) => (q.id === pl.id ? { ...q, label: x.target.value } : q)) })}
                aria-label={`ชื่ออันดับที่ ${i + 1}`}
              />
              <button type="button" className="icon-btn" disabled={i === 0} onClick={() => patch({ places: move(p.places, i, -1) })} aria-label="เลื่อนไปก่อน">
                ←
              </button>
              <button
                type="button"
                className="icon-btn"
                disabled={i === p.places.length - 1}
                onClick={() => patch({ places: move(p.places, i, 1) })}
                aria-label="เลื่อนไปหลัง"
              >
                →
              </button>
              <button type="button" className="icon-btn" onClick={() => patch({ places: p.places.filter((q) => q.id !== pl.id) })} aria-label="ลบอันดับ">
                ✕
              </button>
            </div>
          ))}
        </div>
        <div className="row-wrap">
          <button type="button" className="btn btn-sm" onClick={() => patch({ places: [...p.places, { id: newId(), label: nextPlace(p.places) }] })}>
            + เพิ่มอันดับ
          </button>
          {!p.places.length && (
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => patch({ places: PLACE_PRESET.map((label) => ({ id: newId(), label })) })}>
              ใส่ ชนะเลิศ / อันดับ 2 / อันดับ 3
            </button>
          )}
        </div>
      </section>

      <section className="card stack">
        <h2>รุ่นที่ได้รางวัล</h2>
        <p className="muted small">
          1 แถว = รุ่นเดียว หรือหลายรุ่นที่ได้รางวัลเท่ากัน (ติ๊กรุ่นที่ใช้ตารางนี้ ผู้สมัครจะเห็นรางวัลตอนเลือกรุ่น) · ชื่อกีฬาใช้เป็นหัวตาราง
        </p>
        {p.groups.map((g, i) => (
          <div key={g.id} className="prize-group-edit">
            <div className="prize-group-fields">
              <Field label="ชื่อที่แสดง">
                <input className="input input-sm" value={g.label} onChange={(x) => setGroup(g.id, { label: x.target.value })} placeholder="เช่น รุ่นนักเรียน ประถม" />
              </Field>
              <Field label="กีฬา (หัวตาราง)">
                <input className="input input-sm" value={g.sport} list="prize-sports" onChange={(x) => setGroup(g.id, { sport: x.target.value })} placeholder="เช่น เอแม็ท" />
              </Field>
              <div className="prize-group-btns">
                <button type="button" className="icon-btn" disabled={i === 0} onClick={() => patch({ groups: move(p.groups, i, -1) })} aria-label="เลื่อนขึ้น">
                  ↑
                </button>
                <button type="button" className="icon-btn" disabled={i === p.groups.length - 1} onClick={() => patch({ groups: move(p.groups, i, 1) })} aria-label="เลื่อนลง">
                  ↓
                </button>
                <button type="button" className="icon-btn" onClick={() => patch({ groups: p.groups.filter((x) => x.id !== g.id) })} aria-label="ลบรุ่นนี้ออกจากตาราง">
                  ✕
                </button>
              </div>
            </div>
            {e.divisions.length > 0 && (
              <div className="prize-div-chips" role="group" aria-label="รุ่นที่ใช้รางวัลนี้">
                {e.divisions.map((d) => {
                  const on = g.division_ids.includes(d.id);
                  const other = !on && linked.has(d.id);
                  return (
                    <button
                      type="button"
                      key={d.id}
                      aria-pressed={on}
                      className={`chip-toggle ${on ? 'on' : ''} ${other ? 'is-other' : ''}`}
                      title={other ? 'ผูกกับแถวอื่นอยู่ กดเพื่อย้ายมาแถวนี้' : ''}
                      onClick={() =>
                        setP((s) => ({
                          ...s,
                          groups: s.groups.map((x) =>
                            x.id === g.id
                              ? { ...x, division_ids: on ? x.division_ids.filter((y) => y !== d.id) : [...x.division_ids, d.id] }
                              : { ...x, division_ids: x.division_ids.filter((y) => y !== d.id) },
                          ),
                        }))
                      }
                    >
                      {on ? '✓ ' : ''}
                      {divisionLabel(d)}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        ))}
        <datalist id="prize-sports">
          {sports.map((s) => (
            <option key={s} value={s} />
          ))}
        </datalist>
        <div className="row-wrap">
          {unlinked.length > 0 && (
            <button type="button" className="btn btn-sm btn-primary" onClick={fromDivisions}>
              + สร้างจากรุ่นของงาน ({unlinked.length} รุ่น)
            </button>
          )}
          <button type="button" className="btn btn-sm btn-ghost" onClick={() => patch({ groups: [...p.groups, { id: newId(), label: '', sport: '', division_ids: [] }] })}>
            + เพิ่มแถวเอง
          </button>
        </div>
      </section>

      {p.places.length > 0 && p.groups.length > 0 && (
        <section className="card stack">
          <div className="card-head">
            <div>
              <h2>เงินรางวัลและของรางวัล</h2>
              <p className="muted small">ช่องบน = เงินรางวัล (บาท) · ช่องล่าง = ของรางวัลหรือข้อความ เช่น ถ้วยรางวัล, เหรียญทอง, "1st 2,000 / 2nd 1,000" · เว้นว่าง = ไม่มี (แสดง –)</p>
            </div>
            {p.groups.length > 1 && (
              <button type="button" className="btn btn-sm btn-ghost" onClick={copyFirstGroup}>
                ใช้รางวัลของแถวแรกกับทุกรุ่น
              </button>
            )}
          </div>
          <div className="table-wrap">
            <table className="table prize-grid-edit">
              <thead>
                <tr>
                  <th>อันดับ</th>
                  {p.groups.map((g) => (
                    <th key={g.id}>
                      {g.sport && <small className="muted block">{g.sport}</small>}
                      {g.label || <span className="text-error">(ยังไม่ตั้งชื่อ)</span>}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {p.places.map((pl) => (
                  <tr key={pl.id}>
                    <th scope="row">{pl.label}</th>
                    {p.groups.map((g) => {
                      const c = p.cells[cellKey(pl.id, g.id)];
                      return (
                        <td key={g.id} className={hasCell(c) ? 'is-set' : ''}>
                          <input
                            className="input input-sm"
                            inputMode="numeric"
                            placeholder="เงิน"
                            value={c?.amount ?? ''}
                            onChange={(x) => {
                              const v = x.target.value.replace(/\D/g, '');
                              setCell(pl.id, g.id, { amount: v ? Number(v) : null });
                            }}
                            aria-label={`เงินรางวัล ${pl.label} ${g.label}`}
                          />
                          <input
                            className="input input-sm"
                            list="prize-items"
                            placeholder="ของรางวัล"
                            value={c?.item ?? ''}
                            onChange={(x) => setCell(pl.id, g.id, { item: x.target.value })}
                            aria-label={`ของรางวัล ${pl.label} ${g.label}`}
                          />
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <datalist id="prize-items">
            {ITEM_SUGGEST.map((s) => (
              <option key={s} value={s} />
            ))}
          </datalist>
          <Field label="หมายเหตุใต้ตาราง" hint="ขึ้นบรรทัดใหม่ = ข้อใหม่ เช่น * เงินรางวัลหักภาษี ณ ที่จ่าย 5%">
            <textarea className="input" rows={3} value={p.notes} onChange={(x) => patch({ notes: x.target.value })} maxLength={2000} />
          </Field>
        </section>
      )}

      {isUsable(p) && (
        <section className="card stack">
          <h2>ตัวอย่างที่ผู้สมัครเห็น</h2>
          <PrizeTable p={p} />
        </section>
      )}

      <div className="save-bar">
        <ErrorBox>{err}</ErrorBox>
        <div className="row-wrap">
          <button type="button" className="btn btn-primary" disabled={busy} onClick={() => save(p.places.length || p.groups.length ? p : null)}>
            {busy ? 'กำลังบันทึก…' : 'บันทึกตารางรางวัล'}
          </button>
          {e.prizes && (
            <button
              type="button"
              className="btn btn-danger-ghost"
              disabled={busy}
              onClick={() => confirm('ลบตารางรางวัลของงานนี้? (หน้างานจะไม่แสดงหัวข้อรางวัล)') && save(null)}
            >
              ลบตาราง
            </button>
          )}
          {msg && <span className="text-success">{msg} ✓</span>}
        </div>
      </div>
    </div>
  );
}
