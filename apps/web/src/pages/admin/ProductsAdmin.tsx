import { useState, type FormEvent } from 'react';
import { admin, fileUrl, type AdminProduct } from '../../api';
import { Empty, ErrorBox, Field, Spinner, useLoad } from '../../components/ui';
import { baht } from '../../lib/format';
import { UploadButton } from './common';

type Draft = { id?: number; name: string; description: string; price: string; image_key: string; images: string[]; sort_order: string; published: boolean };
const blank = (n: number): Draft => ({ name: '', description: '', price: '', image_key: '', images: [], sort_order: String(n), published: true });
const MAX_IMAGES = 12;

/** สินค้าที่แสดงบนหน้าแรก (ผู้ซื้อสั่งทาง Facebook / โทรศัพท์) */
export function ProductsAdmin() {
  const list = useLoad(() => admin.products(), []);
  const [d, setD] = useState<Draft | null>(null);
  const [err, setErr] = useState('');

  function edit(p: AdminProduct) {
    setD({
      id: p.id,
      name: p.name,
      description: p.description,
      price: p.price === null ? '' : String(p.price),
      image_key: p.image_key ?? '',
      images: p.images ?? [],
      sort_order: String(p.sort_order),
      published: !!p.published,
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!d) return;
    setErr('');
    const body = {
      name: d.name,
      description: d.description,
      price: d.price.trim() === '' ? null : Number(d.price),
      image_key: d.image_key || null,
      images: d.images,
      sort_order: Number(d.sort_order) || 0,
      published: d.published ? 1 : 0,
    };
    try {
      if (d.id) await admin.updateProduct(d.id, body);
      else await admin.createProduct(body);
      setD(null);
      list.reload();
    } catch (ex) {
      setErr((ex as Error).message);
    }
  }

  return (
    <div className="stack-lg">
      <div className="card-head">
        <div>
          <h1 className="page-title">สินค้า</h1>
          <p className="muted small">แสดงในหัวข้อ "สินค้า" บนหน้าแรก ผู้ซื้อกดสั่งผ่าน Facebook หรือโทรศัพท์ (ตั้งค่าช่องทางติดต่อที่ ตั้งค่า)</p>
        </div>
        {!d && (
          <button className="btn btn-primary" onClick={() => setD(blank((list.data?.length ?? 0) + 1))}>
            + เพิ่มสินค้า
          </button>
        )}
      </div>

      {d && (
        <form className="card stack" onSubmit={save}>
          <h2>{d.id ? 'แก้ไขสินค้า' : 'สินค้าใหม่'}</h2>
          <Field label="ชื่อสินค้า *">
            <input className="input" value={d.name} onChange={(x) => setD({ ...d, name: x.target.value })} required />
          </Field>
          <div className="field">
            <span className="field-label">รูปสินค้า</span>
            <div className="row-wrap">
              {d.image_key && <img src={fileUrl(d.image_key)} alt="" className="thumb" />}
              <UploadButton onUploaded={(r) => setD((s) => (s ? { ...s, image_key: r.key } : s))} label={d.image_key ? 'เปลี่ยนรูป' : 'อัปโหลดรูป'} />
              {d.image_key && (
                <button type="button" className="btn btn-sm btn-ghost" onClick={() => setD({ ...d, image_key: '' })}>
                  นำออก
                </button>
              )}
            </div>
          </div>
          <div className="field">
            <span className="field-label">รูปเพิ่มเติม ({d.images.length}/{MAX_IMAGES})</span>
            <span className="field-hint">แสดงในหน้ารายละเอียดสินค้า (กดที่การ์ดสินค้าบนหน้าแรก) · เลือกหลายรูปพร้อมกันได้ · ใช้ ← → เลื่อนลำดับ</span>
            {d.images.length > 0 && (
              <ul className="product-images-edit">
                {d.images.map((k, i) => (
                  <li key={k}>
                    <img src={fileUrl(k)} alt="" />
                    <div className="row-wrap">
                      <button
                        type="button"
                        className="icon-btn"
                        disabled={i === 0}
                        aria-label="เลื่อนไปก่อน"
                        onClick={() => setD((s) => (s ? { ...s, images: swap(s.images, i, i - 1) } : s))}
                      >
                        ←
                      </button>
                      <button
                        type="button"
                        className="icon-btn"
                        disabled={i === d.images.length - 1}
                        aria-label="เลื่อนไปหลัง"
                        onClick={() => setD((s) => (s ? { ...s, images: swap(s.images, i, i + 1) } : s))}
                      >
                        →
                      </button>
                      <button
                        type="button"
                        className="icon-btn"
                        aria-label="นำรูปออก"
                        onClick={() => setD((s) => (s ? { ...s, images: s.images.filter((x) => x !== k) } : s))}
                      >
                        ✕
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
            {d.images.length < MAX_IMAGES && (
              <div>
                <UploadButton
                  multiple
                  label="+ เพิ่มรูป"
                  onUploaded={(r) => setD((s) => (s && s.images.length < MAX_IMAGES ? { ...s, images: [...s.images, r.key] } : s))}
                />
              </div>
            )}
          </div>
          <Field label="รายละเอียดสินค้า" hint="บรรทัดแรก ๆ แสดงบนการ์ด (2 บรรทัด) · ข้อความทั้งหมดแสดงในหน้ารายละเอียด · ขึ้นบรรทัดใหม่ได้ ใส่ลิงก์ได้">
            <textarea className="input" rows={6} value={d.description} onChange={(x) => setD({ ...d, description: x.target.value })} maxLength={5000} />
          </Field>
          <div className="grid-2">
            <Field label="ราคา (บาท)" hint="เว้นว่าง = ไม่แสดงราคา">
              <input className="input" inputMode="numeric" value={d.price} onChange={(x) => setD({ ...d, price: x.target.value.replace(/\D/g, '') })} />
            </Field>
            <Field label="ลำดับ" hint="เลขน้อยแสดงก่อน">
              <input className="input" inputMode="numeric" value={d.sort_order} onChange={(x) => setD({ ...d, sort_order: x.target.value.replace(/[^\d-]/g, '') })} />
            </Field>
          </div>
          <label className="check">
            <input type="checkbox" checked={d.published} onChange={(x) => setD({ ...d, published: x.target.checked })} />
            <span>แสดงบนหน้าแรก</span>
          </label>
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
                  if (!confirm('ลบสินค้านี้?')) return;
                  await admin.deleteProduct(d.id!);
                  setD(null);
                  list.reload();
                }}
              >
                ลบสินค้า
              </button>
            )}
          </div>
        </form>
      )}

      {list.loading ? (
        <Spinner />
      ) : list.error ? (
        <ErrorBox onRetry={list.reload}>{list.error}</ErrorBox>
      ) : list.data?.length ? (
        <div className="table-wrap card flush">
          <table className="table">
            <thead>
              <tr>
                <th>สินค้า</th>
                <th className="num">ราคา</th>
                <th>สถานะ</th>
              </tr>
            </thead>
            <tbody>
              {list.data.map((p) => (
                <tr key={p.id} className="clickable" onClick={() => edit(p)}>
                  <td>
                    <div className="row-wrap">
                      {p.image_key && <img src={fileUrl(p.image_key)} alt="" className="thumb thumb-sm" />}
                      <strong>{p.name}</strong>
                    </div>
                  </td>
                  <td className="num">{p.price === null ? '–' : baht(p.price)}</td>
                  <td>{p.published ? <span className="badge badge-paid">แสดง</span> : <span className="badge badge-cancelled">ซ่อน</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <Empty>ยังไม่มีสินค้า กด "+ เพิ่มสินค้า" (หัวข้อสินค้าบนหน้าแรกจะแสดงเมื่อมีสินค้าอย่างน้อย 1 ชิ้น)</Empty>
      )}
    </div>
  );
}

function swap<T>(a: T[], i: number, j: number) {
  const b = [...a];
  [b[i], b[j]] = [b[j], b[i]];
  return b;
}
