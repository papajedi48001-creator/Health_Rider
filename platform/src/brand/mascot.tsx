'use client';

import { useBrand } from '@/brand/brand-context';
import { withBasePath } from '@/lib/base-path';

// The original mascot, "น้องภูไทไรเดอร์": a smiling rider in a teal helmet giving a thumbs-up and holding the medicine bag.
// An installation may upload its own (Settings > Brand); then every variant uses the uploaded pictures.
// Bump `v` whenever the original images change: the service worker keeps /brand/ files until their URL changes.
const v = '?v=2';
const sources = {
  full: { webp: withBasePath('/brand/mascot.webp') + v, png: withBasePath('/brand/mascot.png') + v, ratio: 2525 / 2781 },
  small: { webp: withBasePath('/brand/mascot-small.webp') + v, png: withBasePath('/brand/mascot-small.png') + v, ratio: 2525 / 2781 },
  face: { webp: withBasePath('/brand/mascot-face.webp') + v, png: withBasePath('/brand/mascot-face.png') + v, ratio: 1 },
} as const;

export function Mascot({ width = 220, variant, alt, className }: { width?: number; variant?: keyof typeof sources; alt?: string; className?: string }) {
  const { mascot } = useBrand();
  const kind = variant ?? (width > 260 ? 'full' : 'small');
  const source = sources[kind];
  // Without an uploaded face, the face variant shows the top of the uploaded full picture.
  const uploaded = kind === 'face' && mascot.face ? { kind: 'face', version: mascot.face, crop: false }
    : mascot.full ? { kind: 'full', version: mascot.full, crop: kind === 'face' } : null;
  const classes = `mascot${uploaded ? ' mascot-custom' : ''}${uploaded?.crop ? ' mascot-face-crop' : ''}${className ? ` ${className}` : ''}`;
  if (uploaded) {
    // An uploaded picture keeps its own proportions; only the width is fixed.
    return (
      <picture className={classes}>
        {/* eslint-disable-next-line @next/next/no-img-element -- an uploaded brand image served by the app */}
        <img src={withBasePath(`/api/brand/mascot/${uploaded.kind}?v=${uploaded.version}`)} width={width} alt={alt ?? ''} aria-hidden={alt ? undefined : true} decoding="async" />
      </picture>
    );
  }
  return (
    <picture className={classes}>
      <source srcSet={source.webp} type="image/webp" />
      {/* eslint-disable-next-line @next/next/no-img-element -- a static brand image served from /public */}
      <img src={source.png} width={width} height={Math.round(width * source.ratio)} alt={alt ?? ''} aria-hidden={alt ? undefined : true} decoding="async" />
    </picture>
  );
}
