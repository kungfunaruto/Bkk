import { Link, useParams } from 'react-router-dom';
import { api, fileUrl } from '../../api';
import { useSite } from '../../components/context';
import { RichText } from '../../components/RichText';
import { Empty, ErrorBox, Spinner, useLoad, useTitle } from '../../components/ui';
import { thaiDate } from '../../lib/format';

export function NewsList() {
  const { site } = useSite();
  useTitle('ข่าวสาร', site.site_name);
  const { data, loading, error, reload } = useLoad(() => api.news(50), []);
  return (
    <div className="container section narrow">
      <h1 className="page-title">ข่าวประชาสัมพันธ์</h1>
      {loading ? (
        <Spinner />
      ) : error ? (
        <ErrorBox onRetry={reload}>{error}</ErrorBox>
      ) : data?.length ? (
        <div className="news-list">
          {data.map((n) => (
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
    </div>
  );
}

export function NewsDetail() {
  const { id = '' } = useParams();
  const { site } = useSite();
  const { data: n, loading, error, reload } = useLoad(() => api.newsItem(id), [id]);
  useTitle(n?.title, site.site_name);
  if (loading) return <div className="container section"><Spinner /></div>;
  if (error || !n) return <div className="container section"><ErrorBox onRetry={reload}>{error ?? 'ไม่พบข่าว'}</ErrorBox></div>;
  return (
    <article className="container section narrow">
      <nav className="crumbs">
        <Link to="/news">ข่าวสาร</Link>
      </nav>
      <h1 className="page-title">{n.title}</h1>
      <p className="muted">
        {thaiDate(n.published_at)}
        {n.event_slug && (
          <>
            {' '}
            · <Link to={`/events/${n.event_slug}`}>{n.event_name}</Link>
          </>
        )}
      </p>
      {n.cover_key && <img src={fileUrl(n.cover_key)} alt="" className="news-cover" />}
      <RichText text={n.body} className="card" />
      {n.event_slug && (
        <div className="news-detail-actions">
          <Link to={`/events/${n.event_slug}`} className="btn btn-primary">
            ดูรายละเอียดงาน
          </Link>
        </div>
      )}
    </article>
  );
}

export function NotFound() {
  return (
    <div className="container section narrow center">
      <h1 className="page-title">ไม่พบหน้านี้</h1>
      <Link to="/" className="btn">
        กลับหน้าแรก
      </Link>
    </div>
  );
}
