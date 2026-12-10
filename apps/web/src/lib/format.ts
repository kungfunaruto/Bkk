const TZ = 'Asia/Bangkok';

/** 16 ม.ค. 2570 (พ.ศ.) */
export function thaiDate(iso: string | null | undefined, style: 'short' | 'long' = 'long'): string {
  if (!iso) return '';
  const d = /^\d{4}-\d{2}-\d{2}$/.test(iso) ? new Date(iso + 'T00:00:00+07:00') : new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('th-TH', { day: 'numeric', month: style === 'long' ? 'long' : 'short', year: 'numeric', timeZone: TZ }).format(d);
}

export function thaiDateRange(start: string | null | undefined, end: string | null | undefined, style: 'short' | 'long' = 'long'): string {
  if (!start) return '';
  if (!end || end === start) return thaiDate(start, style);
  return `${thaiDate(start, style)} – ${thaiDate(end, style)}`;
}

/** ช่วงวันที่แบบสั้น: "16–17 ม.ค. 2570" · "30 ม.ค. – 1 ก.พ. 2570" · "30 ธ.ค. 2569 – 1 ม.ค. 2570" */
export function thaiDateRangeShort(start: string | null | undefined, end: string | null | undefined): string {
  if (!start) return '';
  if (!end || end === start) return thaiDate(start, 'short');
  const parts = (iso: string) => {
    const d = /^\d{4}-\d{2}-\d{2}$/.test(iso) ? new Date(iso + 'T00:00:00+07:00') : new Date(iso);
    const p = new Intl.DateTimeFormat('th-TH', { day: 'numeric', month: 'short', year: 'numeric', timeZone: TZ }).formatToParts(d);
    const get = (t: string) => p.find((x) => x.type === t)?.value ?? '';
    return { day: get('day'), month: get('month'), year: get('year') };
  };
  const a = parts(start);
  const b = parts(end);
  if (!a.day || !b.day) return thaiDateRange(start, end, 'short');
  if (a.year !== b.year) return `${a.day} ${a.month} ${a.year} – ${b.day} ${b.month} ${b.year}`;
  if (a.month !== b.month) return `${a.day} ${a.month} – ${b.day} ${b.month} ${b.year}`;
  return `${a.day}–${b.day} ${a.month} ${a.year}`;
}

/** 16 ม.ค. 2570 เวลา 09:00 น. */
export function thaiDateTime(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  const date = new Intl.DateTimeFormat('th-TH', { day: 'numeric', month: 'short', year: 'numeric', timeZone: TZ }).format(d);
  const time = new Intl.DateTimeFormat('th-TH', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: TZ }).format(d);
  return `${date} ${time} น.`;
}

export const baht = (n: number) => `${n.toLocaleString('th-TH')} บาท`;

export const thaiCollator = new Intl.Collator('th');

/** ISO → ค่าสำหรับ <input type="datetime-local"> (เวลาไทย) */
export function isoToLocalInput(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(new Date(iso).getTime() + 7 * 3600_000);
  return d.toISOString().slice(0, 16);
}

/** ค่าจาก <input type="datetime-local"> (ถือเป็นเวลาไทย) → ISO */
export function localInputToIso(v: string): string | null {
  if (!v) return null;
  return new Date(v + ':00+07:00').toISOString();
}

export function formatPhone(p: string): string {
  const d = p.replace(/\D/g, '');
  if (d.length === 10) return `${d.slice(0, 3)}-${d.slice(3, 6)}-${d.slice(6)}`;
  if (d.length === 9) return `${d.slice(0, 2)}-${d.slice(2, 5)}-${d.slice(5)}`;
  return p;
}

export function timeLeft(iso: string): string {
  const ms = Date.parse(iso) - Date.now();
  if (ms <= 0) return '';
  const days = Math.floor(ms / 86400_000);
  if (days >= 1) return `อีก ${days} วัน`;
  const hours = Math.floor(ms / 3600_000);
  if (hours >= 1) return `อีก ${hours} ชั่วโมง`;
  return `อีก ${Math.max(1, Math.floor(ms / 60_000))} นาที`;
}

export type RegStatus = 'awaiting_payment' | 'pending_review' | 'paid' | 'rejected' | 'cancelled';

export const STATUS_LABEL: Record<RegStatus, string> = {
  awaiting_payment: 'รอชำระเงิน',
  pending_review: 'รอตรวจสอบสลิป',
  paid: 'ยืนยันแล้ว',
  rejected: 'สลิปไม่ผ่าน',
  cancelled: 'ยกเลิก',
};

export const fullName = (p: { prefix?: string; first_name: string; last_name: string }) =>
  `${p.prefix ?? ''}${p.first_name} ${p.last_name}`.trim();

/** นโยบายค่าสมัคร: ไม่มีการคืนเงิน */
export const NO_REFUND = 'ค่าสมัครที่ชำระแล้วไม่คืนในทุกกรณี';

/** ชื่อรุ่นสำหรับแสดง: ไม่ซ้ำชื่อกีฬา เช่น ("ครอสเวิร์ด", "ครอสเวิร์ด ประถม") → "ครอสเวิร์ด ประถม" · ("เอแม็ท", "มัธยม") → "เอแม็ท มัธยม" */
export function divisionLabel(d: { name: string; sport?: string }): string {
  const sport = (d.sport ?? '').trim();
  return !sport || d.name.includes(sport) ? d.name : `${sport} ${d.name}`;
}
