import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { connection } from 'next/server';
import { withBasePath } from '@/lib/base-path';
import { AppShell } from '@/pwa/app-shell';
import { ScrollJump } from '@/brand/scroll-jump';
import { themeCss, themeTokens } from '@/brand/brand';
import { BrandProvider } from '@/brand/brand-context';
import { currentBrand } from '@/brand/brand-store';
import './globals.css';

export async function generateMetadata(): Promise<Metadata> {
  await connection();
  const brand = await currentBrand();
  return {
    title: `ระบบจัดการ ${brand.appName}`,
    description: `ระบบบริหารการส่งยาถึงบ้าน ${brand.hospitalName}`,
    manifest: withBasePath('/manifest.webmanifest'),
    icons: { icon: withBasePath('/icon.svg'), apple: withBasePath('/icon-192.png') },
  };
}

export async function generateViewport(): Promise<Viewport> {
  await connection();
  const brand = await currentBrand();
  return { themeColor: themeTokens(brand.theme).primary, width: 'device-width', initialScale: 1 };
}

// The brand (names and colour theme) is read per request, so a change in settings shows on the next page load.
export default async function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  await connection();
  const brand = await currentBrand();
  return (
    <html lang="th">
      <head>
        <style id="brand-theme">{themeCss(brand.theme)}</style>
      </head>
      <body>
        <BrandProvider brand={brand}>
          <AppShell />
          {children}
          <ScrollJump />
        </BrandProvider>
      </body>
    </html>
  );
}
