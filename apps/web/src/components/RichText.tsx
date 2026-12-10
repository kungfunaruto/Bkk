import { Fragment, type ReactNode } from 'react';

/**
 * แสดงข้อความที่แอดมินพิมพ์ แบบปลอดภัย (ไม่ใช้ innerHTML)
 * รองรับ: ขึ้นบรรทัดใหม่, บรรทัดว่าง = ย่อหน้าใหม่, "# หัวข้อ", "- รายการ", **ตัวหนา**, ลิงก์ http(s)
 */
function inline(text: string): ReactNode[] {
  const out: ReactNode[] = [];
  const re = /(\*\*[^*]+\*\*|https?:\/\/[^\s)]+)/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let i = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const tok = m[0];
    if (tok.startsWith('**')) out.push(<strong key={i++}>{tok.slice(2, -2)}</strong>);
    else
      out.push(
        <a key={i++} href={tok} target="_blank" rel="noopener noreferrer">
          {tok}
        </a>,
      );
    last = m.index + tok.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

export function RichText({ text, className }: { text: string; className?: string }) {
  if (!text.trim()) return null;
  const blocks = text.replace(/\r\n/g, '\n').split(/\n{2,}/);
  return (
    <div className={`rich ${className ?? ''}`}>
      {blocks.map((block, bi) => {
        const lines = block.split('\n');
        if (lines.every((l) => /^\s*[-•]\s+/.test(l))) {
          return (
            <ul key={bi}>
              {lines.map((l, li) => (
                <li key={li}>{inline(l.replace(/^\s*[-•]\s+/, ''))}</li>
              ))}
            </ul>
          );
        }
        const head = /^#{1,3}\s+(.*)$/.exec(lines[0]);
        if (head) {
          return (
            <Fragment key={bi}>
              <h3>{inline(head[1])}</h3>
              {lines.length > 1 && <p>{lines.slice(1).map((l, li) => <Fragment key={li}>{li > 0 && <br />}{inline(l)}</Fragment>)}</p>}
            </Fragment>
          );
        }
        return (
          <p key={bi}>
            {lines.map((l, li) => (
              <Fragment key={li}>
                {li > 0 && <br />}
                {inline(l)}
              </Fragment>
            ))}
          </p>
        );
      })}
    </div>
  );
}
