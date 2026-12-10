import type { Prizes } from './lib/prizes';
import type { DocTemplate } from './lib/doc';
import type { RegStatus } from './lib/format';

// ตอนพัฒนาใช้ proxy ของ Vite · ตอนใช้จริงหน้าเว็บกับ API อยู่โดเมนเดียวกัน
const BASE = (import.meta.env.VITE_API_BASE as string | undefined) ?? '';

const ADMIN_KEY = 'bkk_admin_token';
const ACC_KEY = 'bkk_account_token';

function safeGet(k: string): string | null {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
}
function safeSet(k: string, v: string | null) {
  try {
    if (v === null) localStorage.removeItem(k);
    else localStorage.setItem(k, v);
  } catch {
    /* โหมดส่วนตัวบางเบราว์เซอร์เขียนไม่ได้ ใช้ต่อได้แค่ในหน้านี้ */
  }
}

export const tokens = {
  admin: () => safeGet(ADMIN_KEY),
  setAdmin: (t: string | null) => safeSet(ADMIN_KEY, t),
  account: () => safeGet(ACC_KEY),
  setAccount: (t: string | null) => {
    safeSet(ACC_KEY, t);
    window.dispatchEvent(new Event('bkk-account'));
  },
};

export class ApiError extends Error {
  constructor(public status: number, message: string, public code?: string) {
    super(message);
  }
}

type Auth = 'none' | 'admin' | 'account';

// ข้อมูลสาธารณะที่ไม่ค่อยเปลี่ยน: จำไว้ในหน้าเว็บ 30 วินาที (ลดคำขอซ้ำตอนสลับหน้า ให้อยู่ในโควตาฟรี)
// ส่งข้อมูลใด ๆ (สมัคร / แก้หลังบ้าน) แล้วล้างทันที
const MEMO_MS = 30_000;
const memo = new Map<string, { exp: number; p: Promise<unknown> }>();
const memoable = (method: string, path: string, auth: Auth) =>
  method === 'GET' && auth === 'none' && /^\/api\/(site|products|faq|news|events)(\/|\?|$)/.test(path) && !path.includes('/certificates');

async function request<T>(method: string, path: string, body?: unknown, auth: Auth = 'none'): Promise<T> {
  if (memoable(method, path, auth)) {
    const hit = memo.get(path);
    if (hit && hit.exp > Date.now()) return hit.p as Promise<T>;
    const p = send<T>(method, path, body, auth);
    memo.set(path, { exp: Date.now() + MEMO_MS, p });
    p.catch(() => memo.delete(path));
    return p;
  }
  if (method !== 'GET') memo.clear();
  return send<T>(method, path, body, auth);
}

/** ส่งคำขอ: หมดเวลา 20 วินาที (อัปโหลดไฟล์ 60 วินาที) ไม่ปล่อยให้หน้าค้าง · GET ลองใหม่ 1 ครั้งถ้าเน็ตหลุด/เซิร์ฟเวอร์ไม่ว่าง */
async function send<T>(method: string, path: string, body: unknown, auth: Auth, retry = method === 'GET'): Promise<T> {
  const headers: Record<string, string> = {};
  const tok = auth === 'admin' ? tokens.admin() : auth === 'account' ? tokens.account() : null;
  if (tok) headers.authorization = `Bearer ${tok}`;
  let payload: BodyInit | undefined;
  if (body instanceof FormData) payload = body;
  else if (body !== undefined) {
    headers['content-type'] = 'application/json';
    payload = JSON.stringify(body);
  }
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), body instanceof FormData ? 60_000 : 20_000);
  let res: Response;
  try {
    res = await fetch(BASE + path, { method, headers, body: payload, signal: ctrl.signal });
  } catch {
    clearTimeout(timer);
    if (retry && !ctrl.signal.aborted) return wait(800).then(() => send<T>(method, path, body, auth, false));
    throw new ApiError(0, ctrl.signal.aborted ? 'เซิร์ฟเวอร์ตอบช้า กรุณาลองใหม่อีกครั้ง' : 'เชื่อมต่อไม่ได้ ตรวจสอบอินเทอร์เน็ตแล้วลองใหม่');
  }
  clearTimeout(timer);
  if (retry && (res.status === 502 || res.status === 503 || res.status === 504)) return wait(800).then(() => send<T>(method, path, body, auth, false));
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 && auth === 'admin') tokens.setAdmin(null);
    if (res.status === 401 && auth === 'account' && data.code === 'login_required') tokens.setAccount(null);
    if (res.status === 429 && !data.error) throw new ApiError(429, 'มีผู้ใช้งานจำนวนมากในขณะนี้ กรุณาลองใหม่ภายหลัง');
    throw new ApiError(res.status, data.error || 'เกิดข้อผิดพลาด', data.code);
  }
  return data as T;
}
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export const fileUrl = (key: string | null | undefined) => (key ? `${BASE}/api/files/${key}` : '');

