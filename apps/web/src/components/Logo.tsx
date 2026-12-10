/**
 * โลโก้ Bangkok Crossword Club (วาดใหม่เป็นเวกเตอร์จากรูปโลโก้)
 * ลูกบาศก์ 3 หน้า: บนแดง ซ้ายฟ้า ขวาเขียว คั่นด้วยรูปตัว Y สีเหลือง + ขอบล่างสีเข้มให้ดูเป็นแผ่นนูน
 */
export const CLUB_NAME = 'Bangkok Crossword Club';

const T = '50,6';
const UR = '86.37,27';
const LR = '86.37,69';
const B = '50,90';
const LL = '13.63,69';
const UL = '13.63,27';
const C = '50,48';

function Cube({ red, blue, green, yellow }: { red: string; blue: string; green: string; yellow: string }) {
  return (
    <>
      <g strokeWidth={8} strokeLinejoin="round">
        <polygon points={`${T} ${UR} ${C} ${UL}`} fill={red} stroke={red} />
        <polygon points={`${UL} ${C} ${B} ${LL}`} fill={blue} stroke={blue} />
        <polygon points={`${C} ${UR} ${LR} ${B}`} fill={green} stroke={green} />
      </g>
      <path d="M10.17 25 L50 48 L89.83 25 M50 48 L50 94" fill="none" stroke={yellow} strokeWidth={9} strokeLinejoin="round" />
    </>
  );
}

export function LogoMark({ size = 40, className = '' }: { size?: number; className?: string }) {
  return (
    <svg className={`logo-mark ${className}`} width={size} height={size} viewBox="0 0 100 100" aria-hidden focusable="false">
      <g transform="translate(0 6)">
        <Cube red="#b02f27" blue="#1c6aab" green="#0d7f67" yellow="#c9a300" />
      </g>
      <Cube red="#e2463c" blue="#2b8fdc" green="#16a98a" yellow="#f6cf1d" />
    </svg>
  );
}
