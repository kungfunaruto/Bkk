import { useState } from 'react';
import { Link } from 'react-router-dom';
import { admin, type SavedTemplate, type TemplateKind } from '../../api';
import { Empty, ErrorBox, Spinner, useLoad } from '../../components/ui';
import { thaiDate } from '../../lib/format';
import type { Prizes } from '../../lib/prizes';

export const KIND_LABEL: Record<TemplateKind, string> = {
  divisions: 'รุ่นและค่าสมัคร',
  prizes: 'ตารางเงินรางวัล',
  certificates: 'เกียรติบัตร',
};

/** ข้อมูลรุ่นที่เก็บในเทมเพลต (ไม่มี id ของงาน) */
export interface DivisionsTemplate {
  divisions: { sport: string; name: string; description: string; fee: number; capacity: number | null; team_size: number; school_required: boolean }[];
}
/** ตารางเงินรางวัลในเทมเพลต: ผูกรุ่นด้วยชื่อ (งานใหม่มี id รุ่นคนละชุด) */
export type PrizesTemplate = Omit<Prizes, 'groups'> & { groups: (Prizes['groups'][number] & { division_names?: string[] })[] };

function summary(t: SavedTemplate) {
  const d = t.data as Record<string, unknown>;
  if (t.kind === 'divisions') {
    const list = (d.divisions as DivisionsTemplate['divisions']) ?? [];
    const sports = new Set(list.map((x) => x.sport));
    return `${sports.size} กีฬา · ${list.length} รุ่น`;
  }
  if (t.kind === 'prizes') {
    const p = d as unknown as Prizes;
    return `${p.places?.length ?? 0} อันดับ × ${p.groups?.length ?? 0} รุ่น`;
  }
  return [d.cert_template && 'เกียรติบัตรผู้เข้าแข่งขัน', d.coach_cert_template && 'เกียรติบัตรครูผู้ฝึกสอน'].filter(Boolean).join(' · ') || 'ข้อความรางวัล';
}

/**
 * แถบเทมเพลตในหน้าตั้งค่างาน: เลือกเทมเพลตมาใช้ · บันทึกค่าปัจจุบันเป็นเทมเพลต (ชื่อซ้ำ = บันทึกทับ)
 * ใช้เทมเพลตแล้วยังต้องกด "บันทึก" ของหน้านั้นเอง
 */
export function TemplateBar<T>({ kind, current, onApply, applyHint }: { kind: TemplateKind; current: () => T | null; onApply: (data: T) => void; applyHint?: string }) {
  const list = useLoad(() => admin.templates(kind), [kind]);
  const [pick, setPick] = useState('');
  const [naming, setNaming] = useState<string | null>(null);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  async function save() {
    const name = (naming ?? '').trim();
    if (!name) return setErr('กรุณาตั้งชื่อเทมเพลต');
    const data = current();
    if (!data) return setErr('ยังไม่มีข้อมูลให้บันทึก');
    if (list.data?.some((t) => t.name === name) && !confirm(`มีเทมเพลต "${name}" อยู่แล้ว บันทึกทับ?`)) return;
    setErr('');
    try {
      await admin.saveTemplate(kind, name, data);
      setMsg(`บันทึกเทมเพลต "${name}" แล้ว`);
      setNaming(null);
      list.reload();
    } catch (ex) {
      setErr((ex as Error).message);
    }
  }

  function apply() {
    const t = list.data?.find((x) => String(x.id) === pick);
    if (!t) return;
    onApply(t.data as T);
    setMsg(`ใช้เทมเพลต "${t.name}" แล้ว ตรวจแล้วกด "บันทึก" ด้านล่าง`);
  }

  return (
    <div className="tpl-bar">
      <div className="tpl-bar-row">
        <span className="tpl-bar-title">เทมเพลต</span>
        {list.loading ? (
          <span className="muted small">กำลังโหลด…</span>
        ) : list.data?.length ? (
          <>
            <select className="input input-sm" value={pick} onChange={(x) => setPick(x.target.value)} aria-label="เลือกเทมเพลต">
              <option value="">เลือกเทมเพลต…</option>
              {list.data.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name} ({summary(t)})
                </option>
              ))}
            </select>
            <button type="button" className="btn btn-sm" disabled={!pick} onClick={apply}>
              ใช้เทมเพลตนี้
            </button>
          </>
        ) : (
          <span className="muted small">ยังไม่มีเทมเพลต{KIND_LABEL[kind]}</span>
        )}
        <span className="tpl-bar-sep" aria-hidden />
        {naming === null ? (
          <button type="button" className="btn btn-sm btn-ghost" onClick={() => (setNaming(''), setMsg(''), setErr(''))}>
            บันทึกเป็นเทมเพลต
          </button>
        ) : (
          <span className="tpl-bar-name">
            <input
              className="input input-sm"
              autoFocus
              value={naming}
              onChange={(x) => setNaming(x.target.value)}
              onKeyDown={(x) => x.key === 'Enter' && (x.preventDefault(), save())}
              placeholder="ชื่อเทมเพลต เช่น งานโรงเรียน 3 กีฬา"
              list={`tpl-names-${kind}`}
              maxLength={120}
            />
            <datalist id={`tpl-names-${kind}`}>
              {list.data?.map((t) => (
                <option key={t.id} value={t.name} />
              ))}
            </datalist>
            <button type="button" className="btn btn-sm btn-primary" onClick={save}>
              บันทึก
            </button>
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => setNaming(null)}>
              ยกเลิก
            </button>
          </span>
        )}
        <Link to="/admin/templates" className="small tpl-bar-manage">
          จัดการเทมเพลต
        </Link>
      </div>
      {applyHint && <p className="muted small tpl-bar-hint">{applyHint}</p>}
      {msg && <p className="text-success small tpl-bar-hint">{msg}</p>}
      <ErrorBox>{err}</ErrorBox>
    </div>
  );
}

