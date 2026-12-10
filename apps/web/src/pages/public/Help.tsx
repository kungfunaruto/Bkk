import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { api, COMPETITION_TOPICS, FAQ_TOPIC_LABEL, type FaqCategory, type FaqItem } from '../../api';
import { useSite } from '../../components/context';
import { RichText } from '../../components/RichText';
import { ErrorBox, Field, Notice, useLoad, useTitle } from '../../components/ui';
import { NO_REFUND } from '../../lib/format';

/** หมวดย่อย → หน้ากติกาของเกม (ไม่ import เนื้อหากติกา เพื่อให้หน้ากติกาโหลดแยก) */
const RULE_SLUG: Partial<Record<FaqCategory, string>> = { crossword: 'crossword', amath: 'a-math', kumkom: 'kumkom' };

type Main = 'register' | 'competition';
const MAIN: Main[] = ['register', 'competition'];
const MAIN_LABEL: Record<Main, string> = { register: 'การสมัคร', competition: 'การแข่งขัน' };
/** #competition #crossword #amath #kumkom → หมวดย่อยของการแข่งขัน · อื่น ๆ → การสมัคร */
const topicFromHash = (hash: string): FaqCategory => {
  const t = hash.replace('#', '') as FaqCategory;
  return COMPETITION_TOPICS.includes(t) ? t : 'register';
};

/** ลูกศรซ้าย/ขวา เลื่อนแท็บในกลุ่ม (ตามแบบ tablist) */
function arrowNav<T>(e: KeyboardEvent, list: T[], current: T, go: (t: T) => void) {
  if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
  e.preventDefault();
  const i = list.indexOf(current);
  go(list[(i + (e.key === 'ArrowRight' ? 1 : list.length - 1)) % list.length]);
}

/**
 * คำถามที่พบบ่อย แบ่งแท็บ การสมัคร / การแข่งขัน (แยกย่อย ทั่วไป ครอสเวิร์ด เอแม็ท คำคม) + ส่งคำถามถึงผู้จัด
 * ลิงก์ตรงได้ เช่น /help#competition (ทั่วไป) /help#amath (เอแม็ท)
 */
