-- เว็บ BKK (รับสมัคร) โครงสร้างฐานข้อมูลเริ่มต้น
-- เวลาเก็บเป็น ISO-8601 (UTC) · เงินเก็บเป็นบาทจำนวนเต็ม

CREATE TABLE settings (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

INSERT INTO settings (key, value) VALUES
  ('site_name', 'BKK'),
  ('site_tagline', 'ข่าวสาร รับสมัคร และผลการแข่งขัน'),
  ('promptpay_id', ''),
  ('promptpay_name', ''),
  ('contact_phone', ''),
  ('contact_line', ''),
  ('contact_facebook', ''),
  ('contact_email', '');

CREATE TABLE events (
  id                 INTEGER PRIMARY KEY AUTOINCREMENT,
  slug               TEXT NOT NULL UNIQUE,
  name               TEXT NOT NULL,
  status             TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'finished')),
  event_date         TEXT,               -- YYYY-MM-DD
  event_end_date     TEXT,
  venue              TEXT NOT NULL DEFAULT '',
  summary            TEXT NOT NULL DEFAULT '',
  description        TEXT NOT NULL DEFAULT '',
  poster_key         TEXT,
  reg_open_at        TEXT,               -- ISO datetime, NULL = เปิดทันที
  reg_close_at       TEXT,               -- ISO datetime, NULL = ไม่มีกำหนดปิด
  reg_closed         INTEGER NOT NULL DEFAULT 0,  -- แอดมินกดปิดรับสมัครเอง
  payment_note       TEXT NOT NULL DEFAULT '',
  invite_mode        TEXT NOT NULL DEFAULT 'paid' CHECK (invite_mode IN ('off', 'registered', 'paid')),
  invite_template    TEXT,               -- JSON DocTemplate
  cert_published     INTEGER NOT NULL DEFAULT 0,
  cert_default_award TEXT NOT NULL DEFAULT 'ผู้เข้าร่วมการแข่งขัน',
  cert_template      TEXT,               -- JSON DocTemplate
  results            TEXT NOT NULL DEFAULT '',
  gallery            TEXT NOT NULL DEFAULT '[]',   -- JSON string[] (file keys)
  attachments        TEXT NOT NULL DEFAULT '[]',   -- JSON {key,name}[]
  created_at         TEXT NOT NULL,
  updated_at         TEXT NOT NULL
);

CREATE TABLE divisions (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  event_id    INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  name        TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  fee         INTEGER NOT NULL DEFAULT 0,
  capacity    INTEGER,                   -- NULL = ไม่จำกัด
  sort_order  INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX idx_divisions_event ON divisions(event_id);

-- บัญชีผู้สมัคร: เบอร์โทร + PIN 6 หลัก
CREATE TABLE accounts (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  phone        TEXT NOT NULL UNIQUE,     -- ตัวเลขล้วน เช่น 0812345678
  pin_hash     TEXT NOT NULL,
  pin_salt     TEXT NOT NULL,
  contact_name TEXT NOT NULL,
  email        TEXT NOT NULL DEFAULT '',
  affiliation  TEXT NOT NULL DEFAULT '',
  pin_fails    INTEGER NOT NULL DEFAULT 0,
  locked_until TEXT,
  created_at   TEXT NOT NULL
);

-- คนในบัญชี (ผู้เข้าแข่งขันที่บันทึกไว้ใช้ครั้งถัดไป)
CREATE TABLE people (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  account_id INTEGER NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  prefix     TEXT NOT NULL DEFAULT '',
  first_name TEXT NOT NULL,
  last_name  TEXT NOT NULL,
  school     TEXT NOT NULL DEFAULT '',
  archived   INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE INDEX idx_people_account ON people(account_id);

CREATE TABLE registrations (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  event_id         INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  account_id       INTEGER REFERENCES accounts(id) ON DELETE SET NULL,
  code             TEXT NOT NULL UNIQUE,
  contact_name     TEXT NOT NULL,
  contact_phone    TEXT NOT NULL,
  contact_email    TEXT NOT NULL DEFAULT '',
  affiliation      TEXT NOT NULL DEFAULT '',
  note             TEXT NOT NULL DEFAULT '',
  amount           INTEGER NOT NULL,
  status           TEXT NOT NULL CHECK (status IN ('awaiting_payment', 'pending_review', 'paid', 'rejected', 'cancelled')),
  slip_key         TEXT,
  slip_uploaded_at TEXT,
  reject_reason    TEXT NOT NULL DEFAULT '',
  reviewed_at      TEXT,
  created_at       TEXT NOT NULL
);
CREATE INDEX idx_reg_event ON registrations(event_id, status);
CREATE INDEX idx_reg_phone ON registrations(contact_phone);
CREATE INDEX idx_reg_account ON registrations(account_id);

-- ผู้เข้าแข่งขันในใบสมัคร (สำเนาชื่อ ณ วันสมัคร)
CREATE TABLE participants (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  registration_id INTEGER NOT NULL REFERENCES registrations(id) ON DELETE CASCADE,
  event_id        INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  division_id     INTEGER NOT NULL REFERENCES divisions(id),
  person_id       INTEGER REFERENCES people(id) ON DELETE SET NULL,
  prefix          TEXT NOT NULL DEFAULT '',
  first_name      TEXT NOT NULL,
  last_name       TEXT NOT NULL,
  school          TEXT NOT NULL DEFAULT '',
  fee             INTEGER NOT NULL,
  award           TEXT NOT NULL DEFAULT ''
);
CREATE INDEX idx_part_reg ON participants(registration_id);
CREATE INDEX idx_part_event ON participants(event_id, division_id);

CREATE TABLE news (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  title        TEXT NOT NULL,
  body         TEXT NOT NULL DEFAULT '',
  cover_key    TEXT,
  event_id     INTEGER REFERENCES events(id) ON DELETE SET NULL,
  pinned       INTEGER NOT NULL DEFAULT 0,
  published    INTEGER NOT NULL DEFAULT 1,
  published_at TEXT NOT NULL,
  created_at   TEXT NOT NULL,
  updated_at   TEXT NOT NULL
);
CREATE INDEX idx_news_pub ON news(published, pinned, published_at);

CREATE TABLE login_attempts (
  key          TEXT PRIMARY KEY,         -- เช่น admin:<ip>, pin-ip:<ip>
  fails        INTEGER NOT NULL DEFAULT 0,
  locked_until TEXT
);

CREATE TABLE audit_log (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  at        TEXT NOT NULL,
  actor     TEXT NOT NULL,               -- admin | account:<id> | public
  action    TEXT NOT NULL,
  entity    TEXT NOT NULL,
  entity_id INTEGER,
  detail    TEXT NOT NULL DEFAULT ''
);