/** หน้าจัดการเทมเพลต: ดู · เปลี่ยนชื่อ · ลบ (สร้าง/ใช้ ทำในหน้าตั้งค่างาน) */
export function Templates() {
  const list = useLoad(() => admin.templates(), []);
  const [editing, setEditing] = useState<{ id: number; name: string } | null>(null);
  const [err, setErr] = useState('');

  async function rename() {
    if (!editing) return;
    setErr('');
    try {
      await admin.renameTemplate(editing.id, editing.name);
      setEditing(null);
      list.reload();
    } catch (ex) {
      setErr((ex as Error).message);
    }
  }

  return (
    <div className="stack-lg">
      <div>
        <h1 className="page-title">เทมเพลต</h1>
        <p className="muted small">
          เก็บรุ่น ตารางเงินรางวัล และเกียรติบัตรที่ใช้ซ้ำไว้ ไม่ต้องตั้งใหม่ทุกงาน · สร้างเทมเพลตได้จากหน้าตั้งค่างาน (ปุ่ม "บันทึกเป็นเทมเพลต") แล้วเลือก "ใช้เทมเพลตนี้"
          ในงานอื่น
        </p>
      </div>
      <ErrorBox>{err}</ErrorBox>
      {list.loading ? (
        <Spinner />
      ) : list.error ? (
        <ErrorBox onRetry={list.reload}>{list.error}</ErrorBox>
      ) : (
        (Object.keys(KIND_LABEL) as TemplateKind[]).map((k) => {
          const items = list.data?.filter((t) => t.kind === k) ?? [];
          return (
            <section key={k} className="card stack">
              <h2>{KIND_LABEL[k]}</h2>
              {items.length ? (
                <div className="table-wrap">
                  <table className="table tpl-table">
                    <thead>
                      <tr>
                        <th>ชื่อ</th>
                        <th>เนื้อหา</th>
                        <th>แก้ไขล่าสุด</th>
                        <th className="num">จัดการ</th>
                      </tr>
                    </thead>
                    <tbody>
                      {items.map((t) => (
                        <tr key={t.id}>
                          <td>
                            {editing?.id === t.id ? (
                              <input
                                className="input input-sm"
                                autoFocus
                                value={editing.name}
                                onChange={(x) => setEditing({ id: t.id, name: x.target.value })}
                                onKeyDown={(x) => x.key === 'Enter' && rename()}
                                aria-label="ชื่อเทมเพลต"
                              />
                            ) : (
                              <strong>{t.name}</strong>
                            )}
                          </td>
                          <td className="muted small">{summary(t)}</td>
                          <td className="muted small">{thaiDate(t.updated_at, 'short')}</td>
                          <td className="num">
                            <div className="row-wrap tpl-actions">
                              {editing?.id === t.id ? (
                                <>
                                  <button type="button" className="btn btn-sm btn-primary" onClick={rename}>
                                    บันทึก
                                  </button>
                                  <button type="button" className="btn btn-sm btn-ghost" onClick={() => setEditing(null)}>
                                    ยกเลิก
                                  </button>
                                </>
                              ) : (
                                <>
                                  <button type="button" className="btn btn-sm btn-ghost" onClick={() => setEditing({ id: t.id, name: t.name })}>
                                    เปลี่ยนชื่อ
                                  </button>
                                  <button
                                    type="button"
                                    className="btn btn-sm btn-danger-ghost"
                                    onClick={async () => {
                                      if (!confirm(`ลบเทมเพลต "${t.name}"? (งานที่เคยใช้เทมเพลตนี้ไม่เปลี่ยน)`)) return;
                                      await admin.deleteTemplate(t.id);
                                      list.reload();
                                    }}
                                  >
                                    ลบ
                                  </button>
                                </>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <Empty>ยังไม่มีเทมเพลต{KIND_LABEL[k]}</Empty>
              )}
            </section>
          );
        })
      )}
    </div>
  );
}