export function Help() {
  const { site } = useSite();
  useTitle('คำถามที่พบบ่อย', site.site_name);
  const loc = useLocation();
  const nav = useNavigate();
  const topic = topicFromHash(loc.hash);
  const main: Main = topic === 'register' ? 'register' : 'competition';
  const faq = useLoad(() => api.faq(), []);
  const tabRefs = useRef<Partial<Record<string, HTMLButtonElement | null>>>({});
  const contact = (
    <>
      {site.contact_line && <> LINE <strong>{site.contact_line}</strong></>}
      {site.contact_phone && <> โทร <strong>{site.contact_phone}</strong></>}
    </>
  );
  const extra = (c: FaqCategory) => (faq.data ?? []).filter((f) => f.category === c);
  const scrollToAsk = () => document.getElementById('ask')?.scrollIntoView({ behavior: 'smooth', block: 'start' });

  /** focusKey: ปุ่มที่จะย้ายโฟกัสไปหลังเลือก (ใช้ตอนกดลูกศร) */
  function select(c: FaqCategory, focusKey?: string) {
    nav({ hash: c === 'register' ? '' : c }, { replace: true });
    if (focusKey) tabRefs.current[focusKey]?.focus();
  }
  const setRef = (k: string) => (el: HTMLButtonElement | null) => {
    tabRefs.current[k] = el;
  };

  return (
    <div className="container section narrow stack-lg">
      <div>
        <h1 className="page-title">คำถามที่พบบ่อย</h1>
        <p className="muted">
          เลือกหมวดด้านล่าง · ไม่พบคำตอบ{' '}
          <button type="button" className="link-btn" onClick={scrollToAsk}>
            ส่งคำถามถึงผู้จัด
          </button>
        </p>
      </div>

      <div className="faq-tabs" role="tablist" aria-label="หมวดคำถาม" onKeyDown={(e) => arrowNav(e, MAIN, main, (m) => select(m, `main-${m}`))}>
        {MAIN.map((m) => (
          <button
            key={m}
            ref={setRef(`main-${m}`)}
            type="button"
            role="tab"
            id={`tab-${m}`}
            aria-controls={`panel-${m}`}
            aria-selected={main === m}
            tabIndex={main === m ? 0 : -1}
            className={`faq-tab ${main === m ? 'active' : ''}`}
            onClick={() => main !== m && select(m)}
          >
            {m === 'register' ? <TabIcon.register /> : <TabIcon.competition />}
            {MAIN_LABEL[m]}
          </button>
        ))}
      </div>

      {main === 'register' ? (
        <div role="tabpanel" id="panel-register" aria-labelledby="tab-register" className="stack-lg">
          <section className="card">
            <h2>สมัครใน 3 ขั้น</h2>
            <ol className="how-steps">
              <li>
                <strong>ผู้ติดต่อ</strong> กรอกเบอร์โทรก่อน · เบอร์ใหม่: กรอกชื่อ โรงเรียน และตั้ง PIN 6 หลัก · เคยสมัครแล้ว: ระบบจะขอ PIN แล้วดึงรายชื่อเดิมมาให้
              </li>
              <li>
                <strong>ผู้เข้าแข่งขัน</strong> ติ๊กหรือกรอกชื่อ แล้วเลือก <em>กีฬา</em> → <em>รุ่น</em>
              </li>
              <li>
                <strong>ตรวจสอบและยืนยัน</strong> ดูเบอร์โทร ชื่อ และรุ่นให้ถูกต้อง แล้วกดยืนยัน จากนั้นสแกน QR จ่ายเงิน เลือกรูปสลิป แล้วกด <strong>"ส่งสลิป"</strong>
              </li>
            </ol>
            <p className="muted small">
              ดูสถานะได้ที่ <Link to="/me">บัญชีของฉัน</Link> หรือ <Link to="/check">ตรวจสอบสถานะ</Link>
            </p>
          </section>

          <section className="card faq">
            <h2>คำถามเรื่องการสมัคร</h2>
            <Q q="กรอกเบอร์โทรผิดตอนสมัครครั้งแรก ทำอย่างไร?">
              <p>
                <strong>ถ้ายังใช้เครื่องเดิม</strong> (ระบบจำการเข้าระบบไว้ 30 วัน) ไปที่ <Link to="/me#phone">บัญชีของฉัน → เปลี่ยนเบอร์โทร</Link> ใส่เบอร์ที่ถูกต้องและ PIN
                ใบสมัครเดิมจะย้ายมาเบอร์ใหม่ทั้งหมด
              </p>
              <p>
                <strong>ถ้าเข้าระบบไม่ได้แล้ว</strong> ติดต่อผู้จัด{contact} แจ้งชื่อผู้ติดต่อหรือรหัสใบสมัคร ผู้จัดแก้เบอร์ให้ได้
              </p>
              <p className="muted small">ใบสมัครยังเปิดดูได้เสมอจากลิงก์หรือรหัสใบสมัคร (เช่น /r/K7F3QX) แม้เบอร์จะผิด</p>
            </Q>
            <Q q="ต้องการเปลี่ยน PIN ทำอย่างไร?">
              <p>
                เข้า <Link to="/me#pin">บัญชีของฉัน</Link> → หัวข้อ "เบอร์โทรและ PIN" → กด <strong>เปลี่ยน PIN</strong> ใส่ PIN เดิม 1 ครั้งและ PIN ใหม่ 2 ครั้ง
              </p>
            </Q>
            <Q q="ลืม PIN ทำอย่างไร?">
              <p>
                ติดต่อผู้จัด{contact} เพื่อขอรีเซ็ต PIN เมื่อผู้จัดรีเซ็ตแล้ว ให้<strong>กรอกเบอร์เดิมภายใน 3 วัน</strong> ระบบจะแจ้งว่าเบอร์นี้ถูกรีเซ็ต
                และให้ตั้ง PIN ใหม่เอง (ผู้จัดไม่รู้ PIN ของคุณ)
              </p>
              <p>
                <strong>ต้องการสมัครตอนนี้เลย?</strong> ในหน้าสมัคร กด "ลืม PIN?" แล้วเลือก <strong>"สมัครโดยไม่เข้าระบบ"</strong> กรอกข้อมูลผู้ติดต่อและผู้เข้าแข่งขันใหม่
                ใบสมัครยังผูกกับเบอร์ของคุณ เมื่อได้ PIN ใหม่จะเห็นในบัญชี (จดรหัสใบสมัครไว้เพื่อเข้าหน้าชำระเงิน)
              </p>
            </Q>
            <Q q="รุ่นแข่งคู่ สมัครอย่างไร?">
              <p>
                กรอกชื่อผู้เข้าแข่งขันคนแรก แล้วเลือกรุ่นแข่งคู่ จะมีช่อง<strong>คู่ของ…</strong>ขึ้นมาในการ์ดเดียวกัน กรอกชื่อคู่ (หรือเลือกจากรายชื่อเดิม) แล้วสมัครครั้งเดียวจบ
              </p>
              <p>ค่าสมัครคิด<strong>ต่อทีม</strong> จ่ายครั้งเดียวในใบสมัครนี้ คู่ต่างโรงเรียนกันได้ ให้กรอกโรงเรียนของคู่ในช่องโรงเรียน</p>
            </Q>
            <Q q="ส่งสลิปผิด ส่งใหม่ได้ไหม?">
              <p>ได้ ที่หน้าใบสมัคร เลือกรูปสลิปใหม่แล้วกด "ส่งสลิป" อีกครั้ง ผู้จัดจะตรวจเฉพาะสลิปล่าสุดที่ส่ง</p>
            </Q>
            <Q q="ต้องจ่ายเงินภายในเวลาเท่าไร?">
              <p>
                ต้องโอนเงินและ<strong>ส่งสลิปภายใน 15 นาที</strong>หลังสมัครเสร็จ (หน้าใบสมัครมีนาฬิกานับถอยหลัง) ถ้าไม่ส่งสลิปภายในเวลา ใบสมัครจะถูกลบอัตโนมัติ
                เพื่อคืนที่ว่างให้คนอื่น ต้องสมัครใหม่
              </p>
            </Q>
            <Q q="ลงหลายรุ่นได้ไหม?">
              <p>ส่วนใหญ่ลงได้คนละ 1 รุ่น เพราะทุกรุ่นแข่งวันเดียวกัน ถ้างานไหนแข่งคนละวัน หน้าสมัครจะให้เลือกได้หลายรุ่นเอง</p>
            </Q>
            <Q q="ยกเลิกหรือขอคืนเงินได้ไหม?">
              <p>
                <strong>ยังไม่ส่งสลิป:</strong> ยกเลิกเองได้ที่หน้าใบสมัคร กด "ยกเลิกใบสมัคร" ด้านล่างสุด (หรือปล่อยไว้ ระบบลบให้เองเมื่อครบ 15 นาที)
              </p>
              <p>
                <strong>ส่งสลิปแล้ว:</strong> {NO_REFUND} ถ้าต้องการแก้ชื่อหรือย้ายรุ่น ติดต่อผู้จัด{contact}
              </p>
            </Q>
            <AskedItems items={extra('register')} />
          </section>
        </div>
      ) : (
        <div role="tabpanel" id="panel-competition" aria-labelledby="tab-competition" className="stack">
          <div
            className="faq-subtabs"
            role="tablist"
            aria-label="หมวดย่อยการแข่งขัน"
            onKeyDown={(e) => arrowNav(e, COMPETITION_TOPICS, topic, (t) => select(t, `sub-${t}`))}
          >
            {COMPETITION_TOPICS.map((t) => {
              const n = extra(t).length + (t === 'competition' ? GENERAL_BUILT_IN : 0);
              return (
                <button
                  key={t}
                  ref={setRef(`sub-${t}`)}
                  type="button"
                  role="tab"
                  id={`subtab-${t}`}
                  aria-controls="panel-topic"
                  aria-selected={topic === t}
                  tabIndex={topic === t ? 0 : -1}
                  className={`faq-subtab ${topic === t ? 'active' : ''}`}
                  onClick={() => select(t)}
                >
                  {FAQ_TOPIC_LABEL[t]}
                  {faq.data && <span className="count">{n}</span>}
                </button>
              );
            })}
          </div>

          <section className="card faq" role="tabpanel" id="panel-topic" aria-labelledby={`subtab-${topic}`}>
            <h2>{topic === 'competition' ? 'คำถามทั่วไปเรื่องการแข่งขัน' : `คำถามเรื่อง${FAQ_TOPIC_LABEL[topic]}`}</h2>
            {topic === 'competition' && (
              <>
                <Q q="ดูวันเวลา สถานที่ และรายละเอียดของงานได้ที่ไหน?">
                  <p>
                    ที่หน้า <Link to="/events">งานแข่งขัน</Link> เลือกงานที่ต้องการ จะเห็นวันแข่ง สถานที่ กีฬาและรุ่นที่เปิด และ<strong>เอกสารจากผู้จัด</strong> เช่น
                    กำหนดการ (ถ้าผู้จัดแนบไว้) · กติกามาตรฐานของแต่ละเกมดูได้ที่หน้า <Link to="/rules">กฎกติกา</Link>
                  </p>
                </Q>
                <Q q="ดูรายชื่อผู้เข้าแข่งขันได้ที่ไหน?">
                  <p>
                    ที่หน้างาน กดปุ่ม <strong>"รายชื่อผู้มีสิทธิ์เข้าแข่งขัน"</strong> (แสดงเมื่อถึงวันประกาศ) แยกตามรุ่น · ตรวจสถานะใบสมัครของตัวเองได้ที่ <Link to="/check">ตรวจสอบสถานะ</Link>
                    หรือ <Link to="/me">บัญชีของฉัน</Link>
                  </p>
                </Q>
                <Q q="ผลการแข่งขันและเกียรติบัตรดูได้ที่ไหน?">
                  <p>
                    หลังจบงาน หน้างานจะแสดง<strong>ผู้ชนะเลิศของแต่ละรุ่น</strong> และช่อง<strong>ค้นหาเกียรติบัตรด้วยชื่อ</strong> ดาวน์โหลดหรือพิมพ์ได้ทันที · จำไม่ได้ว่าแข่งงานไหน ค้นทุกงานได้ที่หน้า{' '}
                    <Link to="/certificates">เกียรติบัตร</Link> (ครูผู้ฝึกสอนค้นได้เช่นกัน)
                  </p>
                  <p>ชื่อหรือโรงเรียนในเกียรติบัตรไม่ถูกต้อง ติดต่อผู้จัด{contact}</p>
                </Q>
              </>
            )}
            {RULE_SLUG[topic] && (
              <p className="faq-rule-link">
                <Link to={`/rules/${RULE_SLUG[topic]}`}>อ่านกติกา{FAQ_TOPIC_LABEL[topic]} ฉบับสรุปและ PDF →</Link>
              </p>
            )}
            <AskedItems items={extra(topic)} />
            {topic !== 'competition' && faq.data && extra(topic).length === 0 && (
              <p className="faq-empty">
                ยังไม่มีคำถามเกี่ยวกับ{FAQ_TOPIC_LABEL[topic]} ·{' '}
                <button type="button" className="link-btn" onClick={scrollToAsk}>
                  ถามผู้จัดได้เลย
                </button>
              </p>
            )}
          </section>
        </div>
      )}

      <AskForm defaultCategory={topic} contact={contact} />
    </div>
  );
}

