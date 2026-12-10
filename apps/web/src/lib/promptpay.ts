/**
 * สร้างข้อความ QR PromptPay (มาตรฐาน EMVCo / Thai QR) พร้อมยอดเงิน
 * รองรับ: เบอร์มือถือ 10 หลัก, เลขบัตรประชาชน/ผู้เสียภาษี 13 หลัก, e-Wallet 15 หลัก
 */
const tlv = (id: string, value: string) => id + String(value.length).padStart(2, '0') + value;

function crc16(s: string): string {
  let crc = 0xffff;
  for (let i = 0; i < s.length; i++) {
    crc ^= s.charCodeAt(i) << 8;
    for (let j = 0; j < 8; j++) crc = crc & 0x8000 ? (crc << 1) ^ 0x1021 : crc << 1;
    crc &= 0xffff;
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

export function isValidPromptPayId(id: string): boolean {
  const d = id.replace(/\D/g, '');
  return /^0\d{9}$/.test(d) || /^\d{13}$/.test(d) || /^\d{15}$/.test(d);
}

export function promptPayPayload(id: string, amount?: number): string {
  const d = id.replace(/\D/g, '');
  let tag: string;
  let target: string;
  if (d.length === 10) {
    tag = '01';
    target = ('0000000000000' + '66' + d.slice(1)).slice(-13);
  } else if (d.length === 13) {
    tag = '02';
    target = d;
  } else if (d.length === 15) {
    tag = '03';
    target = d;
  } else {
    throw new Error('PromptPay ID ไม่ถูกต้อง');
  }
  const hasAmount = amount !== undefined && amount > 0;
  let p =
    tlv('00', '01') +
    tlv('01', hasAmount ? '12' : '11') +
    tlv('29', tlv('00', 'A000000677010111') + tlv(tag, target)) +
    tlv('53', '764') +
    (hasAmount ? tlv('54', amount!.toFixed(2)) : '') +
    tlv('58', 'TH');
  p += '6304';
  return p + crc16(p);
}
