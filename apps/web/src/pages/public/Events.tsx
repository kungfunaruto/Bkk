import { api } from '../../api';
import { useSite } from '../../components/context';
import { EventCard } from '../../components/shared';
import { Empty, ErrorBox, Spinner, useLoad, useTitle } from '../../components/ui';

export function Events() {
  const { site } = useSite();
  useTitle('งานแข่งขัน', site.site_name);
  const { data, loading, error, reload } = useLoad(() => api.events(), []);
  if (loading) return <div className="container section"><Spinner /></div>;
  if (error) return <div className="container section"><ErrorBox onRetry={reload}>{error}</ErrorBox></div>;
  const list = data ?? [];
  const open = list.filter((e) => e.status === 'published' && e.reg_open);
  const upcoming = list.filter((e) => e.status === 'published' && !e.reg_open);
  const past = list.filter((e) => e.status === 'finished');
  return (
    <div className="container section">
      <h1 className="page-title">งานแข่งขัน</h1>
      <h2 className="sub-title">เปิดรับสมัคร</h2>
      {open.length ? (
        <div className="grid-cards">{open.map((e) => <EventCard key={e.id} e={e} />)}</div>
      ) : (
        <Empty>ยังไม่มีงานที่เปิดรับสมัครในตอนนี้</Empty>
      )}
      {upcoming.length > 0 && (
        <>
          <h2 className="sub-title">กำลังจะมา / ปิดรับสมัครแล้ว</h2>
          <div className="grid-cards">{upcoming.map((e) => <EventCard key={e.id} e={e} />)}</div>
        </>
      )}
      <h2 className="sub-title" id="past">
        งานที่ผ่านมา
      </h2>
      {past.length ? <div className="grid-cards">{past.map((e) => <EventCard key={e.id} e={e} />)}</div> : <Empty>ยังไม่มีงานที่จบแล้ว</Empty>}
    </div>
  );
}
