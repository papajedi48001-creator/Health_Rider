import { expect, test } from '@playwright/test';
import { login } from './login';

test('admin adds a zone and a rider, and a deactivated rider can no longer sign in', async ({ page, browser }) => {
  const suffix = Date.now().toString().slice(-6);
  await login(page, 'admin.uat');
  await page.goto('/admin/zones');
  await expect(page.getByRole('navigation', { name: 'เมนูหลัก' }).getByRole('link', { name: 'โซนจัดส่ง' })).toHaveAttribute('aria-current', 'page');

  const zoneForm = page.getByRole('form', { name: 'เพิ่มโซน' });
  await zoneForm.getByLabel('รหัสตำบล').fill('980000');
  await zoneForm.getByLabel('รหัสหมู่บ้าน').fill(suffix.slice(-2));
  await zoneForm.getByLabel('ชื่อโซน').fill(`โซน E2E ${suffix}`);
  await zoneForm.getByRole('button', { name: 'เพิ่มโซน' }).click();
  await expect(page.getByRole('row').filter({ hasText: `โซน E2E ${suffix}` })).toBeVisible();

  await page.getByRole('navigation', { name: 'เมนูหลัก' }).getByRole('link', { name: 'บัญชีผู้ใช้' }).click();
  const username = `rider.e2e.${suffix}`;
  // The create form lives in a pop-up behind the "สร้างบัญชี" button, not on the page itself.
  await expect(page.getByRole('form', { name: 'ข้อมูลบัญชีใหม่' })).toHaveCount(0);
  await page.getByRole('button', { name: 'สร้างบัญชี' }).click();
  const createDialog = page.getByRole('dialog', { name: 'สร้างบัญชี' });
  const userForm = createDialog.getByRole('form', { name: 'ข้อมูลบัญชีใหม่' });
  await expect(userForm.getByLabel('ชื่อผู้ใช้')).toBeFocused();
  await userForm.getByLabel('ชื่อผู้ใช้').fill(username);
  await userForm.getByLabel('ชื่อที่แสดง').fill(`ไรเดอร์ E2E ${suffix}`);
  await userForm.getByLabel('บทบาท').selectOption('rider');
  await userForm.getByLabel('รพ.สต.').selectOption('รพ.สต.ปลาโหล');
  // The system gives the next free code for the category; the admin cannot type over it.
  await expect(userForm.getByLabel('รหัสไรเดอร์')).toHaveValue(/^INT-\d{3,}$/);
  await userForm.getByLabel('ประเภทไรเดอร์').selectOption('external');
  await expect(userForm.getByLabel('รหัสไรเดอร์')).toHaveValue(/^EXT-\d{3,}$/);
  await userForm.getByLabel('ประเภทไรเดอร์').selectOption('internal');
  await expect(userForm.getByLabel('รหัสไรเดอร์')).not.toBeEditable();
  await userForm.getByLabel('รหัสผ่านเริ่มต้น').fill('e2e-rider-password');
  await userForm.getByRole('button', { name: 'สร้างบัญชี' }).click();
  await expect(createDialog).toHaveCount(0);
  await expect(page.getByText(`สร้างบัญชี ไรเดอร์ E2E ${suffix} แล้ว`)).toBeVisible();
  const row = page.getByRole('row').filter({ hasText: `ไรเดอร์ E2E ${suffix}` });
  await expect(row).not.toContainText(username);
  await expect(row).toContainText(/INT-\d{3,} \(ภายใน\)/);

  const riderContext = await browser.newContext();
  const riderPage = await riderContext.newPage();
  await riderPage.goto('/login');
  await riderPage.getByLabel('ชื่อผู้ใช้').fill(username);
  await riderPage.getByLabel('รหัสผ่าน').fill('e2e-rider-password');
  await riderPage.getByRole('button', { name: 'เข้าสู่ระบบ' }).click();
  await expect(riderPage).toHaveURL(/\/rider\/scan$/);
  // A password the admin chose must be replaced before the rider can work.
  const passwordForm = riderPage.getByRole('form', { name: 'ตั้งรหัสผ่านใหม่' });
  await passwordForm.getByLabel('รหัสผ่านที่ได้รับจากผู้ดูแลระบบ').fill('e2e-rider-password');
  await passwordForm.getByLabel('รหัสผ่านใหม่ (อย่างน้อย').fill('e2e-rider-own-password');
  await passwordForm.getByLabel('ยืนยันรหัสผ่านใหม่').fill('e2e-rider-own-password');
  await passwordForm.getByRole('button', { name: 'ตั้งรหัสผ่านใหม่' }).click();
  await expect(passwordForm).toHaveCount(0);

  await row.getByRole('button', { name: 'ปิดใช้งาน' }).click();
  // Deactivated accounts are hidden until the admin turns on the switch.
  await expect(row).toBeHidden();
  await page.getByText(/แสดงบัญชีที่ปิดใช้งาน/).click();
  await expect(page.getByRole('switch', { name: /แสดงบัญชีที่ปิดใช้งาน/ })).toBeChecked();
  await expect(row.getByRole('button', { name: 'เปิดใช้งาน' })).toBeVisible();
  await riderPage.reload();
  await expect(riderPage).toHaveURL(/\/login/);
});