// ---------- ชนิดข้อมูล ----------

export interface Site {
  /** หน้าแรก: หัวข้อใหญ่ / คำแนะนำบริษัท / บริการ 4 ช่อง (ชื่อว่าง = ไม่แสดง) */
  home_title: string;
  home_intro: string;
  svc1_title: string;
  svc1_text: string;
  svc2_title: string;
  svc2_text: string;
  svc3_title: string;
  svc3_text: string;
  svc4_title: string;
  svc4_text: string;
  site_name: string;
  site_tagline: string;
  promptpay_id: string;
  promptpay_name: string;
  contact_phone: string;
  contact_line: string;
  contact_facebook: string;
  contact_email: string;
}

export type EventStatus = 'draft' | 'published' | 'finished';

export interface EventSummary {
  id: number;
  slug: string;
  name: string;
  status: EventStatus;
  event_date: string | null;
  event_end_date: string | null;
  venue: string;
  summary: string;
  poster_key: string | null;
  reg_open_at: string | null;
  reg_close_at: string | null;
  reg_open: boolean;
  /** ปักหมุด: ขึ้นก่อนในรายการ และเป็นงานเด่นบนหน้าแรก */
  pinned: boolean;
  cert_published: boolean;
  /** ที่ว่างเหลือ (เฉพาะงานที่กำหนดจำนวนรับรวมและยังเปิดรับ) ใช้บอก "เต็มแล้ว" */
  seats_left: number | null;
}

export interface Division {
  id: number;
  name: string;
  /** กีฬา (กลุ่มของรุ่น) เช่น ครอสเวิร์ด เอแม็ท คำคม */
  sport: string;
  description: string;
  /** รุ่นเดี่ยว = ต่อคน · รุ่นทีม = ต่อทีม */
  fee: number;
  /** รุ่นเดี่ยวนับคน · รุ่นทีมนับทีม */
  capacity: number | null;
  /** 1 = เดี่ยว · 2 = คู่ · 3+ = ทีม */
  team_size: number;
  /** 1 = รุ่นนักเรียน บังคับกรอกโรงเรียน/สถาบัน · 0 = ประชาชนทั่วไป ไม่บังคับ */
  school_required: number;
  taken: number;
}

export interface Attachment {
  key: string;
  name: string;
}

export interface EventDetail {
  id: number;
  slug: string;
  name: string;
  status: EventStatus;
  event_date: string | null;
  event_end_date: string | null;
  venue: string;
  summary: string;
  description: string;
  poster_key: string | null;
  reg_open_at: string | null;
  reg_close_at: string | null;
  reg_closed: boolean;
  reg_open: boolean;
  /** วันประกาศรายชื่อผู้สมัคร (null = ยังไม่ประกาศ) */
  list_publish_at: string | null;
  list_published: boolean;
  allow_multi_division: boolean;
  /** จำนวนผู้เข้าแข่งขันสูงสุดทั้งงาน (คน) */
  capacity: number | null;
  seats_taken?: number | null;
  payment_note: string;
  pinned: boolean;
  cert_published: boolean;
  cert_default_award: string;
  cert_template: DocTemplate | null;
  /** null = ทุกคนได้ "อันดับที่ N" ของตัวเอง · N = เฉพาะอันดับ 1–N ที่เหลือได้ cert_default_award */
  cert_rank_limit: number | null;
  coach_cert_template: DocTemplate | null;
  coach_cert_award: string;
  /** ตารางเงินรางวัล (null = ไม่มี) */
  prizes: Prizes | null;
  results: string;
  gallery: string[];
  attachments: Attachment[];
  divisions: Division[];
  news?: { id: number; title: string; cover_key: string | null; published_at: string }[];
  /** ผู้ได้อันดับ 1 ของแต่ละรุ่น (เฉพาะงานที่จบแล้ว) */
  winners?: { division_id: number; names: string[]; school: string }[];
}

