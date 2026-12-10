import type { CSSProperties, ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { api, fileUrl, type EventSummary, type NewsItem, type Site } from '../../api';
import { useSite } from '../../components/context';
import { CLUB_NAME, LogoMark } from '../../components/Logo';
import { contactLinks, EventCard } from '../../components/shared';
import { Empty, ErrorBox, Spinner, useLoad, useTitle } from '../../components/ui';
import { baht, thaiDate, thaiDateRangeShort } from '../../lib/format';

/** ไอคอนเส้นของบริการ 4 ช่อง (ตามลำดับในหลังบ้าน) */
const SVC_ICONS: ReactNode[] = [
  // ถ้วยรางวัล: จัดการแข่งขัน
  <path key="a" d="M8 4h8v5a4 4 0 0 1-8 0V4ZM8 6H5v1a3 3 0 0 0 3 3M16 6h3v1a3 3 0 0 1-3 3M12 13v4M8.5 20h7M10 17h4" />,
  // กระดานสอน: อบรม
  <path key="b" d="M3 5h18v11H3zM8 20l4-4 4 4M7 9h6M7 12h4" />,
  // คลิปบอร์ด: กรรมการและอุปกรณ์
  <path key="c" d="M9 4h6v3H9zM7 5.5H5.5V21h13V5.5H17M8.5 12l2 2 4-4.5M8.5 17.5h7" />,
  // ถุงสินค้า: จำหน่ายสินค้า
  <path key="d" d="M5 8h14l-1 12.5H6L5 8ZM9 8V6.5a3 3 0 0 1 6 0V8" />,
];
const SVC_STRIPE = ['var(--b-blue)', 'var(--b-yellow)', 'var(--b-red)', 'var(--b-green)'];

/** เกมที่จัดแข่ง (ไม่ import เนื้อหากติกา ให้หน้ากติกาโหลดแยก) */
const GAMES = [
  { slug: 'crossword', name: 'ครอสเวิร์ด', brand: 'Wordsmith Crossword Game', text: 'เกมต่อศัพท์ภาษาอังกฤษบนกระดานอักษรไขว้', glyph: 'A', accent: '#1c6aab' },
  { slug: 'a-math', name: 'เอ⁠แม็⁠ท', brand: 'Mathsmith Mathematics Game', text: 'เกมต่อสมการคณิตศาสตร์ ฝึกคิดคำนวณและวางแผน', glyph: '=', accent: '#0d7f67' },
  { slug: 'kumkom', name: 'คำคม', brand: 'Thaismith Thai Language Game', text: 'เกมต่อศัพท์ภาษาไทยจากเบี้ยพยัญชนะและสระ', glyph: 'ก', accent: '#b02f27' },
];

const services = (site: Site) =>
  ([1, 2, 3, 4] as const)
    .map((i) => ({ i, title: site[`svc${i}_title`].trim(), text: site[`svc${i}_text`].trim() }))
    .filter((s) => s.title);

const today = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Bangkok' }); // YYYY-MM-DD เวลาไทย

/** งานเด่นบนหัวเว็บ: งานที่ปักหมุด → ข่าวที่ปักหมุด → งานที่เปิดรับสมัครและใกล้ที่สุด → งานถัดไป */
function spotlightOf(events: EventSummary[], news: NewsItem[]): { event: EventSummary } | { news: NewsItem } | null {
  const pinned = events.find((e) => e.pinned);
  if (pinned) return { event: pinned };
  const pinnedNews = news.find((n) => n.pinned);
  if (pinnedNews) return { news: pinnedNews };
  const t = today();
  const upcoming = events
    .filter((e) => e.status === 'published' && (!e.event_date || (e.event_end_date ?? e.event_date) >= t))
    .sort((a, b) => (a.event_date ?? '9999').localeCompare(b.event_date ?? '9999'));
  const e = upcoming.find((x) => x.reg_open) ?? upcoming[0] ?? events.find((x) => x.reg_open);
  return e ? { event: e } : null;
}

function SpotMedia({ img, alt }: { img: string; alt: string }) {
  return (
    <div className="spotlight-media">
      {img ? (
        <>
          <img className="ec-poster-bg" src={img} alt="" aria-hidden />
          <img className="ec-poster" src={img} alt={alt} />
        </>
      ) : (
        <div className="spotlight-empty" aria-hidden>
          <LogoMark size={64} />
        </div>
      )}
    </div>
  );
}

function Spotlight({ s }: { s: NonNullable<ReturnType<typeof spotlightOf>> }) {
  if ('news' in s) {
    const n = s.news;
    return (
      <Link to={`/news/${n.id}`} className="spotlight">
        <SpotMedia img={n.cover_key ? fileUrl(n.cover_key) : ''} alt="" />
        <div className="spotlight-body">
          <span className="spotlight-tag">ข่าวปักหมุด</span>
          <h2>{n.title}</h2>
          <p className="spotlight-meta">
            <span>{thaiDate(n.published_at, 'short')}</span>
          </p>
          <span className="btn btn-primary btn-sm spotlight-cta">อ่านข่าว →</span>
        </div>
      </Link>
    );
  }
  const e = s.event;
  return (
    <Link to={`/events/${e.slug}`} className="spotlight">
      <SpotMedia img={e.poster_key ? fileUrl(e.poster_key) : ''} alt={`โปสเตอร์ ${e.name}`} />
      <div className="spotlight-body">
        <span className={`spotlight-tag ${e.reg_open ? 'is-open' : ''}`}>{e.reg_open ? 'เปิดรับสมัคร' : e.status === 'finished' ? 'จบแล้ว' : 'งานถัดไป'}</span>
        <h2>{e.name}</h2>
        <p className="spotlight-meta">
          {e.event_date && <span>{thaiDateRangeShort(e.event_date, e.event_end_date)}</span>}
          {e.venue && <span>{e.venue}</span>}
        </p>
        <span className="btn btn-primary btn-sm spotlight-cta">{e.reg_open ? 'ดูรายละเอียดและสมัคร →' : 'ดูรายละเอียด →'}</span>
      </div>
    </Link>
  );
}

function Products({ site }: { site: Site }) {
  const { data } = useLoad(() => api.products(), []);
  if (!data?.length) return null;
  const order = contactLinks(site).find((c) => c.key === 'fb') ?? contactLinks(site)[0];
  return (
    <section className="container section" id="products">
      <div className="section-head">
        <h2>สินค้า</h2>
        {order && (
          <a href={order.href} className="link-more" {...(order.external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}>
            สั่งซื้อ / สอบถาม →
          </a>
        )}
      </div>
      <ul className="product-grid">
        {data.map((p) => (
          <li key={p.id} className="product-card">
            <Link to={`/products/${p.id}`} className="product-link">
              <div className="product-img">{p.image_key ? <img src={fileUrl(p.image_key)} alt={p.name} loading="lazy" /> : <LogoMark size={44} />}</div>
              <div className="product-body">
                <h3>{p.name}</h3>
                {p.description && <p className="clamp-2">{p.description}</p>}
                {p.price !== null && <strong className="product-price">{baht(p.price)}</strong>}
                <span className="product-more">ดูรายละเอียด →</span>
              </div>
            </Link>
          </li>
        ))}
      </ul>
      {order && <p className="muted small product-note">สั่งซื้อหรือสอบถามสินค้าได้ทาง {contactLinks(site).slice(0, 2).map((c) => c.label).join(' หรือ ')}</p>}
    </section>
  );
}

export function Home() {
  const { site } = useSite();
  useTitle(site.site_name);
  const events = useLoad(() => api.events(), []);
  const news = useLoad(() => api.news(4), []);
  const list = events.data ?? [];
  const open = list.filter((e) => e.status === 'published');
  const spot = events.data ? spotlightOf(list, news.data ?? []) : null;
  const svcs = services(site);
  const contacts = contactLinks(site);

  return (
    <>
      <section className="hero home-hero">
        <div className="container hero-inner">
          <div className="hero-copy">
            <p className="hero-kicker">{CLUB_NAME}</p>
            <h1>{site.home_title || site.site_tagline}</h1>
            {site.home_intro && <p className="hero-sub">{site.home_intro}</p>}
            <div className="hero-actions">
              <Link to="/events" className="btn btn-accent btn-lg">
                ดูงานแข่งขัน
              </Link>
              <a href="#services" className="btn btn-on-dark btn-lg">
                บริการของเรา
              </a>
            </div>
          </div>
          <div className="hero-side">
            {spot ? (
              <Spotlight s={spot} />
            ) : (
              <div className="hero-logo" aria-hidden>
                <LogoMark size={220} />
              </div>
            )}
          </div>
        </div>
      </section>

      {svcs.length > 0 && (
        <section className="container section" id="services">
          <div className="section-head">
            <h2>บริการของเรา</h2>
          </div>
          <ul className="svc-grid">
            {svcs.map((s) => (
              <li key={s.i} className="svc-card" style={{ '--svc-c': SVC_STRIPE[s.i - 1] } as CSSProperties}>
                <span className="svc-icon" aria-hidden>
                  <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                    {SVC_ICONS[s.i - 1]}
                  </svg>
                </span>
                <div>
                  <h3>{s.title}</h3>
                  {s.text && <p>{s.text}</p>}
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="container section">
        <div className="section-head">
          <h2>งานแข่งขันที่เปิดอยู่</h2>
          <Link to="/events" className="link-more">
            ทั้งหมด →
          </Link>
        </div>
        {events.loading ? (
          <Spinner />
        ) : events.error ? (
          <ErrorBox onRetry={events.reload}>{events.error}</ErrorBox>
        ) : open.length ? (
          <div className="grid-cards">
            {open.map((e) => (
              <EventCard key={e.id} e={e} />
            ))}
          </div>
        ) : (
          <Empty>ยังไม่มีงานที่เปิดในตอนนี้ ติดตามข่าวสารได้ด้านล่าง</Empty>
        )}
      </section>

      <section className="container section">
        <div className="section-head">
          <h2>เกมที่เราจัดแข่งขัน</h2>
          <Link to="/rules" className="link-more">
            กฎกติกาทั้งหมด →
          </Link>
        </div>
        <ul className="game-tiles">
          {GAMES.map((g) => (
            <li key={g.slug}>
              <Link to={`/rules/${g.slug}`} className="game-tile" style={{ '--accent-c': g.accent } as CSSProperties}>
                <span className="game-tile-glyph" aria-hidden>
                  {g.glyph}
                </span>
                <span className="game-tile-brand">{g.brand}</span>
                <strong>{g.name}</strong>
                <span className="game-tile-text">{g.text}</span>
                <span className="game-tile-more">อ่านกติกา →</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <Products site={site} />

      <section className="container section">
        <div className="section-head">
          <h2>ข่าวประชาสัมพันธ์</h2>
          <Link to="/news" className="link-more">
            ข่าวทั้งหมด →
          </Link>
        </div>
        {news.loading ? (
          <Spinner />
        ) : news.data?.length ? (
          <div className="news-list">
            {news.data.map((n) => (
              <Link key={n.id} to={`/news/${n.id}`} className="news-row">
                {n.cover_key ? <img src={fileUrl(n.cover_key)} alt="" loading="lazy" /> : <div className="news-thumb-empty" aria-hidden>ข่าว</div>}
                <div>
                  <div className="news-meta">
                    {n.pinned ? <span className="chip chip-pin">ปักหมุด</span> : null}
                    {thaiDate(n.published_at, 'short')}
                    {n.event_name && <> · {n.event_name}</>}
                  </div>
                  <h3>{n.title}</h3>
                  <p className="muted clamp-2">{n.body}</p>
                </div>
              </Link>
            ))}
          </div>
        ) : (
          <Empty>ยังไม่มีข่าว</Empty>
        )}
      </section>

      {contacts.length > 0 && (
        <section className="home-cta" id="contact">
          <div className="container home-cta-inner">
            <h2>ติดต่อเรา</h2>
            <div className="home-cta-actions">
              {contacts.map((c, i) =>
                c.href ? (
                  <a
                    key={c.key}
                    href={c.href}
                    className={`btn ${i === 0 ? 'btn-accent' : 'btn-on-dark'}`}
                    {...(c.external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
                  >
                    {c.label}
                  </a>
                ) : (
                  <span key={c.key} className="btn btn-on-dark">
                    {c.label}
                  </span>
                ),
              )}
            </div>
          </div>
        </section>
      )}
    </>
  );
}
