import { HeroBanner } from '@/brand/hero-banner';
import { Icon } from '@/brand/icons';
import { AdminUpdates } from '@/app/(staff)/admin/admin-updates';
import { runningRelease } from '@/domain/system-update/bundled-release';
import { whatsNewFor } from '@/domain/system-update/releases';
import { isLicensedEdition } from '@/lib/edition';
import { formatThaiDateTime } from '@/lib/labels';
import { currentSite } from '@/lib/site';

export const dynamic = 'force-dynamic';

export default async function AdminUpdatesPage() {
  if (isLicensedEdition()) return <LicensedVersion lines={whatsNewFor(runningRelease, await currentSite())} />;
  return (
    <main>
      <HeroBanner title="อัปเดตระบบ" text="ดูว่าแต่ละเวอร์ชันมีอะไรใหม่ อัปเดตเป็นเวอร์ชันใหม่ หรือย้อนกลับเมื่อพบปัญหา" />
      <h1>อัปเดตระบบ</h1>
      <AdminUpdates />
    </main>
  );
}

// The licensed edition has no updater and no earlier versions to go back to: it shows the running version only,
// and a new version comes from the vendor as a new installer.
function LicensedVersion({ lines }: { lines: string[] }) {
  const release = runningRelease;
  return (
    <main>
      <HeroBanner title="อัปเดตระบบ" text="เวอร์ชันที่ใช้อยู่และวิธีอัปเดตเป็นเวอร์ชันใหม่" />
      <h1>อัปเดตระบบ</h1>
      <section aria-labelledby="updates-current">
        <h2 id="updates-current">เวอร์ชันที่ใช้อยู่</h2>
        <ol className="release-list">
          <li className="release-current" aria-label={`เวอร์ชัน ${release.version}`}>
            <h3>เวอร์ชัน {release.version} <span className="chip chip-success">ใช้อยู่</span></h3>
            <p className="muted"><Icon name="calendar" size={16} /> ออกเมื่อ {formatThaiDateTime(release.releasedAt)}</p>
            <p><strong>{release.title}</strong></p>
            <p className="muted">มีอะไรใหม่</p>
            <ul className="bullet-list">{lines.map((line) => <li key={line}>{line}</li>)}</ul>
          </li>
        </ol>
      </section>
      <section aria-labelledby="updates-how">
        <h2 id="updates-how">อัปเดตเป็นเวอร์ชันใหม่</h2>
        <p>เมื่อผู้พัฒนาแจ้งว่ามีเวอร์ชันใหม่ ให้ดาวน์โหลดชุดติดตั้งเวอร์ชันใหม่ แตกไฟล์ คัดลอก <code>.env.install</code> (และ <code>.machine-id</code> บน Windows) จากโฟลเดอร์ <code>platform</code> ของเวอร์ชันเดิมไปไว้ในโฟลเดอร์ใหม่ แล้วรันตัวติดตั้งอีกครั้ง ข้อมูลและ license อยู่ครบ</p>
      </section>
    </main>
  );
}
