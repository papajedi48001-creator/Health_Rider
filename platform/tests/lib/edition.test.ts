import { expect, test } from 'vitest';
import { isLicensedEdition } from '@/lib/edition';

test('only HEALTH_RIDER_EDITION=licensed is the licensed edition', () => {
  expect(isLicensedEdition({ HEALTH_RIDER_EDITION: 'licensed' })).toBe(true);
  expect(isLicensedEdition({ HEALTH_RIDER_EDITION: ' licensed ' })).toBe(true);
  expect(isLicensedEdition({})).toBe(false);
  expect(isLicensedEdition({ HEALTH_RIDER_EDITION: 'vendor' })).toBe(false);
});
