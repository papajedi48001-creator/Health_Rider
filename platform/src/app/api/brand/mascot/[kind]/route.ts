import { NextRequest, NextResponse } from 'next/server';
import { isMascotKind, readMascot } from '@/brand/mascot-storage';
import { handleRoute } from '@/lib/route';

export const dynamic = 'force-dynamic';

// The uploaded mascot, shown on the login and lock screens too, so no sign-in is needed. Pages ask with
// ?v=<upload time>, so the browser may keep each version.
export async function GET(_request: NextRequest, context: { params: Promise<{ kind: string }> }) {
  return handleRoute(async () => {
    const { kind } = await context.params;
    const picture = isMascotKind(kind) ? await readMascot(kind) : null;
    if (!picture) return NextResponse.json({ message: 'ไม่พบรูปมาสคอต' }, { status: 404 });
    return new NextResponse(new Uint8Array(picture), {
      headers: { 'content-type': 'image/png', 'cache-control': 'public, max-age=31536000, immutable', 'x-content-type-options': 'nosniff' },
    });
  });
}
