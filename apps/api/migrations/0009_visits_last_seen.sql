-- 0009: นับผู้เข้าชมเว็บ + วันที่ผู้สมัครเข้าใช้บัญชีล่าสุด (สำหรับหน้าภาพรวมของแอดมิน)

-- ผู้เข้าชมรายวัน: ไม่เก็บ IP · vid = แฮชของ (secret + วัน + IP + เบราว์เซอร์) เทียบได้แค่ภายในวันเดียวกัน
-- hits = จำนวนครั้งที่เปิดเว็บ (นับ 1 ต่อแท็บที่เปิด)
CREATE TABLE visits (
  day  TEXT NOT NULL,              -- YYYY-MM-DD เวลาไทย
  vid  TEXT NOT NULL,
  hits INTEGER NOT NULL DEFAULT 1,
  PRIMARY KEY (day, vid)
);

ALTER TABLE accounts ADD COLUMN last_seen_at TEXT;
CREATE INDEX idx_accounts_seen ON accounts(last_seen_at);
