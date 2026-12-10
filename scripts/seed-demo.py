#!/usr/bin/env python3
"""
ใส่ข้อมูลตัวอย่างลง API ในเครื่อง (ต้องรัน `npm run dev` อยู่ และควรเริ่มจากฐานข้อมูลว่าง)

    python3 scripts/seed-demo.py

สร้าง: ตั้งค่า PromptPay ตัวอย่าง, งานที่เปิดรับสมัคร 1 งาน (มีจดหมายเชิญ), งานที่จบแล้ว 1 งาน (มีเกียรติบัตร),
ข่าว 2 ข่าว และบัญชีผู้สมัครทดสอบ (เบอร์/PIN ด้านล่าง) · รูปแม่แบบสร้างด้วย Pillow ถ้ามี
"""
import io
import json
import os
import sys
import urllib.request
import uuid

API = os.environ.get('API', 'http://127.0.0.1:8788')
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

# บัญชีผู้สมัครทดสอบ (ใช้เฉพาะในเครื่อง)
DEMO_PHONE = '0811111111'
DEMO_PIN = '246810'
DEMO_PHONE_2 = '0822222222'
DEMO_PIN_2 = '135790'


def admin_password():
    with open(os.path.join(ROOT, 'apps/api/.dev.vars')) as f:
        for line in f:
            if line.startswith('ADMIN_PASSWORD='):
                return line.split('=', 1)[1].strip()
    sys.exit('ไม่พบ ADMIN_PASSWORD ใน apps/api/.dev.vars')


def call(method, path, body=None, token=None):
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(API + path, data=data, method=method)
    req.add_header('content-type', 'application/json')
    if token:
        req.add_header('authorization', f'Bearer {token}')
    try:
        with urllib.request.urlopen(req) as r:
            return json.loads(r.read() or b'{}')
    except urllib.error.HTTPError as e:
        sys.exit(f'{method} {path} -> {e.code} {e.read().decode()}')


def upload(token, data, filename, ctype):
    boundary = uuid.uuid4().hex
    body = (
        f'--{boundary}\r\nContent-Disposition: form-data; name="file"; filename="{filename}"\r\nContent-Type: {ctype}\r\n\r\n'.encode()
        + data
        + f'\r\n--{boundary}--\r\n'.encode()
    )
    req = urllib.request.Request(API + '/api/admin/upload', data=body, method='POST')
    req.add_header('content-type', f'multipart/form-data; boundary={boundary}')
    req.add_header('authorization', f'Bearer {token}')
    with urllib.request.urlopen(req) as r:
        return json.loads(r.read())['key']


