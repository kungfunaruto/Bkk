// ตัวตรวจคำ: ฐานคำอยู่ใน Worker เท่านั้น หน้าเว็บส่งมาทีละคำและได้แค่ผลว่ามีหรือไม่มี
// (ไม่มีไฟล์ฐานคำให้ดาวน์โหลดทั้งชุด) · สร้างไฟล์ด้วย scripts/build-dictionary.py
import CSW24 from './dictionary/csw24.txt';
import KUMKOM from './dictionary/kumkom.txt';
import { WORD_COUNT } from './dictionary/meta';
import { HttpError, json, type Ctx } from './http';

type Lang = 'en' | 'th';
const LISTS: Record<Lang, string> = { en: CSW24, th: KUMKOM };

export function normalizeWord(s: string, lang: Lang): string {
  const t = s.normalize('NFC').replace(/[​-‍⁠﻿]/g, '').trim();
  return lang === 'en' ? t.toUpperCase() : t;
}

/** ค้นแบบ binary search บนข้อความที่เรียงแล้ว (1 คำต่อบรรทัด ปิดท้ายด้วย \n) ไม่ต้องสร้าง Set จึงใช้ CPU น้อย */
export function hasWord(text: string, w: string): boolean {
  let lo = 0;
  let hi = text.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    const start = mid === 0 ? 0 : text.lastIndexOf('\n', mid - 1) + 1;
    const end = text.indexOf('\n', start);
    const line = text.slice(start, end);
    if (line === w) return true;
    if (line < w) lo = end + 1;
    else hi = start;
  }
  return false;
}

// กันการไล่ตรวจคำจำนวนมาก: ต่อ IP ต่อ Worker instance (เบา ไม่ต้องเขียนฐานข้อมูล)
const PER_MINUTE = 60;
const hits = new Map<string, { n: number; reset: number }>();
function limited(ip: string): boolean {
  const now = Date.now();
  if (hits.size > 5000) for (const [k, v] of hits) if (v.reset < now) hits.delete(k);
  const h = hits.get(ip);
  if (!h || h.reset < now) {
    hits.set(ip, { n: 1, reset: now + 60_000 });
    return false;
  }
  h.n += 1;
  return h.n > PER_MINUTE;
}

/** GET /api/words/check?lang=en|th&w=คำ */
export async function checkWord(ctx: Ctx): Promise<Response> {
  const lang = ctx.url.searchParams.get('lang');
  if (lang !== 'en' && lang !== 'th') throw new HttpError(400, 'ระบุภาษา en หรือ th');
  const w = normalizeWord(ctx.url.searchParams.get('w') ?? '', lang);
  if (!w) throw new HttpError(400, 'กรุณาพิมพ์คำที่ต้องการตรวจ');
  if (w.length > 40) throw new HttpError(400, 'คำยาวเกินไป');
  if (lang === 'en' && !/^[A-Z]+$/.test(w)) throw new HttpError(400, 'กรุณาพิมพ์เฉพาะตัวอักษรภาษาอังกฤษ A–Z คำเดียว');
  if (lang === 'th' && !/^[฀-๿]+$/.test(w)) throw new HttpError(400, 'กรุณาพิมพ์เฉพาะตัวอักษรภาษาไทยคำเดียว ไม่มีเว้นวรรค');
  if (limited(ctx.ip)) throw new HttpError(429, 'ตรวจคำถี่เกินไป กรุณารอสักครู่แล้วลองใหม่');
  return json({ word: w, found: hasWord(LISTS[lang], w), count: WORD_COUNT[lang] });
}
