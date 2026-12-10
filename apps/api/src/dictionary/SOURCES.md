# ฐานคำของตัวตรวจคำ (`/api/words/check`)

ไฟล์ในโฟลเดอร์นี้สร้างด้วย `scripts/build-dictionary.py` จากไฟล์ในเว็บสมาคมฯ (`aamks 2/public/dictionary/`)
และถูกรวมเข้าไปใน Worker เท่านั้น **ไม่อยู่ใน `apps/web/public`** หน้าเว็บส่งคำมาตรวจทีละคำ จึงไม่มีใครดาวน์โหลดทั้งชุดได้

| ไฟล์ | ที่มา | จำนวนคำ |
|---|---|---|
| `csw24.txt` | Collins Scrabble Words 2024 (CSW24) · ลิขสิทธิ์ HarperCollins (ใน aamks 2 ชื่อ `CSW24.txt` แต่ `SOURCES.txt` ที่นั่นเขียนผิดว่าเป็น ENABLE) | 280,887 |
| `kumkom.txt` | ฐานคำศัพท์คำคม (Thaismith) ที่สมาคมฯ จัดเตรียม ชุดเดียวกับโปรแกรม Challenge คำคม | 37,626 |

อัปเดตฐานคำ: `python3 scripts/build-dictionary.py <CSW24.txt> <kumkom-words.txt>` (เรียง ตัดซ้ำ และเขียน `meta.ts` ให้เอง)
