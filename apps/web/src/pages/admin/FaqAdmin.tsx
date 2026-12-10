import { useState, type FormEvent } from 'react';
import { admin, COMPETITION_TOPICS, FAQ_TOPIC_LABEL, faqCategoryLabel, type AdminFaqItem, type FaqCategory } from '../../api';
import { Empty, ErrorBox, Field, Spinner, useLoad } from '../../components/ui';
import { thaiDateTime } from '../../lib/format';

type Filter = 'new' | 'published' | 'all';
const FILTER_LABEL: Record<Filter, string> = { new: 'ยังไม่จัดการ', published: 'เผยแพร่แล้ว', all: 'ทั้งหมด' };

type Draft = {
  item?: AdminFaqItem;
  category: FaqCategory;
  question: string;
  answer: string;
  published: boolean;
  sort_order: string;
};
const blank = (): Draft => ({ category: 'register', question: '', answer: '', published: true, sort_order: '0' });

function matches(f: AdminFaqItem, filter: Filter) {
  if (filter === 'new') return f.status === 'new';
  if (filter === 'published') return !!f.published;
  return true;
}

function StatusCell({ f }: { f: AdminFaqItem }) {
  if (f.status === 'new') return <span className="badge badge-pending_review">ใหม่</span>;
  if (f.published) return <span className="badge badge-paid">เผยแพร่</span>;
  return <span className="badge badge-cancelled">จัดการแล้ว</span>;
}

