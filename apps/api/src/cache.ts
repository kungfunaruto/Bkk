// แคชผลลัพธ์ของหน้าสาธารณะไว้ในหน่วยความจำของ Worker (แยกแต่ละ instance)
// - ลดการอ่าน D1 ให้อยู่ในโควตาฟรี (5 ล้านแถว/วัน) และตอบเร็วขึ้นตอนคนเข้าพร้อมกัน
// - คนที่ขอพร้อมกันใช้ผลจาก query เดียวกัน (เก็บเป็น Promise)
// - ทุกคำขอที่ไม่ใช่ GET (สมัคร แก้ไขหลังบ้าน ฯลฯ) ล้างแคชของ instance นั้นทันที
const store = new Map<string, { exp: number; val: Promise<unknown> }>();

export function cached<T>(key: string, ttlMs: number, fn: () => Promise<T>): Promise<T> {
  const now = Date.now();
  const hit = store.get(key);
  if (hit && hit.exp > now) return hit.val as Promise<T>;
  if (store.size > 300) for (const [k, v] of store) if (v.exp <= now) store.delete(k);
  const val = fn();
  store.set(key, { exp: now + ttlMs, val });
  // ผลที่ error (เช่น 404 / ยังไม่ประกาศ) ไม่เก็บไว้
  val.catch(() => {
    if (store.get(key)?.val === val) store.delete(key);
  });
  return val;
}

export function clearCache(): void {
  store.clear();
}
