import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import type { CertEntry, CertEvent, CertPage } from '../api';
import { isTemplateReady } from '../lib/doc';
import { docData } from '../lib/docdata';
import { divisionLabel, thaiDateRange } from '../lib/format';
import { DocButton } from './shared';
import { Empty, ErrorBox } from './ui';

/**
 * ค้นหาและดาวน์โหลด/พิมพ์เกียรติบัตร (หน้าละ 10 รายการ)
 * ใช้ทั้งในหน้างาน (ค้นเฉพาะงานนั้น) และหน้า "ค้นหาเกียรติบัตร" (ค้นทุกงาน)
 */
export function CertSearch({
  search,
  eventOf,
  showEvent = false,
  autoFocus = false,
}: {
  search: (q: string, page: number) => Promise<CertPage & { events?: Record<number, CertEvent> }>;
  /** ข้อมูลงานของผลลัพธ์แต่ละรายการ (ในหน้างานคืนงานเดียวกันเสมอ) */
  eventOf: (item: CertEntry, events?: Record<number, CertEvent>) => CertEvent | undefined;
  /** แสดงชื่องานในผลลัพธ์ (หน้าค้นหาทุกงาน) */
  showEvent?: boolean;
  autoFocus?: boolean;
}) {
  const [q, setQ] = useState('');
  const [res, setRes] = useState<(CertPage & { events?: Record<number, CertEvent> }) | null>(null);
  const [asked, setAsked] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  async function go(query: string, page: number) {
    setErr('');
    setBusy(true);
    try {
      setRes(await search(query, page));
      setAsked(query);
    } catch (ex) {
      setErr((ex as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const submit = (e: FormEvent) => {
    e.preventDefault();
    go(q.trim(), 1);
  };
  const pages = res ? Math.max(1, Math.ceil(res.total / res.per_page)) : 1;

  return (
    <div className="cert-box">
      <form className="cert-form" onSubmit={submit} role="search">
        <input
          className="input"
          placeholder="พิมพ์ชื่อ นามสกุล หรือโรงเรียน"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          aria-label="ชื่อที่ต้องการค้นหา"
          autoFocus={autoFocus}
        />
        <button className="btn btn-primary" disabled={busy || q.trim().length < 2}>
          {busy ? 'กำลังค้นหา…' : 'ค้นหา'}
        </button>
      </form>
      <ErrorBox>{err}</ErrorBox>
      {res && !res.items.length && <Empty>ไม่พบชื่อ "{asked}" ลองพิมพ์แค่ชื่อจริง หรือติดต่อผู้จัด</Empty>}
      {res && res.items.length > 0 && (
        <>
          <p className="cert-count muted small">
            พบ {res.total.toLocaleString('th-TH')}
            {res.more ? '+' : ''} รายการ{res.more && ' (แสดง 300 รายการแรก พิมพ์ชื่อให้ละเอียดขึ้นเพื่อค้นให้ตรง)'}
          </p>
          <ul className="cert-results">
            {res.items.map((p) => {
              const ev = eventOf(p, res.events);
              if (!ev) return null;
              const coach = p.kind === 'coach';
              const tpl = coach ? ev.coach_cert_template : ev.cert_template;
              const data = docData(p, ev, { coach });
              const file = `เกียรติบัตร ${p.name}${p.division_name ? ` ${p.division_name}` : ''}`;
              return (
                <li key={`${p.kind}${p.id}`}>
                  <div className="cert-who">
                    <strong>{p.name}</strong>
                    <span className="muted small">
                      {[p.school, coach ? 'ครูผู้ฝึกสอน' : divisionLabel({ name: p.division_name, sport: p.sport }), data.award].filter(Boolean).join(' · ')}
                    </span>
                    {showEvent && (
                      <span className="cert-event small">
                        <Link to={`/events/${ev.slug}`}>{ev.name}</Link>
                        {ev.event_date && <> · {thaiDateRange(ev.event_date, ev.event_end_date)}</>}
                      </span>
                    )}
                  </div>
                  {isTemplateReady(tpl) ? (
                    <div className="cert-actions">
                      <DocButton template={tpl} items={[data]} filename={file} label="ดาวน์โหลด" className="btn btn-sm btn-primary" />
                      <DocButton template={tpl} items={[data]} filename={file} label="พิมพ์" className="btn btn-sm" open />
                    </div>
                  ) : (
                    <span className="muted small">ยังไม่มีแบบเกียรติบัตร</span>
                  )}
                </li>
              );
            })}
          </ul>
          {pages > 1 && (
            <nav className="pager" aria-label="หน้าผลการค้นหา">
              <button className="btn btn-sm" disabled={busy || res.page <= 1} onClick={() => go(asked, res.page - 1)}>
                ← ก่อนหน้า
              </button>
              <span className="muted small">
                หน้า {res.page} / {pages}
              </span>
              <button className="btn btn-sm" disabled={busy || res.page >= pages} onClick={() => go(asked, res.page + 1)}>
                ถัดไป →
              </button>
            </nav>
          )}
        </>
      )}
    </div>
  );
}