export interface ListEntry {
  id: number;
  division_id: number;
  /** เลขทีม (ใช้จัดกลุ่มเท่านั้น) */
  team: number | null;
  name: string;
  school: string;
}

export interface CertEntry {
  /** player = ผู้เข้าแข่งขัน · coach = ครูผู้ฝึกสอน */
  kind: 'player' | 'coach';
  id: number;
  event_id: number;
  name: string;
  school: string;
  award: string;
  place: number | null;
  division_name: string;
  sport: string;
}

export interface CertPage {
  total: number;
  /** พบมากกว่า 300 รายการ (แสดงแค่ 300) */
  more: boolean;
  page: number;
  per_page: number;
  items: CertEntry[];
}

/** ข้อมูลงานที่ใช้สร้างเกียรติบัตร (หน้าค้นหาเกียรติบัตรทุกงาน) */
export type CertEvent = Pick<
  EventDetail,
  | 'slug'
  | 'name'
  | 'event_date'
  | 'event_end_date'
  | 'venue'
  | 'cert_default_award'
  | 'cert_rank_limit'
  | 'cert_template'
  | 'coach_cert_award'
  | 'coach_cert_template'
>;

export interface Product {
  id: number;
  name: string;
  description: string;
  /** บาท · null = ไม่แสดงราคา */
  price: number | null;
  image_key: string | null;
}

/** หน้ารายละเอียดสินค้า */
export interface ProductDetail extends Product {
  /** รูปเพิ่มเติม (ไม่รวมรูปหลัก) */
  images: string[];
}

export interface NewsItem {
  id: number;
  title: string;
  body: string;
  cover_key: string | null;
  pinned: number;
  published: number;
  published_at: string;
  event_id: number | null;
  event_slug?: string | null;
  event_name?: string | null;
}

export interface RegParticipant {
  id: number;
  prefix: string;
  first_name: string;
  last_name: string;
  school: string;
  division_name: string;
  sport: string;
  fee: number;
  award: string;
  place: number | null;
  team: { code: string; size: number; paid: boolean; creator: boolean; others: { name: string; school: string }[] } | null;
}

export interface Registration {
  code: string;
  status: RegStatus;
  amount: number;
  contact_name: string;
  contact_phone: string;
  affiliation: string;
  note: string;
  has_slip: boolean;
  slip_uploaded_at: string | null;
  /** กำหนดส่งสลิป (สมัคร + 15 นาที) · null = ไม่มีกำหนด (ส่งสลิปแล้ว / ไม่ต้องจ่าย) */
  pay_deadline: string | null;
  reject_reason: string;
  created_at: string;
  participants: RegParticipant[];
  event: Pick<
    EventDetail,
    | 'slug'
    | 'name'
    | 'status'
    | 'event_date'
    | 'event_end_date'
    | 'venue'
    | 'payment_note'
    | 'cert_published'
    | 'cert_default_award'
    | 'cert_rank_limit'
    | 'cert_template'
  >;
  promptpay_id: string;
  promptpay_name: string;
}

export interface Account {
  id: number;
  phone: string;
  contact_name: string;
  email: string;
  affiliation: string;
}

export interface Person {
  id: number;
  prefix: string;
  first_name: string;
  last_name: string;
  school: string;
  last_divisions: string[];
}

export interface MyRegistration {
  code: string;
  status: RegStatus;
  amount: number;
  created_at: string;
  pay_deadline: string | null;
  reject_reason: string;
  event_name: string;
  event_slug: string;
  event_status: EventStatus;
  participants: { name: string; division_name: string; sport: string; person_id: number | null; team_code: string | null }[];
}

export interface Me {
  account: Account;
  people: Person[];
  registrations: MyRegistration[];
}

/** รุ่นทีม: new = คนแรกของทีม · with = สมาชิกอีกคนของทีม (กรอกในใบสมัครเดียวกัน) */
export type TeamMode = 'new' | 'with';

