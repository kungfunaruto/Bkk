import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, type Division } from '../../api';
import { useSite } from '../../components/context';
import { Empty, ErrorBox, Spinner, useLoad, useTitle } from '../../components/ui';
import { divisionLabel, thaiCollator, thaiDateTime } from '../../lib/format';

const stripPrefix = (n: string) => n.replace(/^(ด\.ช\.|ด\.ญ\.|นางสาว|นาย|นาง)/, '');
/** จำนวนกรอบรุ่นที่แสดงก่อนกด "ดูรุ่นทั้งหมด" (รวมกรอบ "ทุกรุ่น" และกรอบ "อีก N รุ่น") */
const COLLAPSED = 6;

interface Entry {
  key: string;
  division_id: number;
  names: string[];
  schools: string[];
}

const unit = (d?: Division) => (!d || d.team_size <= 1 ? 'คน' : d.team_size === 2 ? 'คู่' : 'ทีม');

export function ParticipantList() {
  const { slug = '' } = useParams();
  const { site } = useSite();
  const ev = useLoad(() => api.event(slug), [slug]);
  const published = !!ev.data?.list_published;
  // ยังไม่ถึงวันประกาศ ไม่ต้องขอรายชื่อ
  const list = useLoad(() => (published ? api.eventList(slug) : Promise.resolve([])), [slug, published]);
  useTitle(ev.data ? `รายชื่อผู้มีสิทธิ์เข้าแข่งขัน ${ev.data.name}` : 'รายชื่อผู้มีสิทธิ์เข้าแข่งขัน', site.site_name);
  const [div, setDiv] = useState<number | 'all'>('all');
  const [expanded, setExpanded] = useState(false);
  const [q, setQ] = useState('');

  // รวมสมาชิกทีมเดียวกันเป็น 1 รายการ
  const entries = useMemo(() => {
    const map = new Map<string, Entry>();
    for (const p of list.data ?? []) {
      const key = p.team ? `t${p.team}` : `p${p.id}`;
      const en = map.get(key) ?? { key, division_id: p.division_id, names: [], schools: [] };
      en.names.push(p.name);
      if (p.school && !en.schools.includes(p.school)) en.schools.push(p.school);
      map.set(key, en);
    }
    return [...map.values()];
  }, [list.data]);

  const e = ev.data;
  const divisions = e?.divisions ?? [];
  const divById = useMemo(() => new Map(divisions.map((d) => [d.id, d])), [divisions]);
  const countIn = (id: number) => entries.filter((en) => en.division_id === id).length;

  // จัดกลุ่มตามรุ่น (ตามลำดับรุ่นที่ผู้จัดตั้ง) แล้วเรียงชื่อในแต่ละรุ่น
  const groups = useMemo(() => {
    const s = q.trim().toLowerCase();
    const match = (en: Entry) => !s || en.names.some((n) => n.toLowerCase().includes(s)) || en.schools.some((x) => x.toLowerCase().includes(s));
    return divisions
      .filter((d) => div === 'all' || d.id === div)
      .map((d) => ({
        d,
        rows: entries
          .filter((en) => en.division_id === d.id && match(en))
          .sort((a, b) => thaiCollator.compare(stripPrefix(a.names[0]), stripPrefix(b.names[0]))),
      }))
      .filter((g) => g.rows.length > 0);
  }, [entries, divisions, div, q]);

  if (ev.loading || (published && list.loading)) return <div className="container section"><Spinner /></div>;
  if (ev.error || list.error || !e)
    return (
      <div className="container section">
        <ErrorBox onRetry={() => { ev.reload(); list.reload(); }}>{ev.error ?? list.error}</ErrorBox>
      </div>
    );

  const crumbs = (
    <nav className="crumbs">
      <Link to={`/events/${e.slug}`}>{e.name}</Link> / <span>รายชื่อผู้มีสิทธิ์เข้าแข่งขัน</span>
    </nav>
  );
  if (!published)
    return (
      <div className="container section">
        {crumbs}
        <h1 className="page-title">รายชื่อผู้มีสิทธิ์เข้าแข่งขัน</h1>
        <Empty>
          {e.list_publish_at ? `จะประกาศรายชื่อ ${thaiDateTime(e.list_publish_at)}` : 'ยังไม่ประกาศรายชื่อ ติดตามวันประกาศได้ที่หน้างานแข่งขัน'}
          <br />
          <Link to="/check">ตรวจสอบสถานะใบสมัครของคุณ →</Link>
        </Empty>
      </div>
    );

  const people = (list.data ?? []).length;
  const options: { id: number | 'all'; label: string; count: string }[] = [
    { id: 'all', label: 'ทุกรุ่น', count: `${people} คน` },
    ...divisions.map((d) => ({ id: d.id, label: divisionLabel(d), count: `${countIn(d.id)} ${unit(d)}` })),
  ];
  const tooMany = options.length > COLLAPSED;
  const hidden = tooMany && !expanded ? options.length - (COLLAPSED - 1) : 0;
  // รุ่นที่เลือกอยู่ต้องมองเห็นเสมอ
  const selectedHidden = hidden > 0 && options.findIndex((o) => o.id === div) >= COLLAPSED - 1;
  const shown = hidden > 0 && !selectedHidden ? options.slice(0, COLLAPSED - 1) : options;

  return (
    <div className="container section">
      {crumbs}
      <h1 className="page-title">รายชื่อผู้มีสิทธิ์เข้าแข่งขัน</h1>
      <p className="muted">
        {people} คน · เฉพาะผู้ที่ชำระเงินเรียบร้อยแล้ว · ไม่พบชื่อของคุณ?{' '}
        <Link to="/check">ตรวจสอบสถานะใบสมัคร</Link>
      </p>

      <div className="div-picker" role="group" aria-label="เลือกรุ่น">
        {shown.map((o) => (
          <button
            type="button"
            key={o.id}
            aria-pressed={div === o.id}
            className={`div-opt ${div === o.id ? 'on' : ''}`}
            onClick={() => setDiv(o.id)}
          >
            <span className="div-opt-name">{o.label}</span>
            <span className="div-opt-count">{o.count}</span>
          </button>
        ))}
        {hidden > 0 && !selectedHidden && (
          <button type="button" className="div-opt div-opt-more" onClick={() => setExpanded(true)} aria-expanded={false}>
            <span className="div-opt-name">ดูรุ่นทั้งหมด</span>
            <span className="div-opt-count">อีก {hidden} รุ่น ▾</span>
          </button>
        )}
        {tooMany && expanded && (
          <button type="button" className="div-opt div-opt-more" onClick={() => setExpanded(false)} aria-expanded>
            <span className="div-opt-name">ย่อรายการรุ่น</span>
            <span className="div-opt-count">▴</span>
          </button>
        )}
      </div>

      <input className="input search" placeholder="ค้นหาชื่อ หรือโรงเรียน" aria-label="ค้นหาชื่อ หรือโรงเรียน" value={q} onChange={(x) => setQ(x.target.value)} />

      {groups.length ? (
        groups.map(({ d, rows }) => (
          <section key={d.id} className="list-group">
            <h2 className="list-group-title">
              {divisionLabel(d)} <span className="muted small">{rows.length} {unit(d)}</span>
            </h2>
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th className="num">#</th>
                    <th>ชื่อ</th>
                    <th>โรงเรียน/สังกัด</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((en, i) => {
                    const missing = divById.get(en.division_id)!.team_size - en.names.length;
                    return (
                      <tr key={en.key}>
                        <td className="num muted">{i + 1}</td>
                        <td>
                          {en.names.join(' & ')}
                          {missing > 0 && <span className="muted small"> (รอคู่)</span>}
                        </td>
                        <td>{en.schools.join(', ')}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        ))
      ) : (
        <Empty>{people ? 'ไม่พบชื่อที่ค้นหา' : 'ยังไม่มีรายชื่อ'}</Empty>
      )}
    </div>
  );
}
