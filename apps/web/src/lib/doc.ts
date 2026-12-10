/**
 * เกียรติบัตร: แม่แบบเป็นรูป + บรรทัดข้อความที่มีตัวแปร
 * วาดข้อความด้วย canvas (เบราว์เซอร์จัดสระ/วรรณยุกต์ไทยให้ถูกต้อง) แล้วซ้อนบนรูปแม่แบบใน PDF
 */
import { fileUrl } from '../api';

export interface DocLine {
  id: string;
  text: string;
  /** ตำแหน่งกึ่งกลางแนวตั้งของบรรทัด เป็นสัดส่วน 0–1 ของรูป */
  x: number;
  y: number;
  /** ขนาดตัวอักษร (px เมื่อรูปกว้าง 1000px) */
  size: number;
  font: string;
  color: string;
  align: 'left' | 'center' | 'right';
  bold: boolean;
}

export interface DocTemplate {
  image_key: string;
  width: number;
  height: number;
  lines: DocLine[];
}

export type DocData = Record<string, string>;

export const DOC_FONTS = ['Sarabun', 'Charm', 'Srisakdi', 'Charmonman', 'Kanit', 'Prompt', 'Mitr', 'Chonburi', 'Itim', 'IBM Plex Sans Thai'];

export const DOC_VARS: { key: string; label: string }[] = [
  { key: 'name', label: 'ชื่อ-นามสกุล' },
  { key: 'school', label: 'โรงเรียน/สังกัด' },
  { key: 'division', label: 'รุ่น' },
  { key: 'award', label: 'รางวัล (อันดับ หรือ ผู้เข้าร่วม)' },
  { key: 'rank', label: 'อันดับ' },
  { key: 'event', label: 'ชื่องาน' },
  { key: 'date', label: 'วันที่จัด' },
  { key: 'venue', label: 'สถานที่' },
];

export const fillText = (text: string, data: DocData) => text.replace(/\{(\w+)\}/g, (_, k: string) => data[k] ?? '');

export function newLine(partial: Partial<DocLine> = {}): DocLine {
  return {
    id: Math.random().toString(36).slice(2, 9),
    text: '{name}',
    x: 0.5,
    y: 0.5,
    size: 40,
    font: 'Sarabun',
    color: '#1f2937',
    align: 'center',
    bold: true,
    ...partial,
  };
}

const imgCache = new Map<string, Promise<HTMLImageElement>>();
export function loadTemplateImage(key: string): Promise<HTMLImageElement> {
  let p = imgCache.get(key);
  if (!p) {
    p = new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => {
        imgCache.delete(key);
        reject(new Error('โหลดรูปแม่แบบไม่ได้'));
      };
      img.src = fileUrl(key);
    });
    imgCache.set(key, p);
  }
  return p;
}

/** ฟอนต์เกียรติบัตร: โหลดเมื่อสร้างหรือแก้เอกสารเท่านั้น (หน้าเว็บปกติไม่ต้องโหลด) */
const DOC_FONT_CSS =
  'https://fonts.googleapis.com/css2?family=Sarabun:wght@400;700&family=Charm:wght@400;700&family=Srisakdi:wght@400;700&family=Charmonman:wght@400;700&family=Kanit:wght@400;700&family=Prompt:wght@400;700&family=Mitr:wght@400;700&family=Chonburi&family=Itim&display=swap';
let docFontCss: Promise<void> | null = null;
export function loadDocFontCss(): Promise<void> {
  docFontCss ??= new Promise((resolve) => {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = DOC_FONT_CSS;
    link.onload = () => resolve();
    link.onerror = () => resolve();
    document.head.appendChild(link);
  });
  return docFontCss;
}

export async function ensureFonts(lines: DocLine[]) {
  if (!('fonts' in document)) return;
  await loadDocFontCss();
  await Promise.all(
    lines.map((l) => document.fonts.load(`${l.bold ? 700 : 400} 40px "${l.font}"`, 'กขคabc').catch(() => undefined)),
  );
}

