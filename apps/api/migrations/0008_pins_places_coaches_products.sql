-- ปักหมุดงานแข่งขัน (ขึ้นก่อนในรายการ และเป็นงานเด่นบนหน้าแรก) · ข่าวมี pinned อยู่แล้ว
ALTER TABLE events ADD COLUMN pinned INTEGER NOT NULL DEFAULT 0;

-- อันดับของผู้เข้าแข่งขัน (ผู้จัดวางจาก Excel) · NULL = ยังไม่มีอันดับ · ทีมได้อันดับเดียวกันทุกคน
ALTER TABLE participants ADD COLUMN place INTEGER;
-- ข้อความรางวัลบนเกียรติบัตร: NULL = ทุกคนได้ "อันดับที่ N" ของตัวเอง
--                              N    = อันดับ 1 ถึง N ได้ "อันดับที่ …" ที่เหลือได้ cert_default_award (เช่น ผู้เข้าร่วมการแข่งขัน)
ALTER TABLE events ADD COLUMN cert_rank_limit INTEGER;

-- เกียรติบัตรครูผู้ฝึกสอน: แม่แบบแยก + รายชื่อที่ผู้จัดนำเข้าเอง
ALTER TABLE events ADD COLUMN coach_cert_template TEXT;
ALTER TABLE events ADD COLUMN coach_cert_award TEXT NOT NULL DEFAULT 'ครูผู้ฝึกสอน';
CREATE TABLE coaches (
  id       INTEGER PRIMARY KEY AUTOINCREMENT,
  event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  name     TEXT NOT NULL,                -- ชื่อเต็มรวมคำนำหน้า
  school   TEXT NOT NULL DEFAULT '',
  award    TEXT NOT NULL DEFAULT ''      -- ว่าง = ใช้ coach_cert_award ของงาน
);
CREATE INDEX idx_coaches_event ON coaches(event_id);

-- สินค้า (หน้าแรก)
CREATE TABLE products (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  name        TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  price       INTEGER,                   -- บาท · NULL = ไม่แสดงราคา
  image_key   TEXT,
  sort_order  INTEGER NOT NULL DEFAULT 0,
  published   INTEGER NOT NULL DEFAULT 1,
  created_at  TEXT NOT NULL,
  updated_at  TEXT NOT NULL
);

-- ลบใบสมัครที่ไม่ส่งสลิปภายใน 15 นาที: ค้นตามสถานะ + เวลาสมัคร
CREATE INDEX idx_reg_status_created ON registrations(status, created_at);

-- ช่องทางติดต่อหลัก (แก้ได้ที่หลังบ้าน > ตั้งค่า)
UPDATE settings SET value = 'https://www.facebook.com/profile.php?id=100044144000202' WHERE key = 'contact_facebook';
UPDATE settings SET value = '0648793556' WHERE key = 'contact_phone';
-- ชื่อใต้โลโก้ให้สั้น (เปลี่ยนเฉพาะถ้ายังเป็นค่าที่ระบบตั้งไว้)
UPDATE settings SET value = 'บางกอกครอสเวิร์ดคลับ'
WHERE key = 'site_tagline' AND value IN ('ข่าวสาร รับสมัคร และผลการแข่งขัน', 'จัดการแข่งขัน อบรม กรรมการ และอุปกรณ์ ครอสเวิร์ด เอแม็ท คำคม');