export interface RegisterInput {
  contact?: { name?: string; phone?: string; email?: string; affiliation?: string };
  pin?: string;
  /** ลืม PIN: สมัครโดยไม่เข้าระบบ ใบสมัครผูกกับบัญชีของเบอร์นี้ */
  no_login?: boolean;
  consent?: boolean;
  note?: string;
  participants: {
    person_id?: number | null;
    prefix: string;
    first_name: string;
    last_name: string;
    school: string;
    division_id: number;
    team_mode?: TeamMode;
    team_with?: number;
  }[];
}

// ---------- คำถามที่พบบ่อย ----------

/** register = การสมัคร · ที่เหลือเป็นหมวดย่อยของ "การแข่งขัน" (competition = ทั่วไป) */
export type FaqCategory = 'register' | 'competition' | 'crossword' | 'amath' | 'kumkom';
export const COMPETITION_TOPICS: FaqCategory[] = ['competition', 'crossword', 'amath', 'kumkom'];
/** ชื่อสั้น: การสมัคร · ทั่วไป · ครอสเวิร์ด · เอแม็ท · คำคม */
export const FAQ_TOPIC_LABEL: Record<FaqCategory, string> = {
  register: 'การสมัคร',
  competition: 'ทั่วไป',
  crossword: 'ครอสเวิร์ด',
  amath: 'เอแม็ท',
  kumkom: 'คำคม',
};
/** ชื่อเต็ม เช่น "การแข่งขัน · เอแม็ท" */
export const faqCategoryLabel = (c: FaqCategory) => (c === 'register' ? 'การสมัคร' : `การแข่งขัน · ${FAQ_TOPIC_LABEL[c]}`);

export interface FaqItem {
  id: number;
  category: FaqCategory;
  question: string;
  answer: string;
}

export interface AdminFaqItem extends FaqItem {
  published: number;
  sort_order: number;
  /** user = ผู้ใช้ส่งมา · admin = ผู้จัดเพิ่มเอง */
  source: 'user' | 'admin';
  asker_name: string;
  asker_contact: string;
  /** new = ยังไม่จัดการ · done = จัดการแล้ว */
  status: 'new' | 'done';
  created_at: string;
  answered_at: string | null;
}

// ---------- สาธารณะ ----------

