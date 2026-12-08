import { currentLicense } from '@/license/license-store';
import type { Site } from '@/domain/system-update/releases';
import { isLicensedEdition } from '@/lib/edition';

// This server as a release audience: its edition, and on a licensed site the facility code in its license key.
export async function currentSite(): Promise<Site> {
  if (!isLicensedEdition()) return { edition: 'vendor', customer: null };
  const { license } = await currentLicense();
  return { edition: 'licensed', customer: license?.licensee.code ?? null };
}