def images():
    """สร้างรูปโปสเตอร์ / แม่แบบเกียรติบัตร / แม่แบบจดหมายเชิญ (ไม่มีข้อความไทยในรูป เพราะข้อความไทยระบบวาดเอง)"""
    try:
        from PIL import Image, ImageDraw
    except ImportError:
        return None

    def png(img):
        b = io.BytesIO()
        img.save(b, 'PNG', optimize=True)
        return b.getvalue()

    navy, gold = (22, 36, 74), (245, 179, 1)
    # โปสเตอร์ 1200x1500
    p = Image.new('RGB', (1200, 1500), navy)
    d = ImageDraw.Draw(p)
    for i in range(0, 1500, 6):
        d.line([(0, i), (1200, i)], fill=(22 + i // 60, 36 + i // 50, 74 + i // 30))
    d.ellipse([700, -200, 1500, 600], fill=(60, 70, 120))
    d.rectangle([80, 1180, 1120, 1190], fill=gold)
    for k, s in enumerate(['B', 'K', 'K']):
        d.rounded_rectangle([110 + k * 330, 420, 400 + k * 330, 900], radius=40, fill=gold if k != 1 else (255, 255, 255))
    poster = png(p)

    # เกียรติบัตร A4 แนวนอน 2480x1754
    c = Image.new('RGB', (2480, 1754), (255, 252, 243))
    d = ImageDraw.Draw(c)
    d.rectangle([60, 60, 2420, 1694], outline=navy, width=18)
    d.rectangle([110, 110, 2370, 1644], outline=gold, width=8)
    d.rectangle([130, 130, 2350, 1624], outline=navy, width=2)
    d.ellipse([1140, 170, 1340, 370], fill=navy)
    d.ellipse([1170, 200, 1310, 340], fill=gold)
    d.rectangle([840, 1360, 1640, 1364], fill=navy)
    for x in (300, 2180):
        d.polygon([(x, 1300), (x - 60, 1480), (x + 60, 1480)], fill=gold)
    cert = png(c)

    # จดหมายเชิญ A4 แนวตั้ง 1754x2480
    l = Image.new('RGB', (1754, 2480), (255, 255, 255))
    d = ImageDraw.Draw(l)
    d.rectangle([0, 0, 1754, 220], fill=navy)
    d.rectangle([0, 220, 1754, 236], fill=gold)
    d.rounded_rectangle([120, 50, 300, 170], radius=24, fill=gold)
    for y in range(1150, 1900, 70):
        d.line([(200, y), (1554, y)], fill=(232, 235, 242), width=3)
    d.rectangle([0, 2380, 1754, 2480], fill=navy)
    letter = png(l)
    return poster, cert, letter


def main():
    tok = call('POST', '/api/admin/login', {'password': admin_password()})['token']
    if call('GET', '/api/admin/events', token=tok):
        sys.exit('มีงานอยู่แล้ว: สคริปต์นี้ใช้กับฐานข้อมูลว่างเท่านั้น (ลบ apps/api/.wrangler/state แล้วรัน npm run dev ใหม่)')

    call('PUT', '/api/admin/settings', {
        'site_name': 'BKK',
        'site_tagline': 'ข่าวสาร รับสมัคร และผลการแข่งขัน',
        'promptpay_id': '0800000000',
        'promptpay_name': 'ทีมงาน BKK (ตัวอย่าง)',
        'contact_line': '@bkk-demo',
        'contact_phone': '0800000000',
    }, tok)

    imgs = images()
    poster_key = cert_key = letter_key = None
    if imgs:
        poster_key = upload(tok, imgs[0], 'poster.png', 'image/png')
        cert_key = upload(tok, imgs[1], 'cert.png', 'image/png')
        letter_key = upload(tok, imgs[2], 'letter.png', 'image/png')

    def line(text, x, y, size, font='Sarabun', bold=False, align='center', color='#1f2937'):
        return {'id': uuid.uuid4().hex[:7], 'text': text, 'x': x, 'y': y, 'size': size, 'font': font, 'color': color, 'align': align, 'bold': bold}

    cert_tpl = cert_key and {
        'image_key': cert_key, 'width': 2480, 'height': 1754,
        'lines': [
            line('เกียรติบัตรฉบับนี้ให้ไว้เพื่อแสดงว่า', 0.5, 0.30, 26),
            line('{name}', 0.5, 0.41, 60, 'Charm', True, color='#16244a'),
            line('{school}', 0.5, 0.50, 26),
            line('ได้รับ{award} รุ่น{division}', 0.5, 0.58, 30, bold=True),
            line('ในการแข่งขัน {event} เมื่อวันที่ {date}', 0.5, 0.65, 24),
            line('ผู้จัดการแข่งขัน', 0.5, 0.82, 22),
        ],
    }
    invite_tpl = letter_key and {
        'image_key': letter_key, 'width': 1754, 'height': 2480,
        'lines': [
            line('หนังสือเชิญเข้าร่วมการแข่งขัน', 0.5, 0.17, 40, bold=True, color='#16244a'),
            line('เรื่อง ขอเชิญนักเรียนเข้าร่วมการแข่งขัน {event}', 0.12, 0.26, 24, align='left'),
            line('เรียน ผู้อำนวยการ{school}', 0.12, 0.30, 24, align='left'),
            line('ด้วยทีมงานจะจัดการแข่งขัน {event} ในวันที่ {date} ณ {venue}', 0.16, 0.36, 22, align='left'),
            line('จึงขอเชิญ {name} รุ่น {division}', 0.16, 0.40, 22, align='left', bold=True),
            line('เข้าร่วมการแข่งขัน และขอขอบคุณมา ณ โอกาสนี้', 0.16, 0.44, 22, align='left'),
            line('ขอแสดงความนับถือ', 0.62, 0.84, 22, align='left'),
            line('ทีมงาน BKK', 0.62, 0.90, 22, align='left'),
        ],
    }

    # ---------- งานที่จบแล้ว (สมัคร → ยืนยัน → ปิดงาน) ----------
    past = call('POST', '/api/admin/events', {'name': 'BKK Junior Cup 2026'}, tok)['id']
    call('PUT', f'/api/admin/events/{past}', {
        'slug': 'junior-cup-2026', 'status': 'published', 'event_date': '2026-08-15', 'venue': 'หอประชุมโรงเรียนตัวอย่าง กรุงเทพฯ',
        'summary': 'การแข่งขันครอสเวิร์ดและเอแม็ทสำหรับนักเรียนประถม', 'poster_key': poster_key,
    }, tok)
    pd = call('PUT', f'/api/admin/events/{past}/divisions', {'divisions': [
        {'sport': 'ครอสเวิร์ด', 'name': 'ครอสเวิร์ด ประถม', 'fee': 250}, {'sport': 'เอแม็ท', 'name': 'เอแม็ท ประถม', 'fee': 250},
    ]}, tok)['divisions']
    r1 = call('POST', '/api/events/junior-cup-2026/register', {
        'contact': {'name': 'ครูสมศรี ใจงาม', 'phone': DEMO_PHONE, 'affiliation': 'โรงเรียนสาธิตตัวอย่าง'},
        'pin': DEMO_PIN, 'consent': True,
        'participants': [
            {'prefix': 'ด.ช.', 'first_name': 'ก้องภพ', 'last_name': 'ใจดี', 'school': 'โรงเรียนสาธิตตัวอย่าง', 'division_id': pd[0]['id']},
            {'prefix': 'ด.ญ.', 'first_name': 'ฝนทิพย์', 'last_name': 'รักเรียน', 'school': 'โรงเรียนสาธิตตัวอย่าง', 'division_id': pd[0]['id']},
            {'prefix': 'ด.ช.', 'first_name': 'ธนกร', 'last_name': 'ขยันยิ่ง', 'school': 'โรงเรียนสาธิตตัวอย่าง', 'division_id': pd[1]['id']},
        ],
    })
    r2 = call('POST', '/api/events/junior-cup-2026/register', {
        'contact': {'name': 'คุณแม่น้ำหวาน', 'phone': DEMO_PHONE_2, 'affiliation': 'โรงเรียนวัดตัวอย่าง'},
        'pin': DEMO_PIN_2, 'consent': True,
        'participants': [{'prefix': 'ด.ช.', 'first_name': 'ภูผา', 'last_name': 'แสงทอง', 'school': 'โรงเรียนวัดตัวอย่าง', 'division_id': pd[1]['id']}],
    })
    regs = call('GET', f'/api/admin/events/{past}/registrations', token=tok)
    awards = {'ก้องภพ': 'รางวัลชนะเลิศ', 'ภูผา': 'รางวัลรองชนะเลิศอันดับ 1'}
    for r in regs:
        call('POST', f"/api/admin/registrations/{r['id']}/status", {'status': 'paid'}, tok)
    call('PUT', f'/api/admin/events/{past}/awards', {'awards': [
        {'id': p['id'], 'award': awards.get(p['first_name'], '')} for r in regs for p in r['participants']
    ]}, tok)
    call('PUT', f'/api/admin/events/{past}', {
        'status': 'finished', 'cert_template': cert_tpl, 'cert_published': bool(cert_tpl),
        'results': '# ครอสเวิร์ด ประถม\n- ชนะเลิศ ด.ช.ก้องภพ ใจดี (โรงเรียนสาธิตตัวอย่าง)\n- รองชนะเลิศอันดับ 1 ด.ญ.ฝนทิพย์ รักเรียน\n\n# เอแม็ท ประถม\n- ชนะเลิศ ด.ช.ภูผา แสงทอง (โรงเรียนวัดตัวอย่าง)\n\nขอบคุณผู้เข้าแข่งขันทุกคน ดาวน์โหลดเกียรติบัตรได้ด้านล่าง',
        'gallery': [poster_key] if poster_key else [],
    }, tok)

    # ---------- งานที่เปิดรับสมัคร ----------
    ev = call('POST', '/api/admin/events', {'name': 'BKK Open 2027'}, tok)['id']
    call('PUT', f'/api/admin/events/{ev}', {
        'slug': 'bkk-open-2027', 'status': 'published', 'event_date': '2027-01-16', 'event_end_date': '2027-01-17',
        'venue': 'ศูนย์การประชุมตัวอย่าง กรุงเทพฯ', 'poster_key': poster_key,
        'summary': 'แข่งขันครอสเวิร์ด เอแม็ท และคำคม ชิงถ้วยรางวัล ระดับประถม มัธยม และประชาชนทั่วไป',
        'description': '# กำหนดการ\n- 16 ม.ค. 2570 รุ่นประถม\n- 17 ม.ค. 2570 รุ่นมัธยมและประชาชน\n\n# รางวัล\nถ้วยรางวัลและเกียรติบัตรสำหรับผู้ชนะเลิศ รองชนะเลิศ และ**เกียรติบัตรผู้เข้าร่วมทุกคน**\n\n# การชำระเงิน\nสแกน QR PromptPay ในหน้าใบสมัคร แล้วแนบสลิป ทีมงานจะตรวจสอบภายใน 1–2 วันทำการ',
        'reg_close_at': '2027-01-10T16:59:00.000Z',
        'payment_note': 'กรุณาโอนและแนบสลิปภายใน 3 วันหลังสมัคร',
        'invite_template': invite_tpl, 'invite_mode': 'paid',
    }, tok)
    call('PUT', f'/api/admin/events/{ev}/divisions', {'divisions': [
        {'sport': 'ครอสเวิร์ด', 'name': 'ครอสเวิร์ด ประถม', 'fee': 300, 'capacity': 120, 'description': 'ป.1–ป.6'},
        {'sport': 'ครอสเวิร์ด', 'name': 'ครอสเวิร์ด มัธยม', 'fee': 300, 'capacity': 120, 'description': 'ม.1–ม.6'},
        {'sport': 'เอแม็ท', 'name': 'เอแม็ท ประถม', 'fee': 300, 'description': 'ป.1–ป.6'},
        {'sport': 'เอแม็ท', 'name': 'เอแม็ท คู่ ประถม', 'fee': 400, 'team_size': 2, 'capacity': 40, 'description': 'ทีมละ 2 คน ป.1–ป.6'},
        {'sport': 'เอแม็ท', 'name': 'เอแม็ท มัธยม', 'fee': 300, 'description': 'ม.1–ม.6'},
        {'sport': 'คำคม', 'name': 'คำคม ทั่วไป', 'fee': 200, 'description': 'ไม่จำกัดอายุ'},
    ]}, tok)
    call('PUT', f'/api/admin/events/{ev}', {'capacity': 1000}, tok)

    call('POST', '/api/admin/news', {'title': 'เปิดรับสมัคร BKK Open 2027 แล้ววันนี้', 'body': 'สมัครได้ถึง 10 ม.ค. 2570\n\nผู้ที่เคยสมัครงานก่อนหน้า เข้าสู่ระบบด้วยเบอร์โทร + PIN แล้วติ๊กชื่อได้เลย ไม่ต้องกรอกใหม่', 'event_id': ev, 'pinned': True, 'cover_key': poster_key}, tok)
    call('POST', '/api/admin/news', {'title': 'ประกาศผลและเกียรติบัตร BKK Junior Cup 2026', 'body': 'ดาวน์โหลดเกียรติบัตรได้ที่หน้างาน โดยค้นหาด้วยชื่อ', 'event_id': past, 'published_at': '2026-08-20T03:00:00.000Z'}, tok)

    print('เสร็จแล้ว')
    print(f'  บัญชีผู้สมัครทดสอบ: {DEMO_PHONE} / PIN {DEMO_PIN}  (มีรายชื่อเดิม 2 คน)')
    print(f'  ใบสมัครงานที่จบแล้ว: {r1["code"]}, {r2["code"]}')


if __name__ == '__main__':
    main()