export const api = {
  site: () => request<Site>('GET', '/api/site'),
  products: () => request<Product[]>('GET', '/api/products'),
  product: (id: string | number) => request<ProductDetail>('GET', `/api/products/${id}`),
  /** ค้นเกียรติบัตรทุกงานด้วยชื่อ (หน้าละ 10) */
  certificatesAll: (q: string, page = 1) =>
    request<CertPage & { events: Record<number, CertEvent> }>('GET', `/api/certificates?q=${encodeURIComponent(q)}&page=${page}`),
  events: () => request<EventSummary[]>('GET', '/api/events'),
  event: (slug: string) => request<EventDetail>('GET', `/api/events/${encodeURIComponent(slug)}`),
  eventList: (slug: string) => request<ListEntry[]>('GET', `/api/events/${encodeURIComponent(slug)}/list`),
  certificates: (slug: string, q: string, page = 1) =>
    request<CertPage>('GET', `/api/events/${encodeURIComponent(slug)}/certificates?q=${encodeURIComponent(q)}&page=${page}`),
  news: (limit = 20) => request<NewsItem[]>('GET', `/api/news?limit=${limit}`),
  newsItem: (id: string) => request<NewsItem>('GET', `/api/news/${encodeURIComponent(id)}`),
  faq: () => request<FaqItem[]>('GET', '/api/faq'),
  askFaq: (b: { category: FaqCategory; question: string; name: string; contact: string; website: string }) =>
    request<{ ok: true }>('POST', '/api/faq', b),
  /** ตรวจคำทีละคำ (ฐานคำอยู่หลังบ้าน) en = Collins Scrabble Words 2024, th = ฐานคำคำคม */
  checkWord: (lang: 'en' | 'th', w: string) =>
    request<{ word: string; found: boolean; count: number }>('GET', `/api/words/check?lang=${lang}&w=${encodeURIComponent(w)}`),
  lookup: (phone: string) =>
    request<{
      has_account: boolean;
      registrations: {
        status: RegStatus;
        amount: number;
        created_at: string;
        pay_deadline: string | null;
        event_name: string;
        event_slug: string;
        participant_count: number;
      }[];
    }>('GET', `/api/lookup?phone=${encodeURIComponent(phone)}`),
  registration: (code: string) => request<Registration>('GET', `/api/registrations/${encodeURIComponent(code)}`),
  /** ยกเลิกใบสมัครเอง (เฉพาะใบที่ยังไม่ส่งสลิป) */
  cancelRegistration: (code: string) => request<{ ok: true }>('POST', `/api/registrations/${encodeURIComponent(code)}/cancel`),
  /** นับผู้เข้าชม 1 ครั้งต่อแท็บ (ไม่รอผล ไม่ล้างข้อมูลที่จำไว้) */
  hit: () => {
    try {
      if (!navigator.sendBeacon?.(BASE + '/api/hit')) void fetch(BASE + '/api/hit', { method: 'POST', keepalive: true }).catch(() => {});
    } catch {
      /* ไม่เป็นไร */
    }
  },
  uploadSlip: (code: string, file: Blob) => {
    const fd = new FormData();
    fd.append('file', file, 'slip.jpg');
    return request<{ ok: true }>('POST', `/api/registrations/${encodeURIComponent(code)}/slip`, fd);
  },
  register: (slug: string, body: RegisterInput) =>
    request<{ code: string; status: RegStatus; amount: number; pay_deadline: string | null; token?: string; account?: Account }>(
      'POST',
      `/api/events/${encodeURIComponent(slug)}/register`,
      body,
      'account',
    ),

  // บัญชีผู้สมัคร
  checkPhone: (phone: string) => request<{ exists: boolean; need_new_pin: boolean }>('POST', '/api/account/check-phone', { phone }),
  login: (phone: string, pin: string) => request<{ token: string; account: Account }>('POST', '/api/account/login', { phone, pin }),
  /** หลังผู้จัดรีเซ็ต PIN: ตั้ง PIN ใหม่เอง */
  newPin: (phone: string, new_pin: string) => request<{ token: string; account: Account }>('POST', '/api/account/new-pin', { phone, new_pin }),
  me: () => request<Me>('GET', '/api/account/me', undefined, 'account'),
  updateMe: (b: { contact_name: string; email: string; affiliation: string }) => request('PUT', '/api/account/me', b, 'account'),
  addPerson: (b: Omit<Person, 'id' | 'last_divisions'>) => request<{ id: number }>('POST', '/api/account/people', b, 'account'),
  updatePerson: (id: number, b: Omit<Person, 'id' | 'last_divisions'>) => request('PUT', `/api/account/people/${id}`, b, 'account'),
  removePerson: (id: number) => request('DELETE', `/api/account/people/${id}`, undefined, 'account'),
  changePin: (current_pin: string, new_pin: string) =>
    request<{ token: string }>('POST', '/api/account/pin', { current_pin, new_pin }, 'account'),
  changePhone: (pin: string, new_phone: string) =>
    request<{ ok: true; phone: string }>('POST', '/api/account/phone', { pin, new_phone }, 'account'),
};

// ---------- ผู้จัด ----------

export interface DivisionStat {
  id: number;
  name: string;
  sport: string;
  team_size: number;
  capacity: number | null;
  paid: number;
  review: number;
  awaiting: number;
  teams: number;
}
export interface AdminStats {
  visitors: { today: number; d7: number; d30: number; visitors: number; visits: number; since: string | null; days: { day: string; visitors: number; visits: number }[] };
  accounts: { total: number; today: number; active30: number; new30: number };
  people: number;
  entries: { paid: number; pending_review: number; awaiting_payment: number };
  sports: { sport: string; total: number; paid: number }[];
  events: {
    id: number;
    name: string;
    status: EventStatus;
    event_date: string | null;
    capacity: number | null;
    regs: number;
    accounts: number;
    schools: number;
    paid_total: number;
    divisions: DivisionStat[];
  }[];
}

export interface AdminEventRow {
  id: number;
  slug: string;
  name: string;
  status: EventStatus;
  event_date: string | null;
  reg_open_at: string | null;
  reg_close_at: string | null;
  reg_closed: number;
  cert_published: number;
  pinned: number;
  capacity: number | null;
  reg_count: number;
  participant_count: number;
  pending_count: number;
  paid_total: number;
}

