-- กีฬา (กลุ่มของรุ่น) และขนาดทีม: รุ่นเดี่ยว = 1, รุ่นคู่ = 2
ALTER TABLE divisions ADD COLUMN sport TEXT NOT NULL DEFAULT '';
ALTER TABLE divisions ADD COLUMN team_size INTEGER NOT NULL DEFAULT 1;

-- จำนวนผู้เข้าแข่งขันสูงสุดทั้งงาน (นับเป็นคน) · NULL = ไม่จำกัด
ALTER TABLE events ADD COLUMN capacity INTEGER;

-- ทีม: คนแรกสร้างทีมและจ่ายค่าสมัครต่อทีม คนอื่นเข้าร่วมด้วยรหัสทีม
CREATE TABLE teams (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  event_id    INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  division_id INTEGER NOT NULL REFERENCES divisions(id),
  code        TEXT NOT NULL UNIQUE,
  created_at  TEXT NOT NULL
);
CREATE INDEX idx_teams_division ON teams(division_id);

ALTER TABLE participants ADD COLUMN team_id INTEGER REFERENCES teams(id);
CREATE INDEX idx_part_team ON participants(team_id);
