import { useMemo, useState } from 'react';
import { admin, type AdminEvent, type AdminParticipant, type AdminRegistration } from '../../api';
import { Empty, ErrorBox, Spinner, StatusBadge, useLoad } from '../../components/ui';
import { divisionLabel, fullName, STATUS_LABEL, thaiCollator, type RegStatus } from '../../lib/format';
import { downloadBlob } from '../../lib/image';

interface Entry {
  key: string;
  division_id: number;
  team_code: string | null;
  members: { p: AdminParticipant; r: AdminRegistration }[];
  /** สถานะของรายการ (ทีม = สถานะใบสมัครของคนสร้างทีม) */
  status: RegStatus;
}

const csvCell = (v: unknown) => {
  const s = String(v ?? '');
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** ผู้เข้าแข่งขันแยกตามกีฬา → รุ่น (ทีมรวมเป็นรายการเดียว) */
export function Participants({ e }: { e: AdminEvent }) {
  const { data, loading, error, reload } = useLoad(() => admin.registrations(e.id), [e.id]);
  const [sport, setSport] = useState<string | 'all'>('all');
  const [onlyPaid, setOnlyPaid] = useState(false);
  const [q, setQ] = useState('');

  const sports = useMemo(() => [...new Set(e.divisions.map((d) => d.sport))], [e.divisions]);
  const entries = useMemo(() => {
    const map = new Map<string, Entry>();
    for (const r of data ?? []) {
      if (r.status === 'cancelled') continue;
      for (const p of r.participants) {
        const key = p.team_id ? `t${p.team_id}` : `p${p.id}`;
        const en = map.get(key) ?? { key, division_id: p.division_id, team_code: p.team_code, members: [], status: r.status };
        en.members.push({ p, r });
        map.set(key, en);
      }
    }
    // สมาชิกทีมเรียงตามลำดับสมัคร คนแรก = คนสร้างทีม
    for (const en of map.values()) {
      en.members.sort((a, b) => a.p.id - b.p.id);
      en.status = en.members[0].r.status;
    }
    return [...map.values()];
  }, [data]);

  const s = q.trim().toLowerCase();
  const visible = entries.filter(
    (en) =>
      (!onlyPaid || en.status === 'paid') &&
      (!s ||
        en.members.some(({ p, r }) => fullName(p).toLowerCase().includes(s) || p.school.toLowerCase().includes(s) || r.code.toLowerCase().includes(s)) ||
        (en.team_code ?? '').toLowerCase().includes(s)),
  );
  const people = (list: Entry[]) => list.reduce((n, en) => n + en.members.length, 0);
  const divs = e.divisions.filter((d) => sport === 'all' || d.sport === sport);

  function exportCsv() {
    const head = ['กีฬา', 'รุ่น', 'รหัสทีม', 'คำนำหน้า', 'ชื่อ', 'นามสกุล', 'โรงเรียน', 'สถานะ', 'รหัสใบสมัคร', 'ผู้ติดต่อ', 'เบอร์โทร'];
    const lines = [head.map(csvCell).join(',')];
    for (const d of divs)
      for (const en of visible.filter((x) => x.division_id === d.id))
        for (const { p, r } of en.members)
          lines.push(
            [d.sport, d.name, en.team_code ?? '', p.prefix, p.first_name, p.last_name, p.school, STATUS_LABEL[en.status], r.code, r.contact_name, r.contact_phone]
              .map(csvCell)
              .join(','),
          );
    const label = sport === 'all' ? 'ทุกกีฬา' : sport || 'อื่น ๆ';
    downloadBlob(new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' }), `ผู้เข้าแข่งขัน ${e.name} ${label}.csv`);
  }

  if (loading && !data) return <Spinner />;
  if (error) return <ErrorBox onRetry={reload}>{error}</ErrorBox>;

  return (
    <div className="stack-lg">
      <section className="card stack">
        <div className="card-head">
          <h2>ผู้เข้าแข่งขัน</h2>
          <button className="btn btn-sm" onClick={exportCsv} disabled={!visible.length}>
            ดาวน์โหลด Excel (CSV) {sport === 'all' ? 'ทุกกีฬา' : sport || 'อื่น ๆ'}
          </button>
        </div>
        {sports.length > 1 && (
          <div className="sport-tabs" role="group" aria-label="เลือกกีฬา">
            <button type="button" aria-pressed={sport === 'all'} className={`sport-tab ${sport === 'all' ? 'on' : ''}`} onClick={() => setSport('all')}>
              ทุกกีฬา <span className="count">{people(visible)}</span>
            </button>
            {sports.map((sp) => (
              <button type="button" key={sp} aria-pressed={sport === sp} className={`sport-tab ${sport === sp ? 'on' : ''}`} onClick={() => setSport(sp)}>
                {sp || 'อื่น ๆ'}{' '}
                <span className="count">{people(visible.filter((en) => e.divisions.find((d) => d.id === en.division_id)?.sport === sp))}</span>
              </button>
            ))}
          </div>
        )}
        <div className="filters">
          <input className="input" placeholder="ค้นหาชื่อ โรงเรียน รหัสใบสมัคร หรือรหัสทีม" aria-label="ค้นหา" value={q} onChange={(x) => setQ(x.target.value)} />
          <label className="check">
            <input type="checkbox" checked={onlyPaid} onChange={(x) => setOnlyPaid(x.target.checked)} />
            <span>เฉพาะที่ยืนยันการชำระแล้ว</span>
          </label>
        </div>
        <p className="muted small">ไม่รวมใบสมัครที่ยกเลิก · รุ่นทีมแสดงทีมละ 1 แถว และใช้สถานะของคนสร้างทีม (คนจ่ายค่าทีม)</p>
      </section>

      {divs.map((d) => {
        const list = visible
          .filter((en) => en.division_id === d.id)
          .sort((a, b) => thaiCollator.compare(a.members[0].p.first_name, b.members[0].p.first_name));
        const team = d.team_size > 1;
        return (
          <section key={d.id} className="card stack">
            <div className="card-head">
              <h3>
                {divisionLabel(d)}
                {team && <span className="tag">{d.team_size === 2 ? 'คู่' : `ทีม ${d.team_size}`}</span>}
              </h3>
              <span className="muted small">
                {team ? `${list.length} ทีม · ${people(list)} คน` : `${list.length} คน`}
                {d.capacity !== null && ` · รับ ${d.capacity}${team ? ' ทีม' : ''}`}
              </span>
            </div>
            {list.length ? (
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th className="num">#</th>
                      <th>{team ? 'ทีม' : 'ชื่อ'}</th>
                      <th>โรงเรียน</th>
                      <th>สถานะ</th>
                      <th>ใบสมัคร</th>
                    </tr>
                  </thead>
                  <tbody>
                    {list.map((en, i) => {
                      const missing = team ? d.team_size - en.members.length : 0;
                      return (
                        <tr key={en.key}>
                          <td className="num muted">{i + 1}</td>
                          <td>
                            {en.members.map(({ p }) => (
                              <div key={p.id}>{fullName(p)}</div>
                            ))}
                            {team && (
                              <div className="muted small">
                                รหัสทีม {en.team_code}
                                {missing > 0 && <span className="text-warn"> · รอคู่อีก {missing} คน</span>}
                              </div>
                            )}
                          </td>
                          <td>{[...new Set(en.members.map(({ p }) => p.school).filter(Boolean))].join(', ')}</td>
                          <td>
                            <StatusBadge status={en.status} />
                          </td>
                          <td className="small">{[...new Set(en.members.map(({ r }) => r.code))].join(', ')}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <Empty>{s || onlyPaid ? 'ไม่พบตามเงื่อนไขที่เลือก' : 'ยังไม่มีผู้สมัครในรุ่นนี้'}</Empty>
            )}
          </section>
        );
      })}
    </div>
  );
}
