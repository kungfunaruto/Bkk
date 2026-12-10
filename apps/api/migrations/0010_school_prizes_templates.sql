-- 0010: บังคับกรอกโรงเรียนรายรุ่น · รูปสินค้าเพิ่มเติม · ตารางเงินรางวัล · เทมเพลตที่ตั้งชื่อไว้

-- รุ่นนักเรียน = 1 (บังคับกรอกโรงเรียน/สถาบัน) · รุ่นประชาชนทั่วไป = 0
ALTER TABLE divisions ADD COLUMN school_required INTEGER NOT NULL DEFAULT 1;
UPDATE divisions SET school_required = 0
 WHERE name LIKE '%ทั่วไป%' OR name LIKE '%ประชาชน%' OR lower(name) LIKE '%open%'
    OR description LIKE '%ทั่วไป%' OR description LIKE '%ประชาชน%';

-- รูปสินค้าเพิ่มเติม (JSON array ของ key ไฟล์) แสดงในหน้ารายละเอียดสินค้า
ALTER TABLE products ADD COLUMN images TEXT NOT NULL DEFAULT '[]';

-- ตารางเงินรางวัลของงาน (JSON: อันดับ × รุ่น/กลุ่มรุ่น + หมายเหตุ) · NULL = ไม่มีตาราง
ALTER TABLE events ADD COLUMN prizes TEXT;

-- เทมเพลตที่ตั้งชื่อเก็บไว้ใช้ซ้ำในงานอื่น
CREATE TABLE templates (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  kind       TEXT NOT NULL CHECK (kind IN ('divisions', 'prizes', 'certificates')),
  name       TEXT NOT NULL,
  data       TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX idx_templates_kind ON templates(kind, name);
