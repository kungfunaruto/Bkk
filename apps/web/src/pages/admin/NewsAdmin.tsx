import { useState, type FormEvent } from 'react';
import { admin, fileUrl, type NewsItem } from '../../api';
import { Empty, ErrorBox, Field, Spinner, useLoad } from '../../components/ui';
import { isoToLocalInput, localInputToIso, thaiDate } from '../../lib/format';
import { UploadButton } from './common';

type Draft = { id?: number; title: string; body: string; cover_key: string; event_id: string; pinned: boolean; published: boolean; published_at: string };
const blank = (): Draft => ({ title: '', body: '', cover_key: '', event_id: '', pinned: false, published: true, published_at: isoToLocalInput(new Date().toISOString()) });

export function NewsAdmin() {
  const news = useLoad(() => admin.news(), []);
  const events = useLoad(() => admin.events(), []);
  const [d, setD] = useState<Draft | null>(null);
  const [err, setErr] = useState('');

  function edit(n: NewsItem) {
    setD({
      id: n.id,
      title: n.title,
      body: n.body,
      cover_key: n.cover_key ?? '',
      event_id: n.event_id ? String(n.event_id) : '',
      pinned: !!n.pinned,
      published: !!n.published,
      published_at: isoToLocalInput(n.published_at),
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!d) return;
    setErr('');
    const body = {
      title: d.title,
      body: d.body,
      cover_key: d.cover_key || null,
      event_id: d.event_id ? Number(d.event_id) : null,
      published: d.published,
      published_at: localInputToIso(d.published_at),
    };
    try {
      if (d.id) await admin.updateNews(d.id, body);
      else await admin.createNews(body);
      setD(null);
      news.reload();
    } catch (ex) {
      setErr((ex as Error).message);
    }
  }

  return (
    <div className="stack-lg">
      <div className="card-head">
        <h1 className="page-title">ข่าวประชาสัมพันธ์</h1>
        {!d && (
          <button className="btn btn-primary" onClick={() => setD(blank())}>
            + เขียนข่าว
          </button>
        )}
      </div>

      {d && (
        <form className="card stack" onSubmit={save}>
          <h2>{d.id ? 'แก้ไขข่าว' : 'ข่าวใหม่'}</h2>
          <Field label="หัวข้อ *">
            <input className="input" value={d.title} onChange={(x) => setD({ ...d, title: x.target.value })} required />
          </Field>
          <div className="field">
            <span className="field-label">รูปปก</span>
            <div className="row-wrap">
              {d.cover_key && <img src={fileUrl(d.cover_key)} alt="" className="thumb" />}
              <UploadButton onUploaded={(r) => setD((s) => (s ? { ...s, cover_key: r.key } : s))} label={d.cover_key ? 'เปลี่ยนรูป' : 'อัปโหลดรูปปก'} />
              {d.cover_key && (
                <button type="button" className="btn btn-sm btn-ghost" onClick={() => setD({ ...d, cover_key: '' })}>
                  นำออก
                </button>
              )}
            </div>
          </div>
          <Field label="เนื้อหา" hint='ขึ้นบรรทัดว่าง = ย่อหน้าใหม่ · "# หัวข้อ" · "- รายการ" · **ตัวหนา** · ลิงก์กดได้'>
            <textarea className="input" rows={10} value={d.body} onChange={(x) => setD({ ...d, body: x.target.value })} />
          </Field>
          <div className="grid-2">
            <Field label="เกี่ยวกับงาน (ถ้ามี)">
              <select className="input" value={d.event_id} onChange={(x) => setD({ ...d, event_id: x.target.value })}>
                <option value="">— ไม่ระบุ —</option>
                {(events.data ?? []).map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="วันที่เผยแพร่">
              <input className="input" type="datetime-local" value={d.published_at} onChange={(x) => setD({ ...d, published_at: x.target.value })} />
            </Field>
          </div>
          <div className="row-wrap">
            <label className="check">
              <input type="checkbox" checked={d.published} onChange={(x) => setD({ ...d, published: x.target.checked })} />
              <span>เผยแพร่ (ไม่ติ๊ก = เก็บเป็นร่าง)</span>
            </label>
          </div>
          <ErrorBox>{err}</ErrorBox>
          <div className="row-wrap">
            <button className="btn btn-primary">บันทึก</button>
            <button type="button" className="btn btn-ghost" onClick={() => setD(null)}>
              ยกเลิก
            </button>
            {d.id && (
              <button
                type="button"
                className="btn btn-danger-ghost"
                onClick={async () => {
                  if (!confirm('ลบข่าวนี้?')) return;
                  await admin.deleteNews(d.id!);
                  setD(null);
                  news.reload();
                }}
              >
                ลบข่าว
              </button>
            )}
          </div>
        </form>
      )}

      {news.loading ? (
        <Spinner />
      ) : news.error ? (
        <ErrorBox onRetry={news.reload}>{news.error}</ErrorBox>
      ) : news.data?.length ? (
        <div className="table-wrap card flush">
          <table className="table">
            <thead>
              <tr>
                <th>หัวข้อ</th>
                <th>งาน</th>
                <th>วันที่</th>
                <th>สถานะ</th>
              </tr>
            </thead>
            <tbody>
              {news.data.map((n) => (
                <tr key={n.id} className="clickable" onClick={() => edit(n)}>
                  <td>
                    {n.pinned ? '📌 ' : ''}
                    <strong>{n.title}</strong>
                  </td>
                  <td className="muted">{n.event_name ?? '–'}</td>
                  <td className="muted small">{thaiDate(n.published_at, 'short')}</td>
                  <td>{n.published ? <span className="badge badge-paid">เผยแพร่</span> : <span className="badge badge-cancelled">ร่าง</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <Empty>ยังไม่มีข่าว</Empty>
      )}
    </div>
  );
}
