export interface Env {
  DB: D1Database;
  FILES: R2Bucket;
  /** รหัสผ่านผู้จัด (secret) */
  ADMIN_PASSWORD: string;
  /** ใช้เซ็น token ของแอดมินและผู้สมัคร (secret) · เปลี่ยนแล้วทุกคนต้องล็อกอินใหม่ */
  TOKEN_SECRET: string;
  /** ใช้ hash PIN (secret) · ห้ามเปลี่ยนหลังเปิดใช้ ไม่งั้น PIN เดิมใช้ไม่ได้ทั้งหมด */
  PIN_PEPPER: string;
  ALLOWED_ORIGINS: string;
}
