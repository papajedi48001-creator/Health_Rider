import { createReadStream } from 'node:fs';
import { Readable } from 'node:stream';
import { NextRequest, NextResponse } from 'next/server';
import { LoginThrottle } from '@/auth/login-throttle';
import { checkDownloadCode, installerFile } from '@/download/installer';
import { withBasePath } from '@/lib/base-path';
import { isLicensedEdition } from '@/lib/edition';
import { clientAddress, isCrossSiteRequest } from '@/lib/request-origin';

export const dynamic = 'force-dynamic';

// Same window as sign-in: 10 wrong codes from one address wait 15 minutes.
const throttle = new LoginThrottle(10);

// A relative location, like sign-in: behind the HTTPS proxy request.url is the container's own address.
function back(error: string) {
  return new NextResponse(null, { status: 303, headers: { location: withBasePath(`/download?error=${error}`) } });
}

// The form on /download posts the code here; a right code gets the installer zip.
export async function POST(request: NextRequest) {
  if (isLicensedEdition()) return NextResponse.json({ message: 'ไม่พบหน้านี้' }, { status: 404 });
  if (isCrossSiteRequest(request)) return NextResponse.json({ message: 'ไม่อนุญาตคำขอจากเว็บไซต์อื่น' }, { status: 403 });
  const address = clientAddress(request) ?? 'unknown';
  const now = Date.now();
  if (throttle.isBlocked(address, now)) return back('wait');
  const form = await request.formData().catch(() => null);
  const code = String(form?.get('code') ?? '').trim();
  if (!(await checkDownloadCode(code))) {
    throttle.recordFailure(address, now);
    return back('code');
  }
  const file = await installerFile();
  if (!file) return back('missing');
  const body = Readable.toWeb(createReadStream(file.path)) as ReadableStream<Uint8Array>;
  return new NextResponse(body, {
    headers: {
      'content-type': 'application/zip',
      'content-length': String(file.size),
      'content-disposition': `attachment; filename="${file.name}"`,
      'cache-control': 'no-store',
    },
  });
}
