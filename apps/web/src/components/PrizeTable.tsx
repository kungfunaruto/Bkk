import type { ReactNode } from 'react';
import { cellKey, hasCell, itemKind, money, sportRuns, type ItemKind, type PrizeCell, type PrizeGroup, type Prizes } from '../lib/prizes';

/** ไอคอนของรางวัล: ถ้วย (ทอง) · เหรียญทอง/เงิน/ทองแดง · เกียรติบัตร */
export function PrizeIcon({ kind }: { kind: ItemKind }) {
  if (!kind) return null;
  if (kind === 'cert')
    return (
      <svg className="prize-ico is-cert" viewBox="0 0 24 24" aria-hidden>
        <path d="M4 5h16v11H4zM8 9h8M8 12h5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        <circle cx="16.5" cy="16.5" r="2.5" fill="currentColor" />
      </svg>
    );
  if (kind === 'trophy')
    return (
      <svg className="prize-ico is-gold" viewBox="0 0 24 24" aria-hidden>
        <path d="M7 3h10v6a5 5 0 0 1-10 0V3Z" fill="currentColor" />
        <path d="M7 5H4v1.5A3.5 3.5 0 0 0 7.5 10M17 5h3v1.5A3.5 3.5 0 0 1 16.5 10" fill="none" stroke="currentColor" strokeWidth="1.8" />
        <path d="M10.5 14h3v3h-3zM7.5 20.5h9V18h-9z" fill="currentColor" />
      </svg>
    );
  return (
    <svg className={`prize-ico is-${kind}`} viewBox="0 0 24 24" aria-hidden>
      <path d="M7 2h4l2 6H9zM17 2h-4l-2 6h4z" fill="currentColor" opacity=".55" />
      <circle cx="12" cy="15" r="6.5" fill="currentColor" />
      <circle cx="12" cy="15" r="4" fill="none" stroke="#fff" strokeOpacity=".7" strokeWidth="1.3" />
    </svg>
  );
}

function Cell({ c }: { c: PrizeCell | undefined }) {
  if (!hasCell(c)) return <span className="prize-empty">–</span>;
  return (
    <span className="prize-cell">
      {c.amount !== null && <strong className="prize-amt">{money(c.amount)}</strong>}
      {c.item && (
        <span className="prize-item">
          <PrizeIcon kind={itemKind(c.item)} />
          <span>{c.item}</span>
        </span>
      )}
    </span>
  );
}

/**
 * ตารางเงินรางวัลฝั่งผู้สมัคร
 * จอกว้าง: ตารางตาม layout ที่ผู้จัดเลือก · มือถือ: การ์ดทีละรุ่น (อ่านง่ายไม่ต้องเลื่อนข้าง)
 * highlight = รุ่นที่ผู้สมัครเลือก (ทำแถบสีให้เห็นชัด)
 */
export function PrizeTable({ p, highlight }: { p: Prizes; highlight?: number[] }) {
  const hl = (g: PrizeGroup) => !!highlight?.length && g.division_ids.some((id) => highlight.includes(id));
  const runs = sportRuns(p.groups);
  const showSports = runs.some((r) => r.sport);
  // อันดับที่ไม่มีรางวัลเลยในทุกกลุ่ม ไม่ต้องแสดง
  const places = p.places.filter((pl) => p.groups.some((g) => hasCell(p.cells[cellKey(pl.id, g.id)])));

  let table: ReactNode;
  if (p.layout === 'places-down') {
    table = (
      <table className="prize-table is-down">
        <thead>
          {showSports && (
            <tr className="prize-sport-row">
              <th rowSpan={2} className="prize-corner">
                อันดับ
              </th>
              {runs.map((r, i) => (
                <th key={i} colSpan={r.groups.length} className="prize-sport">
                  {r.sport}
                </th>
              ))}
            </tr>
          )}
          <tr>
            {!showSports && <th className="prize-corner">อันดับ</th>}
            {p.groups.map((g) => (
              <th key={g.id} className={`prize-group ${hl(g) ? 'is-hl' : ''}`}>
                {g.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {places.map((pl, i) => (
            <tr key={pl.id} className={i === 0 ? 'is-first' : ''}>
              <th scope="row" className="prize-place">
                {pl.label}
              </th>
              {p.groups.map((g) => (
                <td key={g.id} className={hl(g) ? 'is-hl' : ''}>
                  <Cell c={p.cells[cellKey(pl.id, g.id)]} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    );
  } else {
    table = (
      <table className="prize-table is-across">
        <thead>
          <tr>
            <th className="prize-corner">รุ่น</th>
            {places.map((pl, i) => (
              <th key={pl.id} className={`prize-place-head ${i === 0 ? 'is-first' : ''}`}>
                {pl.label}
              </th>
            ))}
          </tr>
        </thead>
        {runs.map((r, ri) => (
          <tbody key={ri}>
            {showSports && (
              <tr className="prize-sport-band">
                <th colSpan={places.length + 1}>{r.sport || 'รุ่นอื่น ๆ'}</th>
              </tr>
            )}
            {r.groups.map((g) => (
              <tr key={g.id} className={hl(g) ? 'is-hl' : ''}>
                <th scope="row" className="prize-group">
                  {g.label}
                </th>
                {places.map((pl, i) => (
                  <td key={pl.id} className={i === 0 ? 'is-first' : ''}>
                    <Cell c={p.cells[cellKey(pl.id, g.id)]} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        ))}
      </table>
    );
  }

  return (
    <div className="prizes">
      <div className="prize-wide table-wrap">{table}</div>
      <div className="prize-cards">
        {p.groups.map((g) => {
          const rows = places.filter((pl) => hasCell(p.cells[cellKey(pl.id, g.id)]));
          if (!rows.length) return null;
          return (
            <section key={g.id} className={`prize-card ${hl(g) ? 'is-hl' : ''}`}>
              <header>
                {g.sport && <span className="prize-card-sport">{g.sport}</span>}
                <strong>{g.label}</strong>
              </header>
              <dl>
                {rows.map((pl, i) => (
                  <div key={pl.id} className={i === 0 ? 'is-first' : ''}>
                    <dt>{pl.label}</dt>
                    <dd>
                      <Cell c={p.cells[cellKey(pl.id, g.id)]} />
                    </dd>
                  </div>
                ))}
              </dl>
            </section>
          );
        })}
      </div>
      <p className="muted small prize-unit">จำนวนเงินเป็นบาท</p>
      {p.notes.trim() && (
        <div className="prize-notes">
          {p.notes
            .split('\n')
            .filter((l) => l.trim())
            .map((l, i) => (
              <p key={i}>{l}</p>
            ))}
        </div>
      )}
    </div>
  );
}
