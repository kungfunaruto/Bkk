import type { CSSProperties } from 'react';
import { FORMAT_ROW_LABEL, nb, type Block, type FormatItem } from '../content/rules';
import { CollinsTools, WordChecker } from './WordChecker';

const accentVar = (accent: string) => ({ '--accent-c': accent }) as CSSProperties;

/** แสดงเนื้อหากติกาทีละบล็อก (ย่อหน้า หัวข้อ รายการ การ์ด ตาราง หมายเหตุ รูปแบบการแข่งขัน ลิงก์) */
export function RuleBlock({ b, accent }: { b: Block; accent: string }) {
  switch (b.t) {
    case 'h':
      return (
        <h3 className="rb-h" style={accentVar(accent)}>
          {nb(b.text)}
        </h3>
      );
    case 'p':
      return <p className="rb-p">{nb(b.text)}</p>;
    case 'ul':
      return (
        <ul className="rb-ul" style={accentVar(accent)}>
          {b.items.map((i, n) => (
            <li key={n}>{nb(i)}</li>
          ))}
        </ul>
      );
    case 'ol':
      return (
        <ol className="rb-ol" style={accentVar(accent)}>
          {b.items.map((i, n) => (
            <li key={n}>
              <span className="rb-num">{n + 1}</span>
              <span>{nb(i)}</span>
            </li>
          ))}
        </ol>
      );
    case 'cards':
      return (
        <div className="rb-cards">
          {b.items.map((c, n) => (
            <div key={n} className="rb-card">
              {c.color && <span className="rb-swatch" style={{ background: c.color }} aria-hidden />}
              <div>
                <p className="rb-card-title">{nb(c.title)}</p>
                <p className="rb-card-text">{nb(c.text)}</p>
              </div>
            </div>
          ))}
        </div>
      );
    case 'table':
      return (
        <>
          <div className="rb-table-wrap">
            <table className="rb-table">
              <thead>
                <tr>
                  {b.head.map((x, n) => (
                    <th key={n}>{nb(x)}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {b.rows.map((r, i) => (
                  <tr key={i}>
                    {r.map((c, j) => (
                      <td key={j}>{nb(c)}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {/* มือถือ: แสดงตารางเป็นการ์ดทีละแถว */}
          <ul className="rb-table-cards">
            {b.rows.map((r, i) => (
              <li key={i}>
                <p className="rb-card-title">{nb(r[0])}</p>
                <dl>
                  {r.slice(1).map((c, j) => (
                    <div key={j}>
                      <dt>{nb(b.head[j + 1])}</dt>
                      <dd>{nb(c)}</dd>
                    </div>
                  ))}
                </dl>
              </li>
            ))}
          </ul>
        </>
      );
    case 'note':
      return <div className={`rb-note ${b.tone === 'warn' ? 'is-warn' : ''}`}>{nb(b.text)}</div>;
    case 'formats':
      return <Formats items={b.items} accent={accent} />;
    case 'links':
      return (
        <ul className="rb-links">
          {b.items.map((l, n) => (
            <li key={n}>
              <a href={l.url} target="_blank" rel="noopener noreferrer">
                {l.label} ↗
              </a>
            </li>
          ))}
        </ul>
      );
    case 'tool':
      if (b.tool === 'checker-en') return <WordChecker lang="en" accent={accent} />;
      if (b.tool === 'checker-th') return <WordChecker lang="th" accent={accent} />;
      if (b.tool === 'crossword-challenge') return <CollinsTools accent={accent} />;
      return null; // โปรแกรม Challenge คำคม (Windows) ยังไม่มีไฟล์ให้ดาวน์โหลด
  }
}

const ROWS = ['how', 'pairing', 'example', 'useWhen'] as const;

function Formats({ items, accent }: { items: FormatItem[]; accent: string }) {
  return (
    <ol className="rb-formats" style={accentVar(accent)}>
      {items.map((f, i) => (
        <li key={f.name}>
          <details>
            <summary>
              <span className="rb-num">{i + 1}</span>
              <span className="rb-format-head">
                <strong>{nb(f.name)}</strong>
                {f.alias && <span className="muted"> {nb(f.alias)}</span>}
                <span className="rb-format-sum">{nb(f.summary)}</span>
              </span>
            </summary>
            <dl>
              {ROWS.map((k) =>
                f[k] ? (
                  <div key={k} className={k === 'example' ? 'is-example' : ''}>
                    <dt>{FORMAT_ROW_LABEL[k]}</dt>
                    <dd>{nb(f[k] as string)}</dd>
                  </div>
                ) : null,
              )}
            </dl>
          </details>
        </li>
      ))}
    </ol>
  );
}
