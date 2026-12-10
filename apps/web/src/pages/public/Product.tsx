import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, fileUrl } from '../../api';
import { useSite } from '../../components/context';
import { LogoMark } from '../../components/Logo';
import { RichText } from '../../components/RichText';
import { contactLinks } from '../../components/shared';
import { ErrorBox, Spinner, useLoad, useTitle } from '../../components/ui';
import { baht } from '../../lib/format';

/** หน้ารายละเอียดสินค้า: รูปหลัก + รูปเพิ่มเติม · รายละเอียดเต็ม · ปุ่มสั่งซื้อทางช่องทางติดต่อ */
export function ProductPage() {
  const { id = '' } = useParams();
  const { site } = useSite();
  const { data: p, loading, error, reload } = useLoad(() => api.product(id), [id]);
  const others = useLoad(() => api.products(), []);
  const [shown, setShown] = useState(0);
  useEffect(() => setShown(0), [id]);
  useTitle(p?.name, site.site_name);

  if (loading) return <div className="container section"><Spinner /></div>;
  if (error || !p) return <div className="container section"><ErrorBox onRetry={reload}>{error ?? 'ไม่พบสินค้า'}</ErrorBox></div>;

  const pics = [p.image_key, ...p.images].filter((k): k is string => !!k);
  const cur = pics[Math.min(shown, pics.length - 1)];
  const links = contactLinks(site).filter((c) => c.href);
  const more = (others.data ?? []).filter((o) => o.id !== p.id).slice(0, 4);

  return (
    <div className="container section">
      <nav className="crumbs">
        <Link to="/">หน้าแรก</Link>
        <span aria-hidden> › </span>
        <span>สินค้า</span>
      </nav>
      <article className="product-detail">
        <div className="product-gallery">
          <div className="product-stage">{cur ? <img src={fileUrl(cur)} alt={p.name} /> : <LogoMark size={72} />}</div>
          {pics.length > 1 && (
            <ul className="product-thumbs" aria-label="รูปสินค้า">
              {pics.map((k, i) => (
                <li key={`${i}-${k}`}>
                  <button type="button" className={i === shown ? 'on' : ''} onClick={() => setShown(i)} aria-label={`รูปที่ ${i + 1}`} aria-pressed={i === shown}>
                    <img src={fileUrl(k)} alt="" loading="lazy" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="product-info">
          <h1 className="page-title">{p.name}</h1>
          {p.price !== null && <div className="product-detail-price">{baht(p.price)}</div>}
          <RichText text={p.description} className="product-desc" />
          {links.length > 0 && (
            <div className="product-order">
              <strong>สั่งซื้อ / สอบถาม</strong>
              <div className="row-wrap">
                {links.slice(0, 3).map((c, i) => (
                  <a
                    key={c.key}
                    href={c.href}
                    className={`btn ${i === 0 ? 'btn-primary' : ''}`}
                    {...(c.external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
                  >
                    {c.label}
                  </a>
                ))}
              </div>
              <span className="muted small">แจ้งชื่อสินค้า "{p.name}" และจำนวนที่ต้องการ</span>
            </div>
          )}
        </div>
      </article>

      {more.length > 0 && (
        <section className="product-more-list">
          <h2>สินค้าอื่น</h2>
          <ul className="product-grid">
            {more.map((o) => (
              <li key={o.id} className="product-card">
                <Link to={`/products/${o.id}`} className="product-link">
                  <div className="product-img">{o.image_key ? <img src={fileUrl(o.image_key)} alt={o.name} loading="lazy" /> : <LogoMark size={44} />}</div>
                  <div className="product-body">
                    <h3>{o.name}</h3>
                    {o.price !== null && <strong className="product-price">{baht(o.price)}</strong>}
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
