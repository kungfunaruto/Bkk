#!/usr/bin/env python3
"""เตรียมฐานคำสำหรับตัวตรวจคำ (API) จากไฟล์คำ 1 คำต่อบรรทัด

ใช้:  python3 scripts/build-dictionary.py <ไฟล์อังกฤษ CSW24.txt> <ไฟล์ไทย kumkom-words.txt>
ผล:   apps/api/src/dictionary/csw24.txt, kumkom.txt, meta.ts
      - อังกฤษเป็นตัวพิมพ์ใหญ่ ไทย Unicode NFC · ตัดซ้ำ · เรียงตาม code point
        (API ค้นแบบ binary search จึงต้องเรียงลำดับเดียวกับการเทียบสตริงของ JavaScript)
ไฟล์ฐานคำอยู่ฝั่ง API เท่านั้น ไม่อยู่ใน apps/web/public จึงไม่มีใครดาวน์โหลดทั้งชุดจากเว็บได้
"""
import re, sys, unicodedata
from pathlib import Path

OUT = Path(__file__).resolve().parent.parent / 'apps/api/src/dictionary'
ZW = re.compile('[​-‍⁠﻿]')


def load(path: str, lang: str) -> list[str]:
    words = set()
    for line in Path(path).read_text(encoding='utf-8-sig').splitlines():
        w = ZW.sub('', unicodedata.normalize('NFC', line)).strip()
        if not w or w.startswith('#'):
            continue
        if lang == 'en':
            w = w.upper()
            if not re.fullmatch('[A-Z]+', w):
                raise SystemExit(f'คำอังกฤษผิดรูปแบบ: {w!r}')
        elif not re.fullmatch('[฀-๿]+', w):
            raise SystemExit(f'คำไทยผิดรูปแบบ: {w!r}')
        words.add(w)
    out = sorted(words)
    if any(ord(c) > 0xFFFF for w in out for c in w):
        raise SystemExit('มีอักขระนอก BMP ลำดับจะไม่ตรงกับ JavaScript')
    return out


def main() -> None:
    if len(sys.argv) != 3:
        raise SystemExit(__doc__)
    en, th = load(sys.argv[1], 'en'), load(sys.argv[2], 'th')
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / 'csw24.txt').write_text('\n'.join(en) + '\n', encoding='utf-8')
    (OUT / 'kumkom.txt').write_text('\n'.join(th) + '\n', encoding='utf-8')
    (OUT / 'meta.ts').write_text(
        '// สร้างโดย scripts/build-dictionary.py อย่าแก้เอง\n'
        f'export const WORD_COUNT = {{ en: {len(en)}, th: {len(th)} }} as const;\n',
        encoding='utf-8')
    print(f'en {len(en):,} คำ · th {len(th):,} คำ → {OUT}')


if __name__ == '__main__':
    main()
