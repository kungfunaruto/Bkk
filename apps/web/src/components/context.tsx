import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { api, tokens, type Me, type Site } from '../api';

// ค่าเริ่มต้นเหมือนใน migrations/0006 (หน้าแรกไม่กระพริบระหว่างโหลด /api/site)
const DEFAULT_SITE: Site = {
  home_title: 'เวทีแข่งขันครอสเวิร์ด เอแม็ท และคำคม',
  home_intro: 'บางกอกครอสเวิร์ดคลับ จัดการแข่งขัน อบรมนักกีฬาและครู ดูแลกรรมการและอุปกรณ์ และจำหน่ายสินค้าสำหรับเกมต่อคำและเกมคณิตศาสตร์',
  svc1_title: 'จัดการแข่งขัน',
  svc1_text: 'จัดการแข่งขันครอสเวิร์ด เอแม็ท และคำคม เปิดรับสมัครนักเรียนและบุคคลทั่วไป ตั้งแต่รับสมัครจนถึงประกาศผลและเกียรติบัตร',
  svc2_title: 'อบรมนักกีฬาและครู',
  svc2_text: 'อบรมเทคนิคการเล่น กติกา และการฝึกซ้อม สำหรับนักกีฬาและครูผู้ฝึกสอน ทั้งพื้นฐานและเตรียมลงแข่ง',
  svc3_title: 'กรรมการและอุปกรณ์',
  svc3_text: 'บริการกรรมการตัดสิน ระบบจับคู่ และอุปกรณ์การแข่งขัน ให้งานแข่งขันเป็นไปตามกติกามาตรฐาน',
  svc4_title: 'จำหน่ายสินค้า',
  svc4_text: 'จำหน่ายชุดเกมและอุปกรณ์สำหรับฝึกซ้อม ทั้งสำหรับโรงเรียนและที่บ้าน',
  site_name: 'BKK',
  site_tagline: 'บางกอกครอสเวิร์ดคลับ',
  promptpay_id: '',
  promptpay_name: '',
  contact_phone: '0648793556',
  contact_line: '',
  contact_facebook: 'https://www.facebook.com/profile.php?id=100044144000202',
  contact_email: '',
};

const SiteCtx = createContext<{ site: Site; reload: () => void }>({ site: DEFAULT_SITE, reload: () => {} });

export function SiteProvider({ children }: { children: ReactNode }) {
  const [site, setSite] = useState<Site>(DEFAULT_SITE);
  const reload = useCallback(() => {
    api.site().then(setSite).catch(() => {});
  }, []);
  useEffect(reload, [reload]);
  return <SiteCtx.Provider value={{ site, reload }}>{children}</SiteCtx.Provider>;
}

export const useSite = () => useContext(SiteCtx);

interface AccountState {
  /** มี token ในเครื่องหรือไม่ (ยังไม่แน่ว่าใช้ได้จนกว่าจะโหลด me สำเร็จ) */
  loggedIn: boolean;
  me: Me | null;
  loading: boolean;
  error: string | null;
  refresh: () => Promise<Me | null>;
  logout: () => void;
}

const AccountCtx = createContext<AccountState>({
  loggedIn: false,
  me: null,
  loading: false,
  error: null,
  refresh: async () => null,
  logout: () => {},
});

export function AccountProvider({ children }: { children: ReactNode }) {
  const [loggedIn, setLoggedIn] = useState(() => !!tokens.account());
  const [me, setMe] = useState<Me | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (!tokens.account()) {
      setMe(null);
      setLoggedIn(false);
      return null;
    }
    setLoading(true);
    setError(null);
    try {
      const m = await api.me();
      setMe(m);
      setLoggedIn(true);
      return m;
    } catch (e) {
      setError((e as Error).message);
      if (!tokens.account()) {
        setLoggedIn(false);
        setMe(null);
      }
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const onChange = () => {
      setLoggedIn(!!tokens.account());
      refresh();
    };
    window.addEventListener('bkk-account', onChange);
    if (tokens.account()) refresh();
    return () => window.removeEventListener('bkk-account', onChange);
  }, [refresh]);

  const logout = useCallback(() => {
    tokens.setAccount(null);
    setMe(null);
    setLoggedIn(false);
  }, []);

  return <AccountCtx.Provider value={{ loggedIn, me, loading, error, refresh, logout }}>{children}</AccountCtx.Provider>;
}

export const useAccount = () => useContext(AccountCtx);
