/**
 * ตารางเงินรางวัลของงาน
 * - อันดับ (places): ชนะเลิศ, อันดับ 2, …, อันดับ 6–10, Best of >60, Flight B
 * - กลุ่ม (groups): รุ่น หรือกลุ่มรุ่นที่ได้รางวัลเท่ากัน (จัดหัวตามกีฬาได้) ผูกกับรุ่นของงานเพื่อแสดงในหน้าสมัคร
 * - ช่อง (cells): เงินรางวัล (บาท) + ของรางวัล/ข้อความ เช่น "ถ้วยรางวัลพระราชทาน" หรือ "1st 2,000 / 2nd 1,000"
 * layout: places-down = อันดับเป็นแถว รุ่นเป็นคอลัมน์ · places-across = รุ่นเป็นแถว อันดับเป็นคอลัมน์
 */
export interface PrizeCell {
  amount: number | null;
  item: string;
}
export interface PrizePlace {
  id: string;
  label: string;
}
export interface PrizeGroup {
  id: string;
  label: string;
  sport: string;
  division_ids: number[];
}
export interface Prizes {
  layout: 'places-down' | 'places-across';
  places: PrizePlace[];
  groups: PrizeGroup[];
  cells: Record<string, PrizeCell>;
  notes: string;
}

export const cellKey = (placeId: string, groupId: string) => `${placeId}:${groupId}`;
export const newId = () => Math.random().toString(36).slice(2, 8);

export const emptyPrizes = (): Prizes => ({ layout: 'places-across', places: [], groups: [], cells: {}, notes: '' });

export const PLACE_PRESET = ['ชนะเลิศ', 'อันดับ 2', 'อันดับ 3'];

/** ของรางวัลที่ใช้บ่อย (ช่วยพิมพ์ในหลังบ้าน) */
export const ITEM_SUGGEST = ['ถ้วยรางวัลพระราชทาน', 'ถ้วยรางวัล', 'เหรียญทอง', 'เหรียญเงิน', 'เหรียญทองแดง', 'เกียรติบัตร', 'โล่รางวัล'];

export type ItemKind = 'trophy' | 'gold' | 'silver' | 'bronze' | 'cert' | null;

export function itemKind(item: string): ItemKind {
  const s = item.toLowerCase();
  if (/ถ้วย|โล่|trophy|cup|plaque/.test(s)) return 'trophy';
  if (/ทองแดง|bronze/.test(s)) return 'bronze';
  if (/เหรียญทอง|gold/.test(s)) return 'gold';
  if (/เหรียญเงิน|silver/.test(s)) return 'silver';
  if (/เกียรติบัตร|certificate/.test(s)) return 'cert';
  return null;
}

export const hasCell = (c: PrizeCell | undefined): c is PrizeCell => !!c && (c.amount !== null || !!c.item.trim());

export function maxAmount(p: Prizes) {
  return Object.values(p.cells).reduce((m, c) => Math.max(m, c.amount ?? 0), 0);
}

/** กลุ่มรางวัลของรุ่นนี้ (ผูกด้วย division_ids) */
export function groupOfDivision(p: Prizes | null | undefined, divisionId: number) {
  return p?.groups.find((g) => g.division_ids.includes(divisionId)) ?? null;
}

/** รางวัลสูงสุดของรุ่น (อันดับแรกที่มีข้อมูล) ใช้แสดงย่อในหน้าสมัคร */
export function topPrizeOf(p: Prizes | null | undefined, divisionId: number) {
  const g = groupOfDivision(p, divisionId);
  if (!p || !g) return null;
  for (const pl of p.places) {
    const c = p.cells[cellKey(pl.id, g.id)];
    if (hasCell(c)) return { place: pl.label, ...c };
  }
  return null;
}

export const money = (n: number) => n.toLocaleString('th-TH');

/** ตารางมีข้อมูลพอจะแสดงไหม */
export const isUsable = (p: Prizes | null | undefined): p is Prizes => !!p && p.places.length > 0 && p.groups.length > 0 && Object.values(p.cells).some(hasCell);

/** แบ่งกลุ่มที่อยู่ติดกันและกีฬาเดียวกันเป็นช่วง (หัวตารางกีฬา) */
export function sportRuns(groups: PrizeGroup[]) {
  const runs: { sport: string; groups: PrizeGroup[] }[] = [];
  for (const g of groups) {
    const last = runs[runs.length - 1];
    if (last && last.sport === g.sport) last.groups.push(g);
    else runs.push({ sport: g.sport, groups: [g] });
  }
  return runs;
}
