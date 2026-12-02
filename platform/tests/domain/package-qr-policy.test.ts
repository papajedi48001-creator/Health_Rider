import { describe, expect, it } from 'vitest';
import { packageQrLifetimeMs } from '@/domain/delivery/package-qr-policy';

describe('package QR lifetime', () => {
  it('keeps a label prepared yesterday scannable today and over a long weekend', () => {
    expect(packageQrLifetimeMs).toBeGreaterThanOrEqual(4 * 24 * 60 * 60 * 1000);
  });
});