export interface AdminParticipant {
  id: number;
  registration_id: number;
  division_id: number;
  division_name: string;
  sport: string;
  team_size: number;
  team_id: number | null;
  team_code: string | null;
  person_id: number | null;
  prefix: string;
  first_name: string;
  last_name: string;
  school: string;
  fee: number;
  award: string;
  place: number | null;
}

export interface AdminRegistration {
  id: number;
  event_id: number;
  event_name?: string;
  account_id: number | null;
  code: string;
  contact_name: string;
  contact_phone: string;
  contact_email: string;
  affiliation: string;
  note: string;
  amount: number;
  status: RegStatus;
  slip_key: string | null;
  slip_uploaded_at: string | null;
  reject_reason: string;
  reviewed_at: string | null;
  created_at: string;
  participants: AdminParticipant[];
}

export interface AdminAccount {
  id: number;
  phone: string;
  contact_name: string;
  email: string;
  affiliation: string;
  locked_until: string | null;
  pin_reset_until: string | null;
  created_at: string;
  people_count: number;
  reg_count: number;
}

export type AdminEvent = EventDetail;

/** นักกีฬา 1 คน (รวมทุกงาน ระบุตัวด้วยชื่อ-นามสกุล) · วันที่เป็น YYYY-MM-DD */
export interface Athlete {
  name: string;
  school: string;
  /** รุ่นในงานล่าสุด */
  divisions: string[];
  sports: Record<string, { first: string; last: string }>;
  first: string;
  last: string;
  first_event: number;
  last_event: number;
  event_count: number;
}
export interface AthleteData {
  athletes: Athlete[];
  events: { id: number; name: string; day: string; athletes: number; new: number }[];
}

export type TemplateKind = 'divisions' | 'prizes' | 'certificates';
export interface SavedTemplate<T = unknown> {
  id: number;
  kind: TemplateKind;
  name: string;
  data: T;
  created_at: string;
  updated_at: string;
}

export interface Coach {
  id?: number;
  name: string;
  school: string;
  /** ว่าง = ใช้ข้อความรางวัลครูของงาน */
  award: string;
}

export interface AdminProduct extends Product {
  images: string[];
  sort_order: number;
  published: number;
}

