import { useMemo, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { admin, type AdminStats, type Athlete, type AthleteData } from '../../api';
import { Empty, ErrorBox, Spinner, useLoad } from '../../components/ui';
import { baht, divisionLabel, thaiCollator, thaiDate } from '../../lib/format';

const STATUS = { draft: 'ร่าง (ซ่อน)', published: 'เผยแพร่', finished: 'จบแล้ว' } as const;
const n = (x: number) => x.toLocaleString('th-TH');

/** วันนี้ (เวลาไทย) ในรูป YYYY-MM-DD */
const todayBkk = () => new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10);
/** วันที่ย้อนหลัง N ปีจากวันนี้ */
const yearsAgo = (y: number) => {
  const t = todayBkk();
  return `${Number(t.slice(0, 4)) - y}${t.slice(4)}`;
};
const beYear = (day: string) => Number(day.slice(0, 4)) + 543;

type Filter = 'all' | 'new' | 'inactive';

/** หน้า "ภาพรวม": นักกีฬาในระบบ · นักกีฬาใหม่ · แยกกีฬา · รายชื่อ · ไม่ได้แข่งเกิน 3 ปี · (ท้ายหน้า) ผู้เข้าชมเว็บและบัญชี */
export function Dashboard() {
  const { data, loading, error, reload } = useLoad(() => admin.athletes(), []);
  return (
    <div className="stack-lg">
      <h1 className="page-title">ภาพรวม</h1>
      {loading ? <Spinner /> : error || !data ? <ErrorBox onRetry={reload}>{error ?? 'โหลดข้อมูลไม่ได้'}</ErrorBox> : <Athletes data={data} />}
      <SiteStats />
    </div>
  );
}

