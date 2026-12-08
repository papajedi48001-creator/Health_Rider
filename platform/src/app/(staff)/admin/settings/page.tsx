import { AdminBrand } from '@/app/(staff)/admin/admin-brand';
import { AdminLicense } from '@/app/(staff)/admin/admin-license';
import { HeroBanner } from '@/brand/hero-banner';
import { AdminSettings } from '@/app/(staff)/admin/admin-settings';
import { HealthCenterSettings } from '@/app/(staff)/admin/health-center-settings';
import { currentBrand } from '@/brand/brand-store';

export default async function AdminSettingsPage() {
  const { appName } = await currentBrand();
  return (
    <main>
      <HeroBanner title="ตั้งค่าระบบ" text={`ตั้งค่าการทำงานของระบบ ${appName}`} />
      <h1>ตั้งค่าระบบ</h1>
      <HealthCenterSettings />
      <AdminSettings />
      <AdminBrand />
      <AdminLicense />
    </main>
  );
}