/** คำถามจากผู้ใช้ + คำถามที่พบบ่อยที่แสดงบนเว็บ */
export function FaqAdmin() {
  const list = useLoad(() => admin.faq(), []);
  const [filter, setFilter] = useState<Filter>('new');
  const [d, setD] = useState<Draft | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const all = list.data ?? [];
  const shown = all.filter((f) => matches(f, filter));

  function edit(f: AdminFaqItem) {
    setErr('');
    setD({
      item: f,
      category: f.category,
      question: f.question,
      answer: f.answer,
      // คำถามใหม่จากผู้ใช้: ตั้งให้ติ๊กเผยแพร่ไว้ก่อน (ปิดได้)
      published: f.status === 'new' ? true : !!f.published,
      sort_order: String(f.sort_order),
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function run(fn: () => Promise<unknown>) {
    setErr('');
    setBusy(true);
    try {
      await fn();
      setD(null);
      list.reload();
    } catch (ex) {
      setErr((ex as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const body = (x: Draft, extra: Record<string, unknown> = {}) => ({
    category: x.category,
    question: x.question,
    answer: x.answer,
    published: x.published,
    sort_order: Number(x.sort_order) || 0,
    ...extra,
  });

  function save(e: FormEvent) {
    e.preventDefault();
    if (!d) return;
    if (d.published && !d.answer.trim()) return setErr('ใส่คำตอบก่อนเผยแพร่ หรือเอาติ๊ก "เผยแพร่" ออก');
    void run(() => (d.item ? admin.updateFaq(d.item.id, body(d)) : admin.createFaq(body(d))));
  }

  return (
    <div className="stack-lg">
      <div className="card-head">
        <h1 className="page-title">คำถามที่พบบ่อย</h1>
        {!d && (
          <button className="btn btn-primary" onClick={() => setD(blank())}>
            + เพิ่มคำถามเอง
          </button>
        )}
      </div>
      <p className="muted">
        คำถามที่ผู้ใช้ส่งจากหน้า "คำถามที่พบบ่อย" จะเข้ามาที่นี่ · พิมพ์คำตอบแล้วติ๊ก <strong>เผยแพร่</strong> เพื่อแสดงในหมวดที่เลือก (ไม่แสดงชื่อและช่องทางติดต่อของผู้ถาม) ·
        ถ้าตอบกลับทางช่องทางติดต่อแล้วไม่ต้องขึ้นเว็บ กด <strong>จัดการแล้ว (ไม่เผยแพร่)</strong>
      </p>

      {d && (
        <form className="card stack" onSubmit={save}>
          <h2>{d.item ? (d.item.status === 'new' ? 'ตอบคำถาม' : 'แก้ไขคำถาม') : 'เพิ่มคำถามเอง'}</h2>
          {d.item?.source === 'user' && (
            <div className="faq-asker">
              <div>
                <span className="muted small">ส่งมาเมื่อ</span> {thaiDateTime(d.item.created_at)}
              </div>
              <div>
                <span className="muted small">ชื่อ</span> {d.item.asker_name || <span className="muted">ไม่ระบุ</span>}
              </div>
              <div>
                <span className="muted small">ติดต่อกลับ</span> {d.item.asker_contact ? <strong className="selectable">{d.item.asker_contact}</strong> : <span className="muted">ไม่ระบุ</span>}
              </div>
            </div>
          )}
          <div className="grid-2">
            <Field label="หมวด">
              <select className="input" value={d.category} onChange={(x) => setD({ ...d, category: x.target.value as FaqCategory })}>
                <option value="register">การสมัคร</option>
                <optgroup label="การแข่งขัน">
                  {COMPETITION_TOPICS.map((c) => (
                    <option key={c} value={c}>
                      {FAQ_TOPIC_LABEL[c]}
                    </option>
                  ))}
                </optgroup>
              </select>
            </Field>
            <Field label="ลำดับ" hint="เลขน้อยขึ้นก่อน · คำถามในตัวเว็บ (ที่มีอยู่แล้ว) แสดงก่อนเสมอ">
              <input className="input" type="number" value={d.sort_order} onChange={(x) => setD({ ...d, sort_order: x.target.value })} />
            </Field>
          </div>
          <Field label="คำถาม *" hint="ปรับถ้อยคำให้อ่านง่ายก่อนเผยแพร่ได้">
            <textarea className="input" rows={2} maxLength={1000} value={d.question} onChange={(x) => setD({ ...d, question: x.target.value })} required />
          </Field>
          <Field label="คำตอบ" hint='ขึ้นบรรทัดว่าง = ย่อหน้าใหม่ · "- รายการ" · **ตัวหนา** · ลิงก์กดได้'>
            <textarea className="input" rows={6} value={d.answer} onChange={(x) => setD({ ...d, answer: x.target.value })} />
          </Field>
          <label className="check">
            <input type="checkbox" checked={d.published} onChange={(x) => setD({ ...d, published: x.target.checked })} />
            <span>เผยแพร่บนหน้า "คำถามที่พบบ่อย" หมวด {faqCategoryLabel(d.category)}</span>
          </label>
          <ErrorBox>{err}</ErrorBox>
          <div className="row-wrap">
            <button className="btn btn-primary" disabled={busy}>
              บันทึก
            </button>
            <button type="button" className="btn btn-ghost" onClick={() => setD(null)}>
              ยกเลิก
            </button>
            {d.item?.status === 'new' && (
              <button
                type="button"
                className="btn"
                disabled={busy}
                onClick={() => void run(() => admin.updateFaq(d.item!.id, body({ ...d, published: false }, { status: 'done' })))}
              >
                จัดการแล้ว (ไม่เผยแพร่)
              </button>
            )}
            {d.item && (
              <button
                type="button"
                className="btn btn-danger-ghost"
                disabled={busy}
                onClick={() => {
                  if (!confirm('ลบคำถามนี้ถาวร? (ลบแล้วกู้คืนไม่ได้)')) return;
                  void run(() => admin.deleteFaq(d.item!.id));
                }}
              >
                ลบ
              </button>
            )}
          </div>
        </form>
      )}

      <div className="tabs-scroll" role="tablist">
        {(Object.keys(FILTER_LABEL) as Filter[]).map((k) => (
          <button key={k} type="button" role="tab" aria-selected={filter === k} className={`tab ${filter === k ? 'active' : ''}`} onClick={() => setFilter(k)}>
            {FILTER_LABEL[k]} <span className="count">{all.filter((f) => matches(f, k)).length}</span>
          </button>
        ))}
      </div>

      {list.loading ? (
        <Spinner />
      ) : list.error ? (
        <ErrorBox onRetry={list.reload}>{list.error}</ErrorBox>
      ) : shown.length ? (
        <div className="table-wrap card flush">
          <table className="table">
            <thead>
              <tr>
                <th>คำถาม</th>
                <th>หมวด</th>
                <th>เมื่อ</th>
                <th>สถานะ</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((f) => (
                <tr key={f.id} className="clickable" onClick={() => edit(f)}>
                  <td>
                    <strong className="clamp-2">{f.question}</strong>
                    <div className="muted small">
                      {f.source === 'admin' ? 'ผู้จัดเพิ่มเอง' : [f.asker_name || 'ไม่ระบุชื่อ', f.asker_contact].filter(Boolean).join(' · ')}
                    </div>
                  </td>
                  <td className="nowrap">{faqCategoryLabel(f.category)}</td>
                  <td className="muted small nowrap">{thaiDateTime(f.created_at)}</td>
                  <td>
                    <StatusCell f={f} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <Empty>{filter === 'new' ? 'ไม่มีคำถามใหม่ที่ยังไม่จัดการ' : 'ยังไม่มีคำถาม'}</Empty>
      )}
    </div>
  );
}