export const admin = {
  login: (password: string) => request<{ token: string }>('POST', '/api/admin/login', { password }),
  stats: () => request<AdminStats>('GET', '/api/admin/stats', undefined, 'admin'),
  athletes: () => request<AthleteData>('GET', '/api/admin/athletes', undefined, 'admin'),
  events: () => request<AdminEventRow[]>('GET', '/api/admin/events', undefined, 'admin'),
  createEvent: (name: string) => request<{ id: number }>('POST', '/api/admin/events', { name }, 'admin'),
  event: (id: number) => request<AdminEvent>('GET', `/api/admin/events/${id}`, undefined, 'admin'),
  updateEvent: (id: number, b: Record<string, unknown>) => request('PUT', `/api/admin/events/${id}`, b, 'admin'),
  deleteEvent: (id: number) => request('DELETE', `/api/admin/events/${id}`, undefined, 'admin'),
  saveDivisions: (id: number, divisions: Partial<Division>[]) =>
    request<{ divisions: Division[] }>('PUT', `/api/admin/events/${id}/divisions`, { divisions }, 'admin'),
  registrations: (id: number) => request<AdminRegistration[]>('GET', `/api/admin/events/${id}/registrations`, undefined, 'admin'),
  saveAwards: (id: number, awards: { id: number; award: string }[]) => request('PUT', `/api/admin/events/${id}/awards`, { awards }, 'admin'),
  savePlaces: (id: number, places: { id: number; place: number | null }[], clear_divisions: number[] = []) =>
    request('PUT', `/api/admin/events/${id}/places`, { places, clear_divisions }, 'admin'),
  coaches: (id: number) => request<Coach[]>('GET', `/api/admin/events/${id}/coaches`, undefined, 'admin'),
  saveCoaches: (id: number, coaches: Omit<Coach, 'id'>[]) =>
    request<{ count: number }>('PUT', `/api/admin/events/${id}/coaches`, { coaches }, 'admin'),
  products: () => request<AdminProduct[]>('GET', '/api/admin/products', undefined, 'admin'),
  createProduct: (b: Omit<AdminProduct, 'id'>) => request<{ id: number }>('POST', '/api/admin/products', b, 'admin'),
  updateProduct: (id: number, b: Omit<AdminProduct, 'id'>) => request('PUT', `/api/admin/products/${id}`, b, 'admin'),
  deleteProduct: (id: number) => request('DELETE', `/api/admin/products/${id}`, undefined, 'admin'),
  pending: () => request<AdminRegistration[]>('GET', '/api/admin/pending', undefined, 'admin'),
  setStatus: (id: number, status: RegStatus, reason?: string) =>
    request('POST', `/api/admin/registrations/${id}/status`, { status, reason }, 'admin'),
  updateRegistration: (id: number, b: { contact_name: string; contact_email: string; affiliation: string; note: string }) =>
    request('PUT', `/api/admin/registrations/${id}`, b, 'admin'),
  slipBlob: async (id: number) => {
    const res = await fetch(`${BASE}/api/admin/registrations/${id}/slip`, { headers: { authorization: `Bearer ${tokens.admin()}` } });
    if (!res.ok) throw new ApiError(res.status, 'เปิดสลิปไม่ได้');
    return res.blob();
  },
  updateParticipant: (id: number, b: Partial<AdminParticipant>) => request('PUT', `/api/admin/participants/${id}`, b, 'admin'),
  accounts: (q: string) => request<AdminAccount[]>('GET', `/api/admin/accounts?q=${encodeURIComponent(q)}`, undefined, 'admin'),
  resetPin: (id: number) => request<{ until: string }>('POST', `/api/admin/accounts/${id}/reset-pin`, undefined, 'admin'),
  setPhone: (id: number, phone: string) => request<{ phone: string }>('PUT', `/api/admin/accounts/${id}/phone`, { phone }, 'admin'),
  news: () => request<(NewsItem & { event_name: string | null })[]>('GET', '/api/admin/news', undefined, 'admin'),
  templates: (kind?: TemplateKind) => request<SavedTemplate[]>('GET', `/api/admin/templates${kind ? `?kind=${kind}` : ''}`, undefined, 'admin'),
  saveTemplate: (kind: TemplateKind, name: string, data: unknown) =>
    request<{ id: number; replaced: boolean }>('POST', '/api/admin/templates', { kind, name, data }, 'admin'),
  renameTemplate: (id: number, name: string) => request('PUT', `/api/admin/templates/${id}`, { name }, 'admin'),
  deleteTemplate: (id: number) => request('DELETE', `/api/admin/templates/${id}`, undefined, 'admin'),
  savePins: (events: number[], news: number[]) => request<{ ok: true }>('PUT', '/api/admin/pins', { events, news }, 'admin'),
  createNews: (b: Record<string, unknown>) => request<{ id: number }>('POST', '/api/admin/news', b, 'admin'),
  updateNews: (id: number, b: Record<string, unknown>) => request('PUT', `/api/admin/news/${id}`, b, 'admin'),
  deleteNews: (id: number) => request('DELETE', `/api/admin/news/${id}`, undefined, 'admin'),
  faq: () => request<AdminFaqItem[]>('GET', '/api/admin/faq', undefined, 'admin'),
  createFaq: (b: Record<string, unknown>) => request<{ id: number }>('POST', '/api/admin/faq', b, 'admin'),
  updateFaq: (id: number, b: Record<string, unknown>) => request('PUT', `/api/admin/faq/${id}`, b, 'admin'),
  deleteFaq: (id: number) => request('DELETE', `/api/admin/faq/${id}`, undefined, 'admin'),
  settings: () => request<Record<string, string>>('GET', '/api/admin/settings', undefined, 'admin'),
  saveSettings: (b: Record<string, string>) => request('PUT', '/api/admin/settings', b, 'admin'),
  upload: (file: Blob, name = 'file') => {
    const fd = new FormData();
    fd.append('file', file, name);
    return request<{ key: string; name: string; type: string }>('POST', '/api/admin/upload', fd, 'admin');
  },
};
