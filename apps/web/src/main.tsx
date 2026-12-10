import { lazy, StrictMode, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { AccountProvider, SiteProvider } from './components/context';
import { PublicLayout } from './components/Layout';
import { Events } from './pages/public/Events';
import { EventDetail } from './pages/public/EventDetail';
import { Home } from './pages/public/Home';
import { NotFound } from './pages/public/News';
import './styles.css';
import { Spinner } from './components/ui';

// หน้าที่คนเข้าบ่อยที่สุด (หน้าแรก / งานแข่งขัน) อยู่ในไฟล์หลัก หน้าอื่นโหลดแยกเมื่อเปิด ให้เปิดเว็บครั้งแรกเร็ว
// หลังบ้านทั้งหมดแยกไฟล์ ผู้สมัครไม่ต้องโหลด
const page = <K extends string>(load: () => Promise<Record<K, React.ComponentType>>, name: K) =>
  lazy(() => load().then((m) => ({ default: m[name] })));
const Rules = page(() => import('./pages/public/Rules'), 'Rules');
const RuleGamePage = page(() => import('./pages/public/Rules'), 'RuleGamePage');
const Register = page(() => import('./pages/public/Register'), 'Register');
const Registration = page(() => import('./pages/public/Registration'), 'Registration');
const ParticipantList = page(() => import('./pages/public/ParticipantList'), 'ParticipantList');
const Check = page(() => import('./pages/public/Check'), 'Check');
const Certificates = page(() => import('./pages/public/Certificates'), 'Certificates');
const ProductPage = page(() => import('./pages/public/Product'), 'ProductPage');
const ProductsAdmin = page(() => import('./pages/admin/ProductsAdmin'), 'ProductsAdmin');
const Help = page(() => import('./pages/public/Help'), 'Help');
const Me = page(() => import('./pages/public/Me'), 'Me');
const NewsList = page(() => import('./pages/public/News'), 'NewsList');
const NewsDetail = page(() => import('./pages/public/News'), 'NewsDetail');
const AdminLayout = page(() => import('./pages/admin/AdminLayout'), 'AdminLayout');
const Dashboard = page(() => import('./pages/admin/Dashboard'), 'Dashboard');
const EventsAdmin = page(() => import('./pages/admin/Dashboard'), 'EventsAdmin');
const EventEditor = page(() => import('./pages/admin/EventEditor'), 'EventEditor');
const Pending = page(() => import('./pages/admin/Pending'), 'Pending');
const Accounts = page(() => import('./pages/admin/Accounts'), 'Accounts');
const NewsAdmin = page(() => import('./pages/admin/NewsAdmin'), 'NewsAdmin');
const FaqAdmin = page(() => import('./pages/admin/FaqAdmin'), 'FaqAdmin');
const Settings = page(() => import('./pages/admin/Settings'), 'Settings');
const Templates = page(() => import('./pages/admin/Templates'), 'Templates');
const lazyPage = (el: React.ReactNode) => (
  <Suspense
    fallback={
      <div className="container section">
        <Spinner />
      </div>
    }
  >
    {el}
  </Suspense>
);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <SiteProvider>
      <AccountProvider>
        <BrowserRouter>
          <Routes>
            <Route element={<PublicLayout />}>
              <Route index element={<Home />} />
              <Route path="events" element={<Events />} />
              <Route path="events/:slug" element={<EventDetail />} />
              <Route path="events/:slug/register" element={lazyPage(<Register />)} />
              <Route path="events/:slug/list" element={lazyPage(<ParticipantList />)} />
              <Route path="r/:code" element={lazyPage(<Registration />)} />
              <Route path="check" element={lazyPage(<Check />)} />
              <Route path="certificates" element={lazyPage(<Certificates />)} />
              <Route path="help" element={lazyPage(<Help />)} />
              <Route path="rules" element={lazyPage(<Rules />)} />
              <Route path="rules/:slug" element={lazyPage(<RuleGamePage />)} />
              <Route path="me" element={lazyPage(<Me />)} />
              <Route path="news" element={lazyPage(<NewsList />)} />
              <Route path="news/:id" element={lazyPage(<NewsDetail />)} />
              <Route path="products/:id" element={lazyPage(<ProductPage />)} />
              <Route path="*" element={<NotFound />} />
            </Route>
            <Route path="admin" element={lazyPage(<AdminLayout />)}>
              <Route index element={lazyPage(<Dashboard />)} />
              <Route path="events" element={lazyPage(<EventsAdmin />)} />
              <Route path="events/:id" element={lazyPage(<EventEditor />)} />
              <Route path="pending" element={lazyPage(<Pending />)} />
              <Route path="accounts" element={lazyPage(<Accounts />)} />
              <Route path="news" element={lazyPage(<NewsAdmin />)} />
              <Route path="faq" element={lazyPage(<FaqAdmin />)} />
              <Route path="products" element={lazyPage(<ProductsAdmin />)} />
              <Route path="settings" element={lazyPage(<Settings />)} />
              <Route path="templates" element={lazyPage(<Templates />)} />
            </Route>
          </Routes>
        </BrowserRouter>
      </AccountProvider>
    </SiteProvider>
  </StrictMode>,
);