function Athletes({ data }: { data: AthleteData }) {
  const thisYear = beYear(todayBkk());
  const years = useMemo(() => {
    const ys = new Set<number>([thisYear]);
    for (const e of data.events) ys.add(beYear(e.day));
    return [...ys].sort((a, b) => b - a);
  }, [data.events, thisYear]);
  const [year, setYear] = useState(thisYear);
  const [filter, setFilter] = useState<Filter>('all');
  const [sport, setSport] = useState('');
  const [q, setQ] = useState('');
  const [shown, setShown] = useState(50);
  const [allEvents, setAllEvents] = useState(false);

  const cutoff = yearsAgo(3);
  const ys = String(year - 543);
  const isNew = (a: Athlete, sp?: string) => (sp ? a.sports[sp]?.first : a.first)?.startsWith(ys) ?? false;
  const isInactive = (a: Athlete, sp?: string) => ((sp ? a.sports[sp]?.last : a.last) ?? '9') < cutoff;
  const list = data.athletes;
  const sports = useMemo(() => {
    const m = new Map<string, { total: number; fresh: number; idle: number }>();
    for (const a of list)
      for (const sp of Object.keys(a.sports)) {
        const x = m.get(sp) ?? { total: 0, fresh: 0, idle: 0 };
        x.total++;
        if (isNew(a, sp)) x.fresh++;
        if (isInactive(a, sp)) x.idle++;
        m.set(sp, x);
      }
    return [...m].sort((a, b) => b[1].total - a[1].total);
  }, [list, ys, cutoff]); // eslint-disable-line react-hooks/exhaustive-deps

  const total = list.length;
  const fresh = list.filter((a) => isNew(a)).length;
  const competedThisYear = list.filter((a) => a.last.startsWith(ys)).length;
  const idle = list.filter((a) => isInactive(a)).length;

  const rows = useMemo(() => {
    const k = q.trim().toLowerCase().replace(/\s+/g, '');
    return list
      .filter((a) => (filter === 'new' ? isNew(a, sport || undefined) : filter === 'inactive' ? isInactive(a, sport || undefined) : true))
      .filter((a) => !sport || a.sports[sport])
      .filter((a) => !k || `${a.name}${a.school}`.toLowerCase().replace(/\s+/g, '').includes(k))
      .sort((a, b) => (filter === 'inactive' ? a.last.localeCompare(b.last) : b.last.localeCompare(a.last)) || thaiCollator.compare(a.name, b.name));
  }, [list, filter, sport, q, ys, cutoff]); // eslint-disable-line react-hooks/exhaustive-deps

  const events = (allEvents ? data.events : data.events.filter((e) => beYear(e.day) === year)).slice().reverse();
  const showList = (f: Filter) => {
    setFilter(f);
    setShown(50);
    document.getElementById('athlete-list')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  function downloadCsv() {
    const esc = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
    const head = ['ชื่อ', 'โรงเรียน/สถาบัน', 'รุ่นล่าสุด', 'กีฬา', 'แข่งครั้งแรก', 'แข่งล่าสุด', 'จำนวนงาน'];
    const body = rows.map((a) => [a.name, a.school, a.divisions.join(', '), Object.keys(a.sports).join(', '), a.first, a.last, a.event_count].map(esc).join(','));
    const blob = new Blob(['\ufeff' + [head.map(esc).join(','), ...body].join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `นักกีฬา-${filter}-${year}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  if (!total)
    return <Empty>ยังไม่มีนักกีฬาที่ชำระเงินแล้ว ข้อมูลจะขึ้นเมื่อมีผู้เข้าแข่งขันที่ยืนยันการชำระเงิน</Empty>;

  return (
    <div className="stack-lg">
      <div className="dash-toolbar">
        <p className="muted small">
          นักกีฬา 1 คน = ชื่อ-นามสกุลเดียวกัน (ไม่สนคำนำหน้า ย้ายโรงเรียนยังนับคนเดิม) · นับเฉพาะผู้ที่ชำระเงินแล้ว · วันที่ = วันแข่ง
        </p>
        <label className="dash-year">
          <span>ปี พ.ศ.</span>
          <select className="input input-sm" value={year} onChange={(x) => setYear(Number(x.target.value))}>
            {years.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
        </label>
      </div>

      <ul className="kpi-row">
        <li className="kpi">
          <button type="button" className="kpi-btn" onClick={() => showList('all')}>
            <span className="kpi-label">นักกีฬาในระบบ</span>
            <strong className="kpi-value">{n(total)}</strong>
            <span className="kpi-sub">{n(sports.length)} ประเภทกีฬา · {n(data.events.length)} งาน</span>
          </button>
        </li>
        <li className="kpi">
          <button type="button" className="kpi-btn" onClick={() => showList('new')}>
            <span className="kpi-label">นักกีฬาใหม่ ปี {year}</span>
            <strong className="kpi-value">+{n(fresh)}</strong>
            <span className="kpi-sub">แข่งครั้งแรกในปีนี้ · ดูรายชื่อ →</span>
          </button>
        </li>
        <li className="kpi">
          <div className="kpi-btn">
            <span className="kpi-label">แข่งในปี {year}</span>
            <strong className="kpi-value">{n(competedThisYear)}</strong>
            <span className="kpi-sub">นักกีฬาที่แข่งล่าสุดในปีนี้</span>
          </div>
        </li>
        <li className="kpi">
          <button type="button" className="kpi-btn" onClick={() => showList('inactive')}>
            <span className="kpi-label">ไม่ได้แข่งเกิน 3 ปี</span>
            <strong className="kpi-value">{n(idle)}</strong>
            <span className="kpi-sub">แข่งล่าสุดก่อน {thaiDate(cutoff, 'short')} · ดูรายชื่อ →</span>
          </button>
        </li>
      </ul>

      <div className="dash-grid">
        <section className="card stack">
          <h2>แยกตามประเภทกีฬา</h2>
          <p className="muted small">คนหนึ่งเล่นได้หลายกีฬา · "ใหม่" = เล่นกีฬานั้นครั้งแรกในปี {year}</p>
          <div className="table-wrap">
            <table className="table dash-table sport-table">
              <thead>
                <tr>
                  <th>กีฬา</th>
                  <th className="num">นักกีฬา</th>
                  <th className="num">ใหม่ {year}</th>
                  <th className="num">ไม่ได้แข่ง &gt;3 ปี</th>
                </tr>
              </thead>
              <tbody>
                {sports.map(([sp, x]) => (
                  <tr key={sp} className="clickable" onClick={() => (setSport(sp), showList('all'))} title={`ดูรายชื่อนักกีฬา${sp}`}>
                    <td>
                      <strong>{sp}</strong>
                      <span className="hbar-track sport-bar" aria-hidden>
                        <span className="hbar-fill" style={{ width: `${(x.total / (sports[0][1].total || 1)) * 100}%` }} />
                      </span>
                    </td>
                    <td className="num">{n(x.total)}</td>
                    <td className="num">{x.fresh ? <strong className="text-primary">+{n(x.fresh)}</strong> : '–'}</td>
                    <td className="num">{x.idle ? n(x.idle) : '–'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="card stack">
          <div className="card-head">
            <h2>นักกีฬาใหม่รายงาน</h2>
            <label className="check small">
              <input type="checkbox" checked={allEvents} onChange={(x) => setAllEvents(x.target.checked)} />
              <span>ทุกปี</span>
            </label>
          </div>
          <p className="muted small">"ใหม่" = งานนี้เป็นงานแรกที่แข่งกับเรา</p>
          {events.length ? (
            <div className="table-wrap">
              <table className="table dash-table">
                <thead>
                  <tr>
                    <th>งาน</th>
                    <th className="num">นักกีฬา</th>
                    <th className="num">ใหม่</th>
                  </tr>
                </thead>
                <tbody>
                  {events.map((e) => (
                    <tr key={e.id}>
                      <td>
                        <Link to={`/admin/events/${e.id}`}>{e.name}</Link>
                        <div className="muted small">{thaiDate(e.day, 'short')}</div>
                      </td>
                      <td className="num">{n(e.athletes)}</td>
                      <td className="num">
                        <strong className="text-primary">+{n(e.new)}</strong>
                        <div className="muted small">{e.athletes ? Math.round((e.new / e.athletes) * 100) : 0}%</div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="muted">ไม่มีงานที่มีผู้ชำระเงินในปี {year}</p>
          )}
        </section>
      </div>

      <section className="card stack" id="athlete-list">
        <div className="card-head">
          <h2>รายชื่อนักกีฬา</h2>
          <button type="button" className="btn btn-sm btn-ghost" onClick={downloadCsv} disabled={!rows.length}>
            ดาวน์โหลด CSV ({n(rows.length)})
          </button>
        </div>
        <div className="athlete-filters">
          <div className="seg" role="tablist" aria-label="กรองนักกีฬา">
            {(
              [
                ['all', 'ทั้งหมด'],
                ['new', `ใหม่ปี ${year}`],
                ['inactive', 'ไม่ได้แข่งเกิน 3 ปี'],
              ] as const
            ).map(([k, label]) => (
              <button key={k} type="button" role="tab" aria-selected={filter === k} className={filter === k ? 'on' : ''} onClick={() => (setFilter(k), setShown(50))}>
                {label}
              </button>
            ))}
          </div>
          <select className="input input-sm" value={sport} onChange={(x) => (setSport(x.target.value), setShown(50))} aria-label="กีฬา">
            <option value="">ทุกกีฬา</option>
            {sports.map(([sp]) => (
              <option key={sp} value={sp}>
                {sp}
              </option>
            ))}
          </select>
          <input className="input input-sm grow" type="search" placeholder="ค้นชื่อหรือโรงเรียน" value={q} onChange={(x) => (setQ(x.target.value), setShown(50))} />
        </div>
        {rows.length ? (
          <>
            <div className="table-wrap">
              <table className="table athlete-table">
                <thead>
                  <tr>
                    <th>ชื่อ</th>
                    <th>โรงเรียน/สถาบัน</th>
                    <th>รุ่น (ล่าสุด)</th>
                    <th>แข่งครั้งแรก</th>
                    <th>แข่งล่าสุด</th>
                    <th className="num">งาน</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.slice(0, shown).map((a) => (
                    <tr key={`${a.name}|${a.first}|${a.first_event}`}>
                      <td>
                        <strong>{a.name}</strong>
                        {isNew(a) && <span className="tag tag-new">ใหม่</span>}
                      </td>
                      <td>{a.school || <span className="muted">–</span>}</td>
                      <td className="small">{a.divisions.join(', ')}</td>
                      <td className="small">{thaiDate(a.first, 'short')}</td>
                      <td className={`small ${isInactive(a) ? 'text-error' : ''}`}>{thaiDate(a.last, 'short')}</td>
                      <td className="num">{a.event_count}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {rows.length > shown && (
              <button type="button" className="btn btn-sm self-start" onClick={() => setShown((x) => x + 100)}>
                แสดงเพิ่ม (เหลือ {n(rows.length - shown)} คน)
              </button>
            )}
          </>
        ) : (
          <p className="muted">ไม่พบนักกีฬาตามที่เลือก</p>
        )}
      </section>
    </div>
  );
}

/** ผู้เข้าชมเว็บและบัญชีผู้สมัคร (ข้อมูลรอง อยู่ท้ายหน้าภาพรวม) */
function SiteStats() {
  const { data, loading, error, reload } = useLoad(() => admin.stats(), []);
  if (loading) return <Spinner />;
  if (error || !data) return <ErrorBox onRetry={reload}>{error ?? 'โหลดสถิติไม่ได้'}</ErrorBox>;
  const { visitors: v, accounts: a } = data;
  return (
    <section className="stack">
      <h2 className="dash-section-title">เว็บไซต์และบัญชีผู้สมัคร</h2>
      <ul className="kpi-row">
        <li className="kpi">
          <span className="kpi-label">ผู้เข้าชมวันนี้</span>
          <strong className="kpi-value">{n(v.today)}</strong>
          <span className="kpi-sub">
            7 วัน {n(v.d7)} · 30 วัน {n(v.d30)}
          </span>
        </li>
        <li className="kpi">
          <span className="kpi-label">บัญชีผู้สมัคร</span>
          <strong className="kpi-value">{n(a.total)}</strong>
          <span className="kpi-sub">
            เข้าใช้วันนี้ {n(a.today)} · 30 วัน {n(a.active30)} · ใหม่ {n(a.new30)}
          </span>
        </li>
        <li className="kpi">
          <span className="kpi-label">รายชื่อในบัญชีทั้งหมด</span>
          <strong className="kpi-value">{n(data.people)}</strong>
          <span className="kpi-sub">คนที่ผู้สมัครบันทึกไว้ (รวมที่ยังไม่เคยแข่ง)</span>
        </li>
      </ul>
      <VisitorChart days={v.days} since={v.since} />
    </section>
  );
}

/** หน้า "งาน": สร้างงาน · รายการงาน · ข้อมูลรายงานแยกรุ่น */
export function EventsAdmin() {
  const nav = useNavigate();
  const { data, loading, error, reload } = useLoad(() => admin.events(), []);
  const stats = useLoad(() => admin.stats(), []);
  const [name, setName] = useState('');
  const [err, setErr] = useState('');

  async function create(e: FormEvent) {
    e.preventDefault();
    setErr('');
    try {
      const r = await admin.createEvent(name);
      nav(`/admin/events/${r.id}`);
    } catch (ex) {
      setErr((ex as Error).message);
    }
  }

  return (
    <div className="stack-lg">
      <h1 className="page-title">งานแข่งขัน</h1>
      <form className="card row-wrap" onSubmit={create}>
        <input className="input grow" placeholder="ชื่องานใหม่ เช่น BKK Open ครั้งที่ 2" value={name} onChange={(e) => setName(e.target.value)} />
        <button className="btn btn-primary" disabled={!name.trim()}>
          + สร้างงาน
        </button>
        <ErrorBox>{err}</ErrorBox>
      </form>
      {loading ? (
        <Spinner />
      ) : error ? (
        <ErrorBox onRetry={reload}>{error}</ErrorBox>
      ) : data?.length ? (
        <div className="table-wrap card flush">
          <table className="table">
            <thead>
              <tr>
                <th>งาน</th>
                <th>สถานะ</th>
                <th className="num">ใบสมัคร</th>
                <th className="num">ผู้เข้าแข่งขัน</th>
                <th className="num">รอตรวจสลิป</th>
                <th className="num">ยอดที่ยืนยันแล้ว</th>
              </tr>
            </thead>
            <tbody>
              {data.map((e) => (
                <tr key={e.id} className="clickable" onClick={() => nav(`/admin/events/${e.id}`)}>
                  <td>
                    <Link to={`/admin/events/${e.id}`}>
                      <strong>{e.name}</strong>
                    </Link>
                    {e.pinned ? <span className="tag">ปักหมุด</span> : null}
                    <div className="muted small">{thaiDate(e.event_date, 'short') || 'ยังไม่กำหนดวัน'}</div>
                  </td>
                  <td>
                    <span className={`badge badge-ev-${e.status}`}>{STATUS[e.status]}</span>
                    {e.status === 'published' && e.reg_closed ? <div className="muted small">ปิดรับสมัคร</div> : null}
                  </td>
                  <td className="num">{e.reg_count}</td>
                  <td className="num">
                    {e.participant_count}
                    {e.capacity !== null && <span className="muted small"> / {e.capacity}</span>}
                  </td>
                  <td className="num">{e.pending_count ? <span className="nav-count">{e.pending_count}</span> : '–'}</td>
                  <td className="num">{baht(e.paid_total)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <Empty>ยังไม่มีงาน สร้างงานแรกด้านบนได้เลย</Empty>
      )}
      {stats.data && stats.data.events.length > 0 && <EventBreakdown events={stats.data.events} />}
    </div>
  );
}

/** ผู้เข้าชมรายวัน 30 วัน: แท่งเดียวสีเดียว ชี้ดูตัวเลขได้ทุกแท่ง */
function VisitorChart({ days, since }: { days: AdminStats['visitors']['days']; since: string | null }) {
  const max = Math.max(1, ...days.map((d) => d.visitors));
  const top = max <= 4 ? max : Math.ceil(max / 5) * 5;
  const short = (day: string) => new Intl.DateTimeFormat('th-TH', { day: 'numeric', month: 'short', timeZone: 'Asia/Bangkok' }).format(new Date(day + 'T00:00:00+07:00'));
  return (
    <section className="card stack">
      <h2>ผู้เข้าชมรายวัน (30 วันล่าสุด)</h2>
      <p className="muted small">นับคนไม่ซ้ำภายในวัน ไม่รวมหน้าแอดมินและบอท{since && ` · เริ่มนับ ${thaiDate(since, 'short')}`}</p>
      <div className="vchart" role="img" aria-label={`ผู้เข้าชมสูงสุด ${max} คนต่อวัน ใน 30 วันล่าสุด`}>
        <span className="vchart-top">{top}</span>
        <div className="vchart-plot">
          {days.map((d) => (
            <div key={d.day} className="vbar" tabIndex={0}>
              <span className="vbar-fill" style={{ height: `${(d.visitors / top) * 100}%` }} />
              <span className="vbar-tip" role="tooltip">
                <strong>{short(d.day)}</strong>
                {d.visitors} คน · เปิด {d.visits} ครั้ง
              </span>
            </div>
          ))}
        </div>
        <div className="vchart-axis">
          <span>{short(days[0].day)}</span>
          <span>วันนี้</span>
        </div>
      </div>
      <details className="fold-inline">
        <summary>ดูเป็นตาราง</summary>
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>วันที่</th>
                <th className="num">ผู้เข้าชม</th>
                <th className="num">เปิดเว็บ (ครั้ง)</th>
              </tr>
            </thead>
            <tbody>
              {[...days].reverse().map((d) => (
                <tr key={d.day}>
                  <td>{thaiDate(d.day, 'short')}</td>
                  <td className="num">{d.visitors}</td>
                  <td className="num">{d.visits}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </section>
  );
}

const EV_STATUS = { draft: 'ร่าง', published: 'เผยแพร่', finished: 'จบแล้ว' } as const;

/** รายละเอียดรายงาน: กีฬา → รุ่น พร้อมจำนวนตามสถานะ และที่นั่ง */
function EventBreakdown({ events }: { events: AdminStats['events'] }) {
  const [id, setId] = useState(events[0]?.id ?? 0);
  const e = events.find((x) => x.id === id);
  if (!e) return null;
  const sports = [...new Set(e.divisions.map((d) => d.sport.trim() || 'ไม่ระบุกีฬา'))];
  const sum = (k: 'paid' | 'review' | 'awaiting') => e.divisions.reduce((s, d) => s + d[k], 0);
  return (
    <section className="card stack">
      <div className="card-head">
        <h2>ข้อมูลรายงาน</h2>
        <select className="input input-sm dash-select" value={id} onChange={(x) => setId(Number(x.target.value))} aria-label="เลือกงาน">
          {events.map((x) => (
            <option key={x.id} value={x.id}>
              {x.name} ({EV_STATUS[x.status]})
            </option>
          ))}
        </select>
      </div>
      <ul className="dash-facts">
        <li>
          <span>วันแข่ง</span>
          <strong>{thaiDate(e.event_date, 'short') || 'ยังไม่กำหนด'}</strong>
        </li>
        <li>
          <span>ใบสมัคร</span>
          <strong>{n(e.regs)}</strong>
        </li>
        <li>
          <span>บัญชีที่สมัคร</span>
          <strong>{n(e.accounts)}</strong>
        </li>
        <li>
          <span>โรงเรียน</span>
          <strong>{n(e.schools)}</strong>
        </li>
        <li>
          <span>ผู้เข้าแข่งขัน (ชำระแล้ว)</span>
          <strong>
            {n(sum('paid'))}
            {e.capacity !== null && <small className="muted"> / {n(e.capacity)}</small>}
          </strong>
        </li>
        <li>
          <span>ยอดที่ยืนยันแล้ว</span>
          <strong>{baht(e.paid_total)}</strong>
        </li>
      </ul>
      {e.divisions.length ? (
        <div className="table-wrap">
          <table className="table dash-table">
            <thead>
              <tr>
                <th>กีฬา / รุ่น</th>
                <th className="num">ชำระแล้ว</th>
                <th className="num">รอตรวจสลิป</th>
                <th className="num">รอจ่าย</th>
                <th className="num">ที่นั่ง</th>
              </tr>
            </thead>
            {sports.map((sp) => {
              const list = e.divisions.filter((d) => (d.sport.trim() || 'ไม่ระบุกีฬา') === sp);
              return (
                <tbody key={sp}>
                  <tr className="group-row">
                    <th colSpan={5}>
                      {sp} <span className="muted small">· {list.length} รุ่น</span>
                    </th>
                  </tr>
                  {list.map((d) => {
                    const taken = d.team_size > 1 ? d.teams : d.paid + d.review + d.awaiting;
                    return (
                      <tr key={d.id}>
                        <td>
                          {divisionLabel(d)}
                          {d.team_size > 1 && <span className="tag">{d.team_size === 2 ? 'คู่' : `ทีม ${d.team_size}`}</span>}
                        </td>
                        <td className="num">
                          <strong>{d.paid}</strong>
                        </td>
                        <td className="num">{d.review || '–'}</td>
                        <td className="num">{d.awaiting || '–'}</td>
                        <td className="num">
                          {taken}
                          {d.team_size > 1 ? ' ทีม' : ''}
                          {d.capacity !== null && <span className="muted"> / {d.capacity}</span>}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              );
            })}
          </table>
        </div>
      ) : (
        <p className="muted">งานนี้ยังไม่มีรุ่น</p>
      )}
      <Link to={`/admin/events/${e.id}`} className="link-more">
        จัดการงานนี้ →
      </Link>
    </section>
  );
}
