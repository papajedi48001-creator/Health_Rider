// The licensed edition hospitals install with install/install.sh or install.ps1 (compose.install.yaml sets
// HEALTH_RIDER_EDITION=licensed). Only the vendor's own server hands out the installer, so that edition has no
// Settings > Download tab, no /download page and no installer download.
export function isLicensedEdition(environment: Record<string, string | undefined> = process.env): boolean {
  return environment.HEALTH_RIDER_EDITION?.trim() === 'licensed';
}
