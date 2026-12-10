import type { DocData } from './doc';
import { fullName, thaiDateRange } from './format';

interface EventLike {
  name: string;
  event_date: string | null;
  event_end_date: string | null;
  venue?: string;
  cert_default_award?: string;
  /** null = ทุกคนได้อันดับของตัวเอง · N = เฉพาะอันดับ 1–N */
  cert_rank_limit?: number | null;
  coach_cert_award?: string;
}

interface PersonLike {
  /** ชื่อเต็ม (ถ้าไม่มีจะต่อจาก prefix/first_name/last_name) */
  name?: string;
  prefix?: string;
  first_name?: string;
  last_name?: string;
  school: string;
  division_name?: string;
  award?: string;
  place?: number | null;
}

export const placeText = (place: number | null | undefined) => (place ? `อันดับที่ ${place}` : '');

/**
 * ข้อความรางวัลบนเกียรติบัตร
 * 1) รางวัลที่ผู้จัดกรอกรายคน  2) ครู = ข้อความรางวัลครูของงาน
 * 3) มีอันดับ และอยู่ในจำนวนอันดับที่ให้ (ไม่กำหนด = ทุกอันดับ) → "อันดับที่ N"  4) ข้อความรางวัลเริ่มต้น (เช่น ผู้เข้าร่วมการแข่งขัน)
 */
export function awardOf(p: Pick<PersonLike, 'award' | 'place'>, ev: EventLike, coach = false): string {
  if (p.award) return p.award;
  if (coach) return ev.coach_cert_award || 'ครูผู้ฝึกสอน';
  if (p.place && (ev.cert_rank_limit == null || p.place <= ev.cert_rank_limit)) return placeText(p.place);
  return ev.cert_default_award || '';
}

export function docData(p: PersonLike, ev: EventLike, opts: { coach?: boolean } = {}): DocData {
  return {
    name: p.name ?? fullName({ prefix: p.prefix ?? '', first_name: p.first_name ?? '', last_name: p.last_name ?? '' }),
    school: p.school,
    division: p.division_name ?? '',
    award: awardOf(p, ev, opts.coach),
    rank: placeText(p.place),
    event: ev.name,
    date: thaiDateRange(ev.event_date, ev.event_end_date),
    venue: ev.venue ?? '',
  };
}

export const SAMPLE_DATA: DocData = {
  name: 'เด็กชายตัวอย่าง ใจดีมาก',
  school: 'โรงเรียนตัวอย่างวิทยา',
  division: 'ครอสเวิร์ด ประถม',
  award: 'อันดับที่ 1',
  rank: 'อันดับที่ 1',
  event: 'ชื่องาน',
  date: '16 มกราคม 2570',
  venue: 'สถานที่จัดงาน',
};

export const SAMPLE_COACH: DocData = {
  ...SAMPLE_DATA,
  name: 'นางสาวตัวอย่าง ใจดี',
  division: '',
  award: 'ครูผู้ฝึกสอน',
  rank: '',
};

export const safeFilename = (s: string) => s.replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) || 'document';
