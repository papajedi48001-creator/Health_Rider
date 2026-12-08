import { expect, test } from '@playwright/test';
import { login } from './login';

test('pharmacy opens the manual from the menu with its own section first', async ({ page }) => {
  await login(page, 'pharmacy.uat');
  await page.getByRole('navigation', { name: 'เมนูหลัก' }).getByRole('link', { name: 'คู่มือการใช้งาน' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'คู่มือการใช้งาน' })).toBeVisible();
  const toc = page.getByRole('navigation', { name: 'สารบัญคู่มือ' }).getByRole('link');
  await expect(toc.nth(2)).toContainText('สำหรับเภสัชกรรม');
  await expect(page.getByRole('link', { name: 'คู่มือการใช้งาน PDF' })).toHaveAttribute('href', /health-rider-user-manual\.pdf$/);
  // The administrator manual is for administrators only, in the menu and as a PDF.
  await expect(page.getByRole('link', { name: 'คู่มือผู้ดูแลระบบ PDF' })).toHaveCount(0);
  await expect(toc.filter({ hasText: 'License และการเปิดใช้งาน' })).toHaveCount(0);
  await expect(page.getByRole('img', { name: 'หน้าเข้าสู่ระบบ' })).toBeVisible();
});

test('an administrator reads both manuals and downloads either PDF', async ({ page }) => {
  await login(page, 'admin.uat');
  await page.goto('/help');
  await expect(page.getByRole('link', { name: 'คู่มือผู้ดูแลระบบ PDF' })).toHaveAttribute('href', /health-rider-admin-manual\.pdf$/);
  await expect(page.getByRole('navigation', { name: 'สารบัญคู่มือ' }).getByRole('link', { name: /License และการเปิดใช้งาน/ })).toContainText('A2');
});

test('a rider reaches the manual from their account page', async ({ page }) => {
  await login(page, 'rider.internal.uat');
  await page.goto('/rider/profile');
  await page.getByRole('link', { name: 'คู่มือการใช้งาน' }).click();
  await expect(page.getByRole('heading', { level: 2, name: 'สำหรับไรเดอร์' })).toBeVisible();
});
