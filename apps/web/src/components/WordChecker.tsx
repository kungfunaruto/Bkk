import { useState, type CSSProperties, type FormEvent } from 'react';
import { api, ApiError } from '../api';

type Lang = 'en' | 'th';
type Result = { kind: 'found' | 'missing'; word: string } | { kind: 'error'; text: string } | null;

/** ลิงก์ทางการของ Collins (เหมือนเว็บสมาคมฯ) */
export const COLLINS = { tools: 'https://scrabble.collinsdictionary.com/tools/', check: 'https://scrabble.collinsdictionary.com/check/' };

const TEXT = {
  en: {
    title: 'ตรวจคำภาษาอังกฤษ',
    placeholder: 'พิมพ์คำภาษาอังกฤษ 1 คำ เช่น scrabble',
    name: 'Collins Scrabble Words 2024 (CSW24)',
    info: 'ตรวจจาก Collins Scrabble Words 2024 (CSW24) รายการคำที่ใช้ตัดสินการแข่งขันครอสเวิร์ดภาษาอังกฤษ การตัดสินอย่างเป็นทางการในการแข่งขันให้ยึดกรรมการ',
    found: 'พบในฐานคำ CSW24',
    missing: 'ไม่พบในฐานคำ CSW24',
    foundNote: 'คำนี้ใช้ได้ใน Collins Scrabble Words 2024 การตัดสินอย่างเป็นทางการในการแข่งขันให้ยึดกรรมการ',
    missingNote: 'คำนี้ไม่มีใน Collins Scrabble Words 2024 ลองตรวจตัวสะกดอีกครั้ง หากยังสงสัยให้สอบถามกรรมการ',
    shape: 'กรุณาพิมพ์เฉพาะตัวอักษรภาษาอังกฤษ A–Z คำเดียว',
  },
  th: {
    title: 'ตรวจคำภาษาไทย',
    placeholder: 'พิมพ์คำภาษาไทย 1 คำ',
    name: 'ฐานคำศัพท์คำคม',
    info: 'ตรวจจากฐานคำศัพท์คำคมชุดเดียวกับโปรแกรม Challenge คำคม ตรวจแบบตรงตัวอักษร (การสะกด สระ และวรรณยุกต์) การตัดสินอย่างเป็นทางการในการแข่งขันให้ยึดกรรมการ',
    found: 'มีคำนี้ในฐานคำศัพท์คำคม',
    missing: 'ไม่พบคำนี้ในฐานคำศัพท์คำคม',
    foundNote: 'ตรวจแบบตรงตัวอักษร การตัดสินในการแข่งขันให้ยึดกรรมการ',
    missingNote: 'ลองตรวจการสะกดและตำแหน่งวรรณยุกต์ หากยังสงสัยให้สอบถามกรรมการ',
    shape: 'กรุณาพิมพ์เฉพาะตัวอักษรภาษาไทยคำเดียว ไม่มีเว้นวรรค',
  },
} as const;

const normalize = (s: string, lang: Lang) => {
  const t = s.normalize('NFC').replace(/[​-‍⁠﻿]/g, '').trim();
  return lang === 'en' ? t.toUpperCase() : t;
};
const shapeOk = (w: string, lang: Lang) => (lang === 'en' ? /^[A-Z]+$/ : /^[฀-๿]+$/).test(w);

/** กล่องตรวจคำทีละคำ ส่งไปตรวจที่ API (ไม่โหลดฐานคำทั้งชุดลงเครื่อง) */
export function WordChecker({ lang, accent }: { lang: Lang; accent: string }) {
  const d = TEXT[lang];
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  const [count, setCount] = useState<number | null>(null);
  const [result, setResult] = useState<Result>(null);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    const w = normalize(value, lang);
    if (!w) return setResult({ kind: 'error', text: 'กรุณาพิมพ์คำที่ต้องการตรวจ' });
    if (!shapeOk(w, lang)) return setResult({ kind: 'error', text: d.shape });
    setBusy(true);
    try {
      const r = await api.checkWord(lang, w);
      setCount(r.count);
      setResult({ kind: r.found ? 'found' : 'missing', word: r.word });
    } catch (err) {
      setResult({ kind: 'error', text: err instanceof ApiError ? err.message : 'ตรวจไม่สำเร็จ กรุณาลองใหม่อีกครั้ง' });
    } finally {
      setBusy(false);
    }
  }

  const ok = result?.kind === 'found';
  return (
    <div className="wc" style={{ '--accent-c': accent } as CSSProperties}>
      <h3 className="wc-title">{d.title}</h3>
      <p className="wc-info">{d.info}</p>
      <form className="wc-form" onSubmit={onSubmit}>
        <label className="sr-only" htmlFor={`wc-${lang}`}>
          {d.title}
        </label>
        <input
          id={`wc-${lang}`}
          className="input wc-input"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder={d.placeholder}
          maxLength={40}
          autoComplete="off"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          lang={lang}
        />
        <button type="submit" className="btn btn-primary" disabled={busy} aria-busy={busy}>
          {busy ? 'กำลังตรวจ…' : 'ตรวจคำ'}
        </button>
      </form>
      <div aria-live="polite" className="wc-out">
        {result?.kind === 'error' && (
          <p role="alert" className="wc-warn">
            {result.text}
          </p>
        )}
        {result && result.kind !== 'error' && (
          <div key={result.word + result.kind} className={`wc-result ${ok ? 'is-found' : 'is-missing'}`}>
            <span className="wc-mark" aria-hidden>
              {ok ? '✓' : '✕'}
            </span>
            <div>
              <p className="wc-verdict">{ok ? d.found : d.missing}</p>
              <p className="wc-word" lang={lang}>
                {result.word}
              </p>
              <p className="wc-note">{ok ? d.foundNote : d.missingNote}</p>
            </div>
          </div>
        )}
      </div>
      <p className="wc-source">
        ฐานคำที่ใช้ตรวจ: {d.name}
        {count !== null && ` (${count.toLocaleString('th-TH')} คำ)`}
      </p>
      {lang === 'en' && (
        <a className="btn btn-ghost btn-sm wc-link" href={COLLINS.check} target="_blank" rel="noopener noreferrer">
          ตรวจที่เว็บ Collins (ทางการ) ↗
        </a>
      )}
    </div>
  );
}

/** การ์ดลิงก์ไปหน้าดาวน์โหลดโปรแกรม Challenge ทางการของ Collins */
export function CollinsTools({ accent }: { accent: string }) {
  return (
    <div className="wc" style={{ '--accent-c': accent } as CSSProperties}>
      <h3 className="wc-title">โปรแกรม Challenge ครอสเวิร์ด (Collins)</h3>
      <p className="rb-p">
        ดาวน์โหลดโปรแกรมตรวจคำศัพท์ทางการได้จากหน้า Tools ของ Collins Scrabble เช่น Collins Zyzzyva สำหรับ Collins Scrabble Words 2024
        (Windows และ macOS)
      </p>
      <a className="btn btn-primary wc-link" href={COLLINS.tools} target="_blank" rel="noopener noreferrer">
        ไปหน้าดาวน์โหลดของ Collins ↗
      </a>
      <p className="wc-source">โปรแกรมให้บริการโดย Collins โดยตรง เว็บไซต์นี้เป็นเพียงลิงก์ไปยังหน้าทางการ</p>
    </div>
  );
}
