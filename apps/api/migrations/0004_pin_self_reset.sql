-- แอดมินรีเซ็ต PIN แล้ว ผู้สมัครตั้ง PIN ใหม่เองตอนเข้าระบบครั้งถัดไป (ภายในเวลานี้)
ALTER TABLE accounts ADD COLUMN pin_reset_until TEXT;
