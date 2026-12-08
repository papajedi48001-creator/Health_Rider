import { AdminBrand } from '@/app/(staff)/admin/admin-brand';
import { AdminLicense } from '@/app/(staff)/admin/admin-license';
import { AdminDownload } from '@/app/(staff)/admin/admin-download';
import { HeroBanner } from '@/brand/hero-banner';
import { AdminSettings } from '@/app/(staff)/admin/admin-settings';
import { HealthCenterSettings } from '@/app/(staff)/admin/health-center-settings';
import { currentBrand } from '@/brand/brand-store';
import { isLicensedEdition } from '@/lib/edition';
import { SettingsTabs } from './settings-tabs';

const tabs = [
  { id: 'settings-brand', label: 'ตั้งค่าพื้นฐาน', icon: '🎨' },
  { id: 'settings-health-centers', label: 'รพ.สต.', icon: '🏥' },
  { id: 'settings-hos', label: 'HOSxP', icon: '🔗' },
  { id: 'settings-license', label: 'License', icon: '🔑' },
  { id: 'settings-download', label: 'ดาวน์โหลด', icon: '📦' },
  { id: 'settings-system', label: 'เซิร์ฟเวอร์', icon: '🖥️' },
];

export default async function AdminSettingsPage() {
  const { appName } = await currentBrand();
  const licensed = isLicensedEdition();
  return (
    <main>
      <HeroBanner title="ตั้งค่าระบบ" text={`ตั้งค่าการทำงานของระบบ ${appName}`} />
      <h1>ตั้งค่าระบบ</h1>
      <SettingsTabs tabs={licensed ? tabs.filter((tab) => tab.id !== 'settings-download') : tabs}>
        <AdminBrand />
        <HealthCenterSettings />
        <AdminSettings />
        <AdminLicense />
        {licensed ? null : <AdminDownload />}
      </SettingsTabs>
    </main>
  );
}
