-- งานส่วนใหญ่แข่งวันเดียวกันทุกรุ่น จึงให้ 1 คนลงได้ 1 รุ่นต่องานเป็นค่าเริ่มต้น
-- เปิดเป็นรายงานได้ (เช่น งานที่แข่งหลายวัน)
ALTER TABLE events ADD COLUMN allow_multi_division INTEGER NOT NULL DEFAULT 0;
