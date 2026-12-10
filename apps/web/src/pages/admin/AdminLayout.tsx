import { useEffect, useState, type FormEvent } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { admin, tokens } from '../../api';
import { useSite } from '../../components/context';
import { LogoMark } from '../../components/Logo';
import { ErrorBox, useTitle } from '../../components/ui';

export function AdminLayout() {
  const { site } = useSite();
  useTitle('หลังบ้าน', site.site_name);
  const [authed, setAuthed] = useState(() => !!tokens.admin());
  const [pending, setPending] = useState(0);
  const [newQuestions, setNewQuestions] = useState(0);
  const loc = useLocation();

  useEffect(() => {
    if (!authed) return;
    admin
      .pending()
      .then((r) => setPending(r.length))
      .catch(() => setAuthed(!!tokens.admin()));
    admin
      .faq()
      .then((r) => setNewQuestions(r.filter((f) => f.status === 'new').length))
      .catch(() => setNewQuestions(0));
  }, [authed, loc.pathname]);

  if (!authed) return <AdminLogin onDone={() => setAuthed(true)} />;

  return (
    <div className="admin">
      <header className="admin-header">
        <div className="admin-header-inner">
          <Link to="/admin" className="brand brand-sm">
            <LogoMark size={32} />
            <strong>หลังบ้าน</strong>
          </Link>
          <nav className="admin-nav">
            <NavLink to="/admin" end>
              ภาพรวม
            </NavLink>
            <NavLink to="/admin/events">งาน</NavLink>
            <NavLink to="/admin/pending">
              รอตรวจสลิป {pending > 0 && <span className="nav-count">{pending}</span>}
            </NavLink>
            <NavLink to="/admin/accounts">บัญชีผู้สมัคร</NavLink>
            <NavLink to="/admin/news">ข่าว</NavLink>
            <NavLink to="/admin/products">สินค้า</NavLink>
            <NavLink to="/admin/faq">
              คำถาม {newQuestions > 0 && <span className="nav-count">{newQuestions}</span>}
            </NavLink>
            <NavLink to="/admin/templates">เทมเพลต</NavLink>
            <NavLink to="/admin/settings">ตั้งค่า</NavLink>
          </nav>
          <div className="row-wrap">
            <Link to="/" className="btn btn-sm btn-ghost" target="_blank">
              ดูหน้าเว็บ ↗
            </Link>
            <button
              className="btn btn-sm btn-ghost"
              onClick={() => {
                tokens.setAdmin(null);
                setAuthed(false);
              }}
            >
              ออกจากระบบ
            </button>
          </div>
        </div>
      </header>
      <main className="admin-main">
        <Outlet />
      </main>
    </div>
  );
}

function AdminLogin({ onDone }: { onDone: () => void }) {
  const [pw, setPw] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr('');
    try {
      const r = await admin.login(pw);
      tokens.setAdmin(r.token);
      onDone();
    } catch (ex) {
      setErr((ex as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="container section narrow">
      <form className="card stack login-form" onSubmit={submit}>
        <h1 className="page-title">เข้าสู่ระบบผู้จัด</h1>
        <label className="field">
          <span className="field-label">รหัสผ่าน</span>
          <input className="input" type="password" autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} autoFocus />
        </label>
        <ErrorBox>{err}</ErrorBox>
        <button className="btn btn-primary" disabled={busy || !pw}>
          {busy ? 'กำลังตรวจสอบ…' : 'เข้าสู่ระบบ'}
        </button>
        <Link to="/" className="muted small center">
          ← กลับหน้าเว็บ
        </Link>
      </form>
    </div>
  );
}
