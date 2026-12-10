import { hashIp } from './auth';
import { cached } from './cache';
import { audit, fail, intOrNull, json, need, nowIso, readJson, str, type Ctx } from './http';

/**
 * หมวดของคำถามที่พบบ่อย
 * register = การสมัคร · การแข่งขันแยกย่อย: competition = ทั่วไป, crossword = ครอสเวิร์ด, amath = เอแม็ท, kumkom = คำคม
 */
const CATEGORIES = ['register', 'competition', 'crossword', 'amath', 'kumkom'] as const;
type Category = (typeof CATEGORIES)[number];
const category = (v: unknown): Category => (CATEGORIES.includes(v as Category) ? (v as Category) : 'register');

/** ส่งได้ไม่เกินกี่คำถามต่อเครื่องต่อชั่วโมง · และรวมทั้งเว็บต่อวัน (กันสแปมเต็มฐานข้อมูล) */
const PER_IP_HOUR = 5;
const ALL_PER_DAY = 300;

interface FaqRow {
  id: number;
  category: Category;
  question: string;
  answer: string;
  published: number;
  sort_order: number;
  source: 'user' | 'admin';
  asker_name: string;
  asker_contact: string;
  ip_hash: string;
  status: 'new' | 'done';
  created_at: string;
  answered_at: string | null;
}

// ---------- สาธารณะ ----------

export async function listFaq({ env }: Ctx) {
  return json(
    await cached('faq', 60_000, async () => {
      const { results } = await env.DB.prepare(
        `SELECT id, category, question, answer FROM faq
         WHERE published = 1 AND answer != ''
         ORDER BY category, sort_order, id`,
      ).all();
      return results;
    }),
  );
}

export async function askFaq(ctx: Ctx) {
  const b = await readJson<Record<string, unknown>>(ctx.req);
  // ช่องดักบอต: คนจริงมองไม่เห็นช่องนี้ ถ้ามีค่าแปลว่าเป็นบอต ตอบเหมือนสำเร็จแต่ไม่บันทึก
  if (str(b.website)) return json({ ok: true });
  const question = need(b.question, 'คำถาม', 1000);
  if (question.length < 5) fail(400, 'กรุณาพิมพ์คำถามให้ละเอียดขึ้นอีกนิด');
  const ipHash = await hashIp(ctx.ip, ctx.env.TOKEN_SECRET);
  const hourAgo = new Date(Date.now() - 3600_000).toISOString();
  const dayAgo = new Date(Date.now() - 86400_000).toISOString();
  const c = await ctx.env.DB.prepare(
    `SELECT
       (SELECT COUNT(*) FROM faq WHERE ip_hash = ?1 AND created_at > ?2) AS mine,
       (SELECT COUNT(*) FROM faq WHERE source = 'user' AND created_at > ?3) AS everyone`,
  )
    .bind(ipHash, hourAgo, dayAgo)
    .first<{ mine: number; everyone: number }>();
  if ((c?.mine ?? 0) >= PER_IP_HOUR) fail(429, 'ส่งคำถามหลายครั้งแล้ว กรุณารอสักครู่แล้วลองใหม่ หรือติดต่อผู้จัดโดยตรง');
  if ((c?.everyone ?? 0) >= ALL_PER_DAY) fail(429, 'วันนี้มีคำถามเข้ามามากแล้ว กรุณาติดต่อผู้จัดโดยตรง');
  const r = await ctx.env.DB.prepare(
    `INSERT INTO faq (category, question, asker_name, asker_contact, ip_hash, source, status, created_at)
     VALUES (?, ?, ?, ?, ?, 'user', 'new', ?)`,
  )
    .bind(category(b.category), question, str(b.name, 100), str(b.contact, 150), ipHash, nowIso())
    .run();
  await audit(ctx.env, 'public', 'faq_ask', 'faq', Number(r.meta.last_row_id));
  return json({ ok: true });
}

// ---------- ผู้จัด ----------

export async function adminListFaq({ env }: Ctx) {
  const { results } = await env.DB.prepare(
    `SELECT id, category, question, answer, published, sort_order, source, asker_name, asker_contact, status, created_at, answered_at
     FROM faq ORDER BY (status = 'new') DESC, created_at DESC`,
  ).all();
  return json(results);
}

function faqFields(b: Record<string, unknown>) {
  const f = {
    category: category(b.category),
    question: need(b.question, 'คำถาม', 1000),
    answer: str(b.answer, 10_000),
    published: b.published ? 1 : 0,
    sort_order: intOrNull(b.sort_order) ?? 0,
  };
  if (f.published && !f.answer) fail(400, 'ใส่คำตอบก่อนเผยแพร่');
  return f;
}

export async function adminCreateFaq(ctx: Ctx) {
  const f = faqFields(await readJson(ctx.req));
  const now = nowIso();
  const r = await ctx.env.DB.prepare(
    `INSERT INTO faq (category, question, answer, published, sort_order, source, status, created_at, answered_at)
     VALUES (?, ?, ?, ?, ?, 'admin', 'done', ?, ?)`,
  )
    .bind(f.category, f.question, f.answer, f.published, f.sort_order, now, f.answer ? now : null)
    .run();
  await audit(ctx.env, 'admin', 'faq_create', 'faq', Number(r.meta.last_row_id));
  return json({ id: r.meta.last_row_id });
}

export async function adminUpdateFaq(ctx: Ctx) {
  const id = Number(ctx.params.id);
  const b = await readJson<Record<string, unknown>>(ctx.req);
  const f = faqFields(b);
  const cur = await ctx.env.DB.prepare('SELECT * FROM faq WHERE id = ?').bind(id).first<FaqRow>();
  if (!cur) return fail(404, 'ไม่พบคำถาม');
  // มีคำตอบหรือเผยแพร่แล้ว = จัดการแล้ว · ผู้จัดกด "ทำเครื่องหมายว่ายังไม่จัดการ" ได้
  const status = b.status === 'new' ? 'new' : b.status === 'done' || f.answer || f.published ? 'done' : cur.status;
  const answeredAt = f.answer && f.answer !== cur.answer ? nowIso() : f.answer ? cur.answered_at : null;
  await ctx.env.DB.prepare(
    'UPDATE faq SET category = ?, question = ?, answer = ?, published = ?, sort_order = ?, status = ?, answered_at = ? WHERE id = ?',
  )
    .bind(f.category, f.question, f.answer, f.published, f.sort_order, status, answeredAt, id)
    .run();
  await audit(ctx.env, 'admin', 'faq_update', 'faq', id, f.published ? 'published' : '');
  return json({ ok: true });
}

export async function adminDeleteFaq(ctx: Ctx) {
  const id = Number(ctx.params.id);
  await ctx.env.DB.prepare('DELETE FROM faq WHERE id = ?').bind(id).run();
  await audit(ctx.env, 'admin', 'faq_delete', 'faq', id);
  return json({ ok: true });
}
