import { useEffect, type CSSProperties } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useSite } from '../../components/context';
import { RuleBlock } from '../../components/RuleBlocks';
import { useTitle } from '../../components/ui';
import { COMPARE_NOTE, COMPARE_ROWS, FORMATS, HAS_CHECKER, nb, RULE_GAMES, summaryNote } from '../../content/rules';
import { NotFound } from './News';

const accentVar = (accent: string) => ({ '--accent-c': accent }) as CSSProperties;
/** ตัวอักษรจาง ๆ บนหัวการ์ด เหมือนเบี้ยของแต่ละเกม */
const GAME_GLYPH: Record<string, string> = { crossword: 'A', 'a-math': '=', kumkom: 'ก' };

/** /rules: ภาพรวมกติกา 3 เกม + ตารางเปรียบเทียบ + รูปแบบการแข่งขัน */
export function Rules() {
  const { site } = useSite();
  useTitle('กฎกติกา', site.site_name);
  useEffect(() => {
    const id = window.location.hash.slice(1);
    if (id) setTimeout(() => document.getElementById(id)?.scrollIntoView(), 100);
  }, []);
  return (
    <div className="container section stack-lg">
      <div>
        <h1 className="page-title">กฎกติกา</h1>
        <p className="muted">กติกามาตรฐานสำหรับการแข่งขัน{nb('ครอสเวิร์ด เอแม็ท และคำคม')} · อ่านสรุปเข้าใจง่าย พร้อมเอกสารฉบับเต็ม (PDF)</p>
      </div>

      <ul className="rule-games">
        {RULE_GAMES.map((g) => (
          <li key={g.slug} className="rule-game" style={accentVar(g.accent)}>
            <div className="rule-game-head">
              <span className="rule-game-letter" aria-hidden>
                {GAME_GLYPH[g.slug]}
              </span>
              <span className="rule-game-brand">{g.brand}</span>
            </div>
            <div className="rule-game-body">
              <h2>{nb(g.name)}</h2>
              <p className="muted">{nb(g.tagline)}</p>
              <dl className="rule-game-facts">
                {g.facts
                  .filter((f) => ['grid', 'tiles', 'clock'].includes(f.icon))
                  .map((f) => (
                    <div key={f.label}>
                      <dt>{f.label}</dt>
                      <dd>{nb(f.value)}</dd>
                    </div>
                  ))}
              </dl>
              <div className="rule-game-actions">
                <Link to={`/rules/${g.slug}`} className="btn btn-primary btn-sm">
                  ดูกติกา →
                </Link>
                <a href={g.pdf.url} download className="btn btn-sm btn-ghost">
                  PDF
                </a>
                {HAS_CHECKER(g.slug) && (
                  <Link to={`/rules/${g.slug}#checker`} className="btn btn-sm btn-ghost">
                    ตรวจคำ
                  </Link>
                )}
              </div>
            </div>
          </li>
        ))}
      </ul>

      <section className="stack">
        <div className="section-head">
          <h2>เปรียบเทียบสั้น ๆ</h2>
        </div>
        <div className="rb-table-wrap is-always">
          <table className="rb-table">
            <thead>
              <tr>
                <th>หัวข้อ</th>
                {RULE_GAMES.map((g) => (
                  <th key={g.slug}>
                    <span className="rule-dot" style={{ background: g.accent }} />
                    {nb(g.name)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {COMPARE_ROWS.map((r) => (
                <tr key={r[0]}>
                  {r.map((c, i) => (
                    <td key={i}>{c}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="muted small">{COMPARE_NOTE}</p>
      </section>

      <section id="formats" className="stack rule-anchor">
        <div className="section-head">
          <div>
            <p className="rule-kicker">ใช้ได้กับทุกเกม</p>
            <h2>{FORMATS.title}</h2>
          </div>
        </div>
        <div className="card rule-section">
          {FORMATS.blocks.map((b, n) => (
            <RuleBlock key={n} b={b} accent="#0f5fb3" />
          ))}
        </div>
      </section>
    </div>
  );
}

/** /rules/:slug กติกาฉบับสรุปของแต่ละเกม + สารบัญ + PDF ฉบับเต็ม */
export function RuleGamePage() {
  const { slug = '' } = useParams();
  const { site } = useSite();
  const g = RULE_GAMES.find((x) => x.slug === slug);
  useTitle(g ? g.title : 'กฎกติกา', site.site_name);
  useEffect(() => {
    const id = window.location.hash.slice(1);
    if (id) setTimeout(() => document.getElementById(id)?.scrollIntoView(), 100);
    else window.scrollTo(0, 0);
  }, [slug]);
  if (!g) return <NotFound />;
  const toc = [...g.sections.map((s) => ({ id: s.id, title: s.title })), { id: 'pdf', title: 'เอกสารกติกาฉบับเต็ม (PDF)' }];
  const others = RULE_GAMES.filter((x) => x.slug !== g.slug);

  return (
    <div className="container section" style={accentVar(g.accent)}>
      <p className="crumbs">
        <Link to="/rules">กฎกติกา</Link> › {nb(g.name)}
      </p>
      <header className="rule-hero">
        <div>
          <p className="rule-hero-brand">
            {g.brand} · {g.version}
          </p>
          <h1>{nb(g.title)}</h1>
          <p>{nb(g.tagline)}</p>
        </div>
        <a href={g.pdf.url} download className="btn btn-on-dark">
          ดาวน์โหลด PDF
        </a>
      </header>

      <ul className="rule-facts">
        {g.facts.map((f) => (
          <li key={f.label}>
            <span className="rule-fact-label">{f.label}</span>
            <strong>{nb(f.value)}</strong>
            {f.sub && <span className="rule-fact-sub">{nb(f.sub)}</span>}
          </li>
        ))}
      </ul>

      <div className="rule-layout">
        <nav className="rule-toc" aria-label="สารบัญ">
          <p className="rule-toc-title">สารบัญ</p>
          <ol>
            {toc.map((t, i) => (
              <li key={t.id}>
                <a href={`#${t.id}`}>
                  {t.id !== 'pdf' && <span className="rule-toc-num">{i + 1}</span>}
                  {nb(t.title)}
                </a>
              </li>
            ))}
          </ol>
        </nav>

        <div className="rule-main stack">
          <div className="rb-note">{summaryNote(g.version)}</div>
          {g.sections.map((s, i) => (
            <section key={s.id} id={s.id} aria-labelledby={`h-${s.id}`} className="card rule-section rule-anchor">
              <h2 id={`h-${s.id}`} className="rule-section-title">
                <span className="rb-num">{i + 1}</span>
                {nb(s.title)}
              </h2>
              {s.blocks.map((b, n) => (
                <RuleBlock key={n} b={b} accent={g.accent} />
              ))}
            </section>
          ))}

          <section id="pdf" aria-labelledby="h-pdf" className="card rule-section rule-anchor">
            <h2 id="h-pdf" className="rule-section-title">
              เอกสารกติกาฉบับเต็ม (PDF)
            </h2>
            <p className="muted small">
              {nb(g.pdf.label)} · {g.version}
            </p>
            <div className="row-wrap">
              <a href={g.pdf.url} download className="btn btn-primary">
                ดาวน์โหลด PDF
              </a>
              <a href={g.pdf.url} target="_blank" rel="noopener noreferrer" className="btn btn-ghost">
                เปิดอ่านในแท็บใหม่ ↗
              </a>
            </div>
            <iframe title={g.pdf.label} src={`${g.pdf.url}#view=FitH`} loading="lazy" className="rule-pdf" />
            <p className="muted small rule-pdf-mobile">บนมือถือ กด "เปิดอ่านในแท็บใหม่" หรือ "ดาวน์โหลด PDF" เพื่ออ่านเอกสาร</p>
          </section>

          <div className="rule-others">
            {others.map((o) => (
              <Link key={o.slug} to={`/rules/${o.slug}`} className="rule-other" style={accentVar(o.accent)}>
                <span className="muted small">ดูกติกาเกมอื่น</span>
                <strong>{nb(o.name)}</strong>
                <span className="muted small">{o.brand}</span>
              </Link>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
