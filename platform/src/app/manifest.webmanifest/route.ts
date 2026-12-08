import { NextResponse } from 'next/server';
import { themeTokens } from '@/brand/brand';
import { currentBrand } from '@/brand/brand-store';

export const dynamic = 'force-dynamic';

// The install name and colour follow the brand settings; the paths stay relative so the app's base path applies.
export async function GET() {
  const brand = await currentBrand();
  const manifest = {
    id: './',
    name: `${brand.appName} ${brand.hospitalName}`,
    short_name: brand.appName,
    lang: 'th',
    start_url: './',
    scope: './',
    display: 'standalone',
    background_color: '#F2F6F8',
    theme_color: themeTokens(brand.theme).primary.toUpperCase(),
    icons: [
      { src: './icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: './icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: './icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
      { src: './icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
    ],
  };
  return NextResponse.json(manifest, { headers: { 'content-type': 'application/manifest+json; charset=utf-8', 'cache-control': 'no-cache' } });
}
