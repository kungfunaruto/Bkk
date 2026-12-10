import { api } from '../../api';
import { CertSearch } from '../../components/CertSearch';
import { useSite } from '../../components/context';
import { useTitle } from '../../components/ui';

/** ค้นหาเกียรติบัตรทุกงาน: จำแค่ชื่อก็หาได้ ระบบหาให้ว่าแข่งงานไหน รุ่นไหน ได้อันดับเท่าไร แล้วสร้าง PDF จากแบบของงานนั้น */
export function Certificates() {
  const { site } = useSite();
  useTitle('ค้นหาเกียรติบัตร', site.site_name);
  return (
    <div className="container section narrow stack-lg">
      <div>
        <h1 className="page-title">ค้นหาเกียรติบัตร</h1>
        <p className="muted">พิมพ์ชื่อหรือโรงเรียน ระบบจะค้นทุกงานที่ประกาศเกียรติบัตรแล้ว ทั้งผู้เข้าแข่งขันและครูผู้ฝึกสอน กดดาวน์โหลดหรือพิมพ์ได้ทันที</p>
      </div>
      <section className="card">
        <CertSearch search={(q, page) => api.certificatesAll(q, page)} eventOf={(p, events) => events?.[p.event_id]} showEvent autoFocus />
      </section>
    </div>
  );
}
