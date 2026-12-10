import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, fileUrl, type EventDetail as Ev } from '../../api';
import { CertSearch } from '../../components/CertSearch';
import { useSite } from '../../components/context';
import { PrizeTable } from '../../components/PrizeTable';
import { RichText } from '../../components/RichText';
import { regWindowText } from '../../components/shared';
import { ErrorBox, Modal, Spinner, useLoad, useTitle } from '../../components/ui';
import { isTemplateReady } from '../../lib/doc';
import { baht, divisionLabel, NO_REFUND, thaiDate, thaiDateRange, thaiDateTime } from '../../lib/format';
import { isUsable, maxAmount, money } from '../../lib/prizes';

export function EventDetail() {
  const { slug = '' } = useParams();
  const { site } = useSite();
  const { data: e, loading, error, reload } = useLoad(() => api.event(slug), [slug]);
  useTitle(e?.name, site.site_name);
  const [photo, setPhoto] = useState<string | null>(null);

  if (loading) return <div className="container section"><Spinner /></div>;
  if (error || !e) return <div className="container section"><ErrorBox onRetry={reload}>{error ?? 'ไม่พบงาน'}</ErrorBox></div>;

  const finished = e.status === 'finished';
  return (
    <div className="container section event-page">
      <nav className="crumbs">
        <Link to="/events">งานแข่งขัน</Link> / <span>{e.name}</span>
      </nav>
      <div className="event-hero">
        {e.poster_key && (
          <button className="event-poster" onClick={() => setPhoto(e.poster_key)} aria-label="ดูโปสเตอร์ขนาดใหญ่">
            <img src={fileUrl(e.poster_key)} alt={`โปสเตอร์ ${e.name}`} />
          </button>
        )}
        <div className="event-hero-info">
          <span className={`chip ${e.reg_open ? 'chip-open' : finished ? 'chip-done' : 'chip-closed'}`}>{regWindowText(e)}</span>
          <h1>{e.name}</h1>
          <dl className="facts">
            {e.event_date && (
              <>
                <dt>วันที่จัด</dt>
                <dd>{thaiDateRange(e.event_date, e.event_end_date)}</dd>
              </>
            )}
            {e.venue && (
              <>
                <dt>สถานที่</dt>
                <dd>{e.venue}</dd>
              </>
            )}
          </dl>
          {e.summary && <p className="lead">{e.summary}</p>}
          <div className="row-wrap">
            {e.reg_open && (
              <Link to={`/events/${e.slug}/register`} className="btn btn-primary btn-lg">
                สมัครเลย
              </Link>
            )}
            {finished && e.cert_published && (
              <a href="#certificates" className="btn btn-primary btn-lg">
                ค้นหาเกียรติบัตร
              </a>
            )}
            {e.list_published ? (
              <Link to={`/events/${e.slug}/list`} className="btn btn-lg">
                รายชื่อผู้มีสิทธิ์เข้าแข่งขัน
              </Link>
            ) : (
              e.list_publish_at && <span className="list-soon">ประกาศรายชื่อผู้มีสิทธิ์เข้าแข่งขัน {thaiDateTime(e.list_publish_at)}</span>
            )}
          </div>
        </div>
      </div>

      {finished && <Finished e={e} onPhoto={setPhoto} />}

      {e.divisions.length > 0 && (
        <details className="card fold" open={!finished && e.divisions.length <= 3}>
          <summary>
            <h2>รุ่นและค่าสมัคร</h2>
            <span className="fold-sum">{divisionSummary(e)}</span>
          </summary>
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>รุ่น</th>
                  <th className="num">ค่าสมัคร</th>
                  <th className="num">สมัครแล้ว</th>
                </tr>
              </thead>
              <tbody>
                {e.divisions.map((d) => (
                  <tr key={d.id}>
                    <td>
                      <strong>{divisionLabel(d)}</strong>
                      {d.team_size > 1 && <span className="tag">{d.team_size === 2 ? 'แข่งคู่' : `ทีม ${d.team_size} คน`}</span>}
                      {d.description && <div className="muted small">{d.description}</div>}
                    </td>
                    <td className="num">
                      {d.fee ? baht(d.fee) : 'ฟรี'}
                      {d.fee > 0 && <div className="muted small">{d.team_size > 1 ? 'ต่อทีม' : 'ต่อคน'}</div>}
                    </td>
                    <td className="num">
                      {d.taken}
                      {d.capacity !== null && <span className="muted"> / {d.capacity}</span>}
                      {d.team_size > 1 && <span className="muted small"> ทีม</span>}
                      {d.capacity !== null && d.taken >= d.capacity && <div className="text-error small">เต็มแล้ว</div>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <ul className="muted small notes">
            {e.capacity !== null && (
              <li>
                รับผู้เข้าแข่งขันทั้งงาน {e.capacity.toLocaleString('th-TH')} คน
                {e.seats_taken != null && ` (เหลือ ${Math.max(0, e.capacity - e.seats_taken).toLocaleString('th-TH')} คน)`}
              </li>
            )}
            {e.divisions.some((d) => d.team_size > 1) && <li>รุ่นแข่งคู่: กรอกชื่อทั้งคู่ในใบสมัครเดียวกัน ค่าสมัครคิดต่อคู่</li>}
            {!e.allow_multi_division && e.divisions.length > 1 && <li>ผู้เข้าแข่งขัน 1 คนลงได้ 1 รุ่น เนื่องจากทุกรุ่นแข่งพร้อมกัน</li>}
            {e.divisions.some((d) => d.fee > 0) && <li>ชำระเงินและส่งสลิปภายใน 15 นาทีหลังสมัคร ไม่เช่นนั้นใบสมัครจะถูกลบ</li>}
            {e.divisions.some((d) => d.fee > 0) && <li>{NO_REFUND}</li>}
          </ul>
        </details>
      )}

      {isUsable(e.prizes) && (
        <details className="card fold prize-fold" open={!finished}>
          <summary>
            <h2>รางวัล</h2>
            <span className="fold-sum">
              {maxAmount(e.prizes) > 0 ? (
                <>
                  เงินรางวัลสูงสุด <strong className="prize-max">{money(maxAmount(e.prizes))}</strong> บาท
                </>
              ) : (
                'ถ้วย เหรียญ และเกียรติบัตร'
              )}
            </span>
          </summary>
          <PrizeTable p={e.prizes} />
        </details>
      )}

      {e.description && (
        <details className="card fold">
          <summary>
            <h2>รายละเอียดงาน</h2>
            <span className="fold-sum">กำหนดการ เงื่อนไข และข้อมูลอื่น ๆ</span>
          </summary>
          <RichText text={e.description} />
        </details>
      )}

      {e.attachments.length > 0 && (
        <details className="card fold">
          <summary>
            <h2>เอกสาร</h2>
            <span className="fold-sum">{e.attachments.length} ไฟล์</span>
          </summary>
          <ul className="file-list">
            {e.attachments.map((a) => (
              <li key={a.key}>
                <a href={fileUrl(a.key)} target="_blank" rel="noopener noreferrer">
                  📄 {a.name}
                </a>
              </li>
            ))}
          </ul>
        </details>
      )}

      {e.news && e.news.length > 0 && (
        <section className="card">
          <h2>ข่าวที่เกี่ยวข้อง</h2>
          <ul className="file-list">
            {e.news.map((n) => (
              <li key={n.id}>
                <Link to={`/news/${n.id}`}>{n.title}</Link> <span className="muted small">{thaiDate(n.published_at, 'short')}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <Modal open={!!photo} onClose={() => setPhoto(null)} title="" wide>
        {photo && <img src={fileUrl(photo)} alt="" className="lightbox-img" />}
      </Modal>
    </div>
  );
}

/** สรุปสั้นในหัวข้อที่พับไว้ เช่น "6 รุ่น · 200–300 บาท" */
function divisionSummary(e: Ev) {
  const fees = e.divisions.map((d) => d.fee);
  const min = Math.min(...fees);
  const max = Math.max(...fees);
  const fee = max === 0 ? 'ฟรี' : min === max ? baht(min) : `${baht(min)}–${baht(max)}`;
  return `${e.divisions.length} รุ่น · ${fee}`;
}

/** งานที่จบแล้ว: ค้นเกียรติบัตร (เด่นที่สุด) · ผู้ชนะเลิศแต่ละรุ่น · ผลฉบับเต็ม · ภาพบรรยากาศ */
function Finished({ e, onPhoto }: { e: Ev; onPhoto: (k: string) => void }) {
  const certOk = e.cert_published && (isTemplateReady(e.cert_template) || isTemplateReady(e.coach_cert_template));
  const winners = e.winners ?? [];
  const divName = (id: number) => {
    const d = e.divisions.find((x) => x.id === id);
    return d ? divisionLabel(d) : '';
  };
  const order = (id: number) => e.divisions.findIndex((x) => x.id === id);
  return (
    <section className="finished" aria-labelledby="finished-title">
      <div className="finished-head">
        <span className="finished-mark" aria-hidden>
          <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <path d="M8 4h8v5a4 4 0 0 1-8 0V4ZM8 6H5v1a3 3 0 0 0 3 3M16 6h3v1a3 3 0 0 1-3 3M12 13v4M8.5 20h7M10 17h4" />
          </svg>
        </span>
        <div>
          <h2 id="finished-title">การแข่งขันจบแล้ว</h2>
          <p>{e.event_date ? `แข่งขันเมื่อ ${thaiDateRange(e.event_date, e.event_end_date)}` : 'ขอบคุณผู้เข้าแข่งขันทุกคน'}</p>
        </div>
      </div>

      {certOk && (
        <div className="finished-block" id="certificates">
          <h3>ค้นหาและพิมพ์เกียรติบัตร</h3>
          <CertSearch search={(q, page) => api.certificates(e.slug, q, page)} eventOf={() => e} />
        </div>
      )}

      {winners.length > 0 && (
        <div className="finished-block">
          <h3>ผู้ชนะเลิศแต่ละรุ่น</h3>
          <ul className="winners">
            {[...winners]
              .sort((a, b) => order(a.division_id) - order(b.division_id))
              .map((w, i) => (
                <li key={i}>
                  <span className="winner-div">{divName(w.division_id)}</span>
                  <strong>{w.names.join(' · ')}</strong>
                  {w.school && <span className="muted small">{w.school}</span>}
                </li>
              ))}
          </ul>
        </div>
      )}

      {e.results && (
        <details className="finished-block fold-inline">
          <summary>ผลการแข่งขันฉบับเต็ม</summary>
          <RichText text={e.results} />
        </details>
      )}

      {e.gallery.length > 0 && (
        <div className="finished-block">
          <h3>ภาพบรรยากาศ</h3>
          <div className="gallery">
            {e.gallery.map((k) => (
              <button key={k} onClick={() => onPhoto(k)} aria-label="ดูรูปขนาดใหญ่">
                <img src={fileUrl(k)} alt="" loading="lazy" />
              </button>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
