// กฎกติกามาตรฐานของบางกอกครอสเวิร์ดคลับ (คัดลอกเนื้อหาจากเว็บสมาคมฯ ในเครื่อง: aamks 2/src/content/rules ฉบับภาษาไทย)
// ตัวตรวจคำ: หัวข้อ "ตรวจคำศัพท์" ต่อจาก Challenge ของครอสเวิร์ดและคำคม (ตรวจผ่าน API /api/words/check)
import { aMath } from './aMath';
import { crossword } from './crossword';
import { formatsSection } from './formats';
import { kumkom } from './kumkom';
import type { RuleGame, RuleSection } from './types';

export type { Block, FormatItem, RuleGame, RuleSection } from './types';

/** สีประจำเกม ใช้เฉดเข้มของสีโลโก้ BKK (ตัวหนังสือขาวอ่านชัด) */
const ACCENT: Record<RuleGame['slug'], string> = { crossword: '#1c6aab', 'a-math': '#0d7f67', kumkom: '#b02f27' };

/** หัวข้อตัวตรวจคำ แทรกต่อจากหัวข้อ Challenge (เหมือนเว็บสมาคมฯ) */
const checkerSection = (slug: RuleGame['slug']): RuleSection | null =>
  slug === 'crossword'
    ? { id: 'checker', title: 'ตรวจคำศัพท์', blocks: [{ t: 'tool', tool: 'checker-en' }, { t: 'tool', tool: 'crossword-challenge' }] }
    : slug === 'kumkom'
      ? { id: 'checker', title: 'ตรวจคำศัพท์', blocks: [{ t: 'tool', tool: 'checker-th' }] }
      : null;
function withChecker(g: RuleGame): RuleGame {
  const extra = checkerSection(g.slug);
  if (!extra) return g;
  const i = g.sections.findIndex((s) => s.id === 'challenge');
  const sections = [...g.sections];
  sections.splice(i < 0 ? sections.length : i + 1, 0, extra);
  return { ...g, sections };
}
/** เกมที่มีตัวตรวจคำ (ใช้ทำลิงก์ "ตรวจคำ") */
export const HAS_CHECKER = (slug: string) => slug === 'crossword' || slug === 'kumkom';

export const RULE_GAMES: RuleGame[] = [crossword, aMath, kumkom].map((g) => withChecker({ ...g, accent: ACCENT[g.slug] }));
export const FORMATS = formatsSection;

export const COMPARE_ROWS: string[][] = [
  ['ชื่อเกม', 'Wordsmith', 'Mathsmith', 'Thaismith'],
  ['กระดาน', '15 × 15 (225 ช่อง)', '15 × 15 (225 ช่อง)', '9 × 15 (135 ช่อง)'],
  ['เบี้ยทั้งหมด', '100 ตัว', '100 ตัว', '104 ตัว'],
  ['เบี้ยเริ่มต้นบนแป้น', '7 ตัว', '8 ตัว', '9 ตัว'],
  ['เวลาต่อฝ่าย', '25 นาที (ประถม 20)', '22 นาที (ประถม 20)', '22 นาที'],
  ['เปลี่ยนเบี้ยได้เมื่อในถุงมี', 'อย่างน้อย 7 ตัว', 'อย่างน้อย 5 ตัว', 'อย่างน้อย 9 ตัว'],
  ['โบนัส Bingo', '+50 (ลง 7 ตัว)', '+40 (ลง 8 ตัว)', '40–90 (ลง 6–9 ตัว)'],
];
export const COMPARE_NOTE = 'สรุปจากเอกสารกฎกติกามาตรฐานของบางกอกครอสเวิร์ดคลับ หากมีข้อสงสัยให้ยึดเอกสารฉบับเต็มในแต่ละหน้ากติกา';

export const summaryNote = (v: string) =>
  `หน้านี้สรุปจากเอกสาร “กฎกติกามาตรฐานเพื่อใช้ในการแข่งขัน” (${v}) โดยบางกอกครอสเวิร์ดคลับ หากมีข้อสงสัยหรือข้อขัดแย้ง ให้ยึดเอกสาร PDF ฉบับเต็มท้ายหน้านี้`;

export const FORMAT_ROW_LABEL: Record<'how' | 'pairing' | 'example' | 'useWhen', string> = {
  how: 'ทำงานอย่างไร',
  pairing: 'จับคู่อย่างไร',
  example: 'ตัวอย่าง',
  useWhen: 'ใช้เมื่อไร',
};

const WJ = '⁠'; // word joiner: ห้ามตัดบรรทัดตรงนี้
const NO_BREAK: [string, string[]][] = [['เอแม็ท', ['เอ', 'แม็', 'ท']]];
/** ไม่ให้คำว่า เอแม็ท ถูกตัดกลางคำตอนขึ้นบรรทัดใหม่ */
export const nb = (s: string) => NO_BREAK.reduce((t, [w, p]) => t.split(w).join(p.join(WJ)), s);
