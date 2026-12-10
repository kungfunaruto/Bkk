-- คำถามที่พบบ่อย: ผู้ใช้ส่งคำถามเข้าหลังบ้าน ผู้จัดตอบแล้วเลือกเผยแพร่ในหมวด "การสมัคร" หรือ "การแข่งขัน"
CREATE TABLE faq (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  category      TEXT NOT NULL DEFAULT 'register',   -- register = การสมัคร · competition = การแข่งขัน
  question      TEXT NOT NULL,
  answer        TEXT NOT NULL DEFAULT '',
  published     INTEGER NOT NULL DEFAULT 0,          -- 1 = แสดงบนหน้าคำถามที่พบบ่อย (ต้องมีคำตอบ)
  sort_order    INTEGER NOT NULL DEFAULT 0,          -- น้อยขึ้นก่อน
  source        TEXT NOT NULL DEFAULT 'user',        -- user = ผู้ใช้ส่งมา · admin = ผู้จัดเพิ่มเอง
  asker_name    TEXT NOT NULL DEFAULT '',            -- ไม่บังคับ · ไม่แสดงบนเว็บ
  asker_contact TEXT NOT NULL DEFAULT '',            -- ไม่บังคับ · ใช้ตอบกลับเท่านั้น ไม่แสดงบนเว็บ
  ip_hash       TEXT NOT NULL DEFAULT '',            -- HMAC ของ IP ใช้จำกัดจำนวนการส่ง (ไม่เก็บ IP จริง)
  status        TEXT NOT NULL DEFAULT 'new',         -- new = ยังไม่จัดการ · done = จัดการแล้ว
  created_at    TEXT NOT NULL,
  answered_at   TEXT
);
CREATE INDEX idx_faq_public ON faq(published, category, sort_order);
CREATE INDEX idx_faq_ip ON faq(ip_hash, created_at);