/** จำนวนคำถาม "ทั่วไป" ที่เขียนไว้ในตัวเว็บ (นับรวมในตัวเลขบนแท็บย่อย) */
const GENERAL_BUILT_IN = 4;

/** คำถามที่ผู้จัดตอบและเผยแพร่จากหลังบ้าน */
function AskedItems({ items }: { items: FaqItem[] }) {
  return (
    <>
      {items.map((f) => (
        <Q key={f.id} q={f.question}>
          <RichText text={f.answer} />
        </Q>
      ))}
    </>
  );
}

function AskForm({ defaultCategory, contact }: { defaultCategory: FaqCategory; contact: ReactNode }) {
  const blank = { category: defaultCategory, question: '', name: '', contact: '', website: '' };
  const [f, setF] = useState(blank);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [sent, setSent] = useState(false);
  useEffect(() => setF((s) => ({ ...s, category: defaultCategory })), [defaultCategory]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setErr('');
    if (f.question.trim().length < 5) return setErr('กรุณาพิมพ์คำถามให้ละเอียดขึ้นอีกนิด');
    setBusy(true);
    try {
      await api.askFaq(f);
      setSent(true);
      setF(blank);
    } catch (ex) {
      setErr((ex as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card ask-card" id="ask" aria-labelledby="ask-title">
      <h2 id="ask-title">ไม่พบคำตอบ? ส่งคำถามถึงผู้จัด</h2>
      {sent ? (
        <div className="stack">
          <Notice tone="success">
            ส่งคำถามแล้ว ขอบคุณครับ ผู้จัดจะตอบไว้ในหน้านี้ หรือติดต่อกลับทางช่องทางที่ให้ไว้ (ถ้ามี)
          </Notice>
          <button type="button" className="btn btn-ghost" onClick={() => setSent(false)}>
            ส่งคำถามอื่น
          </button>
        </div>
      ) : (
        <form className="stack" onSubmit={submit} noValidate>
          <Field label="หมวด">
            <select className="input" value={f.category} onChange={(x) => setF({ ...f, category: x.target.value as FaqCategory })}>
              <option value="register">การสมัคร</option>
              <optgroup label="การแข่งขัน">
                {COMPETITION_TOPICS.map((c) => (
                  <option key={c} value={c}>
                    {FAQ_TOPIC_LABEL[c]}
                  </option>
                ))}
              </optgroup>
            </select>
          </Field>
          <Field label="คำถาม *" hint={`${f.question.length}/1000`}>
            <textarea
              className="input"
              rows={4}
              maxLength={1000}
              value={f.question}
              onChange={(x) => setF({ ...f, question: x.target.value })}
              placeholder="เช่น ต้องเตรียมอุปกรณ์อะไรไปวันแข่งบ้าง"
              required
            />
          </Field>
          <div className="grid-2">
            <Field label="ชื่อ (ไม่บังคับ)">
              <input className="input" maxLength={100} value={f.name} onChange={(x) => setF({ ...f, name: x.target.value })} autoComplete="name" />
            </Field>
            <Field label="ช่องทางตอบกลับ (ไม่บังคับ)" hint="เบอร์โทร LINE หรืออีเมล">
              <input className="input" maxLength={150} value={f.contact} onChange={(x) => setF({ ...f, contact: x.target.value })} />
            </Field>
          </div>
          {/* ช่องดักบอต คนทั่วไปมองไม่เห็น */}
          <input
            className="hp-field"
            type="text"
            name="website"
            tabIndex={-1}
            autoComplete="off"
            aria-hidden
            value={f.website}
            onChange={(x) => setF({ ...f, website: x.target.value })}
          />
          <p className="muted small">
            ชื่อและช่องทางติดต่อเห็นเฉพาะผู้จัด ใช้เพื่อตอบกลับเท่านั้น · คำถามที่ตอบแล้วอาจนำขึ้นหน้านี้โดยไม่แสดงชื่อ · เรื่องด่วนติดต่อผู้จัด{contact}
          </p>
          <ErrorBox>{err}</ErrorBox>
          <button className="btn btn-primary" disabled={busy}>
            {busy ? 'กำลังส่ง…' : 'ส่งคำถาม'}
          </button>
        </form>
      )}
    </section>
  );
}

const TabIcon = {
  register: () => (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <rect x="5" y="3" width="14" height="18" rx="2" />
      <path d="M9 8h6M9 12h6M9 16h3" />
    </svg>
  ),
  competition: () => (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0V4z" />
      <path d="M17 6h3v1a3 3 0 0 1-3 3M7 6H4v1a3 3 0 0 0 3 3" />
    </svg>
  ),
};

function Q({ q, children }: { q: string; children: ReactNode }) {
  return (
    <details className="faq-item">
      <summary>{q}</summary>
      <div className="faq-body">{children}</div>
    </details>
  );
}