/** วาดข้อความทุกบรรทัดลง context ขนาด w×h (ไม่วาดพื้นหลัง) */
export function drawLines(ctx: CanvasRenderingContext2D, tpl: DocTemplate, data: DocData, w: number, h: number, highlight?: string) {
  const unit = w / 1000;
  for (const l of tpl.lines) {
    const text = fillText(l.text, data);
    let px = l.size * unit;
    ctx.font = `${l.bold ? 700 : 400} ${px}px "${l.font}", "Sarabun", sans-serif`;
    const x = l.x * w;
    const y = l.y * h;
    const maxW = l.align === 'center' ? Math.min(x, w - x) * 2 * 0.96 : l.align === 'left' ? (w - x) * 0.96 : x * 0.96;
    const measured = ctx.measureText(text).width;
    if (measured > maxW && measured > 0) {
      // ชื่อยาวเกินกรอบ: ย่อตัวอักษรลงให้พอดี
      px *= maxW / measured;
      ctx.font = `${l.bold ? 700 : 400} ${px}px "${l.font}", "Sarabun", sans-serif`;
    }
    ctx.textAlign = l.align;
    ctx.textBaseline = 'middle';
    ctx.fillStyle = l.color;
    ctx.fillText(text, x, y);
    if (highlight === l.id) {
      const tw = ctx.measureText(text || ' ').width;
      const left = l.align === 'center' ? x - tw / 2 : l.align === 'left' ? x : x - tw;
      ctx.save();
      ctx.strokeStyle = '#2563eb';
      ctx.lineWidth = Math.max(1, 2 * unit);
      ctx.setLineDash([6 * unit, 4 * unit]);
      ctx.strokeRect(left - 6 * unit, y - px * 0.75, tw + 12 * unit, px * 1.5);
      ctx.restore();
    }
  }
}

/** พรีวิวบน canvas ที่แสดงบนหน้าจอ */
export async function renderPreview(canvas: HTMLCanvasElement, tpl: DocTemplate, data: DocData, highlight?: string) {
  const img = await loadTemplateImage(tpl.image_key);
  await ensureFonts(tpl.lines);
  const maxW = 1400;
  const scale = Math.min(1, maxW / tpl.width);
  canvas.width = Math.round(tpl.width * scale);
  canvas.height = Math.round(tpl.height * scale);
  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  drawLines(ctx, tpl, data, canvas.width, canvas.height, highlight);
}

async function overlayPng(tpl: DocTemplate, data: DocData): Promise<Uint8Array> {
  const canvas = document.createElement('canvas');
  // จำกัดความละเอียดไว้ที่ ~2500px เพื่อไม่ให้ไฟล์ใหญ่เกิน (ยังคมพอสำหรับพิมพ์ A4)
  const scale = Math.min(1, 2500 / tpl.width);
  canvas.width = Math.round(tpl.width * scale);
  canvas.height = Math.round(tpl.height * scale);
  drawLines(canvas.getContext('2d')!, tpl, data, canvas.width, canvas.height);
  const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/png'));
  if (!blob) throw new Error('สร้างภาพข้อความไม่ได้');
  return new Uint8Array(await blob.arrayBuffer());
}

/** สร้าง PDF (1 หน้าต่อ 1 คน) · รูปแม่แบบฝังครั้งเดียวแล้วใช้ซ้ำทุกหน้า ไฟล์จึงไม่ใหญ่ */
export async function buildPdf(tpl: DocTemplate, list: DocData[], onProgress?: (done: number, total: number) => void): Promise<Blob> {
  const { PDFDocument } = await import('pdf-lib');
  await ensureFonts(tpl.lines);
  const bytes = new Uint8Array(await (await fetch(fileUrl(tpl.image_key))).arrayBuffer());
  const pdf = await PDFDocument.create();
  const isPng = bytes[0] === 0x89 && bytes[1] === 0x50;
  const bg = isPng ? await pdf.embedPng(bytes) : await pdf.embedJpg(bytes);
  // ขนาดหน้า: ด้านกว้างเท่า A4 (595pt แนวตั้ง / 842pt แนวนอน) สัดส่วนตามรูป
  const pageW = tpl.width >= tpl.height ? 842 : 595;
  const pageH = (pageW * tpl.height) / tpl.width;
  for (let i = 0; i < list.length; i++) {
    const page = pdf.addPage([pageW, pageH]);
    page.drawImage(bg, { x: 0, y: 0, width: pageW, height: pageH });
    const ov = await pdf.embedPng(await overlayPng(tpl, list[i]));
    page.drawImage(ov, { x: 0, y: 0, width: pageW, height: pageH });
    onProgress?.(i + 1, list.length);
  }
  const out = await pdf.save();
  return new Blob([out as BlobPart], { type: 'application/pdf' });
}

export const isTemplateReady = (t: DocTemplate | null | undefined): t is DocTemplate => !!t?.image_key && t.lines.length > 0;
