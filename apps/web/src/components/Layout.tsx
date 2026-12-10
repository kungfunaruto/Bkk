import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { api } from '../api';
import { useAccount, useSite } from './context';
import { CLUB_NAME, LogoMark } from './Logo';
import { contactLinks } from './shared';

export function PublicLayout() {
  const { site } = useSite();
  const { loggedIn, me } = useAccount();
  const [open, setOpen] = useState(false);
  const loc = useLocation();
  // นับผู้เข้าชม 1 ครั้งต่อแท็บ (ไม่นับหน้าแอดมิน)
  useEffect(() => {
    try {
      if (sessionStorage.getItem('bkk_v')) return;
      sessionStorage.setItem('bkk_v', '1');
    } catch {
      /* โหมดส่วนตัวบางเบราว์เซอร์ */
    }
    if (!navigator.webdriver) api.hit();
  }, []);
  useEffect(() => {
    setOpen(false);
    window.scrollTo(0, 0);
  }, [loc.pathname]);
  // เมนูมือถือเปิดอยู่: กด Esc ปิด
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  const nav = (
    <>
      <NavLink to="/events">งานแข่งขัน</NavLink>
      <NavLink to="/rules">กฎกติกา</NavLink>
      <NavLink to="/news">ข่าวสาร</NavLink>
      <NavLink to="/certificates">เกียรติบัตร</NavLink>
      <NavLink to="/check">ตรวจสอบสถานะ</NavLink>
      <NavLink to="/help">คำถามที่พบบ่อย</NavLink>
      <NavLink to="/me" className="nav-account">
        {loggedIn ? (me ? `บัญชี: ${me.account.contact_name}` : 'บัญชีของฉัน') : 'เข้าสู่ระบบ'}
      </NavLink>
    </>
  );
  const contacts = contactLinks(site);

  return (
    <div className="app">
      <header className={`site-header ${open ? 'menu-open' : ''}`}>
        <div className="container header-inner">
          <Link to="/" className="brand">
            <LogoMark size={40} />
            <span className="brand-text">
              <strong className="brand-name">{CLUB_NAME}</strong>
              {site.site_tagline && <small>{site.site_tagline}</small>}
            </span>
          </Link>
          <nav className="nav-desktop">{nav}</nav>
          <button className="icon-btn nav-toggle" aria-label={open ? 'ปิดเมนู' : 'เมนู'} aria-expanded={open} onClick={() => setOpen((o) => !o)}>
            {open ? '✕' : '☰'}
          </button>
        </div>
        {/* เมนูมือถือ: ลอยทับเนื้อหา ไม่ดันหน้าลง */}
        {open && (
          <>
            <div className="nav-scrim" onClick={() => setOpen(false)} aria-hidden />
            <nav className="nav-mobile">
              <div className="container">{nav}</div>
            </nav>
          </>
        )}
      </header>
      <main className="site-main">
        <Outlet />
      </main>
      <footer className="site-footer">
        <div className="container footer-inner">
          <div className="footer-brand">
            <LogoMark size={44} />
            <div>
              <strong className="brand-name">{CLUB_NAME}</strong>
              {site.site_tagline && <p className="muted">{site.site_tagline}</p>}
            </div>
          </div>
          <div className="footer-contacts">
            {contacts.map((c) =>
              c.href ? (
                <a key={c.key} href={c.href} {...(c.external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}>
                  {c.label}
                </a>
              ) : (
                <span key={c.key}>{c.label}</span>
              ),
            )}
          </div>
        </div>
      </footer>
    </div>
  );
}