test('admin corrects a whole-subdistrict price on the same day and the new price applies', async ({ page }) => {
  await login(page, 'admin.uat');
  await page.goto('/admin/zones');
  const suffix = Date.now().toString().slice(-6);
  const zoneForm = page.getByRole('form', { name: 'เพิ่มโซน' });
  await zoneForm.getByLabel('รหัสตำบล').fill('970000');
  await zoneForm.getByLabel('รหัสหมู่บ้าน').fill(suffix.slice(-2));
  await zoneForm.getByLabel('ชื่อโซน').fill(`โซนราคา ${suffix}`);
  await zoneForm.getByRole('button', { name: 'เพิ่มโซน' }).click();
  await expect(page.getByRole('row').filter({ hasText: `โซนราคา ${suffix}` })).toBeVisible();

  await page.getByRole('navigation', { name: 'เมนูหลัก' }).getByRole('link', { name: 'ค่าบริการ', exact: true }).click();
  const rateForm = page.getByRole('form', { name: 'เพิ่มค่าบริการ' });
  await rateForm.getByRole('combobox', { name: 'ตำบล', exact: true }).selectOption('970000');
  await rateForm.getByLabel('ค่าบริการ (บาท)').fill('30');
  await rateForm.getByRole('button', { name: 'บันทึกค่าบริการ' }).click();
  await expect(page.getByText('ราคาทั้งตำบลวันนี้: 30.00 บาท')).toBeVisible();

  await page.getByRole('button', { name: 'แก้ไขราคาทั้งตำบล' }).click();
  await rateForm.getByLabel('ค่าบริการ (บาท)').fill('20');
  await rateForm.getByRole('button', { name: 'บันทึกค่าบริการ' }).click();
  await expect(page.getByText('ราคาทั้งตำบลวันนี้: 20.00 บาท')).toBeVisible();
  await expect(page.getByRole('row').filter({ hasText: `โซนราคา ${suffix}` })).toContainText('20.00');
});

test('admin moves between settings sections with the tabs at the top', async ({ page }) => {
  await login(page, 'admin.uat');
  await page.goto('/admin/settings');
  const tabs = page.getByRole('tablist', { name: 'หมวดการตั้งค่า' });
  await expect(tabs.getByRole('tab', { name: /ตั้งค่าพื้นฐาน/ })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('heading', { name: 'ตั้งค่าพื้นฐาน' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'License' })).toBeHidden();

  await tabs.getByRole('tab', { name: /License/ }).click();
  await expect(page.getByRole('heading', { name: 'License' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'ตั้งค่าพื้นฐาน' })).toBeHidden();
  await expect(page).toHaveURL(/#settings-license$/);
  await expect(page.getByRole('link', { name: '085-228-7387' })).toHaveAttribute('href', 'tel:0852287387');
  await expect(page.getByRole('link', { name: 'jacky.hokk' })).toHaveAttribute('href', 'https://www.facebook.com/jacky.hokk');
  await expect(page.getByRole('link', { name: 'adminwaritch@moph.go.th' })).toHaveAttribute('href', 'mailto:adminwaritch@moph.go.th');

  // The address keeps the tab, so a reload or a shared link opens the same section.
  await page.reload();
  await expect(tabs.getByRole('tab', { name: /License/ })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('heading', { name: 'License' })).toBeVisible();
});
