import { expect, test } from 'vitest';
import { insuranceGroupOf } from '@/domain/delivery/insurance-right';

test('groups a right by its NHSO scheme code first', () => {
  expect(insuranceGroupOf('10', 'อะไรก็ได้', 'UCS')).toBe('uc');
  expect(insuranceGroupOf('11', null, 'ofc')).toBe('ofc');
  expect(insuranceGroupOf('A7', null, 'SSS')).toBe('sss');
  expect(insuranceGroupOf('L1', null, 'LGO')).toBe('lgo');
});

test('falls back to the right name when the scheme code is blank', () => {
  expect(insuranceGroupOf('89', 'UC ผู้สูงอายุ 60 ปีขึ้นไป', null)).toBe('uc');
  expect(insuranceGroupOf('20', 'บัตรทอง ในเขต', null)).toBe('uc');
  expect(insuranceGroupOf('11', 'ข้าราชการ เบิกจ่ายตรง', null)).toBe('ofc');
  expect(insuranceGroupOf('A7', 'ประกันสังคม ในเครือข่าย', null)).toBe('sss');
  expect(insuranceGroupOf('L1', 'พนักงานส่วนท้องถิ่น (อปท.)', null)).toBe('lgo');
  expect(insuranceGroupOf('90', 'ชำระเงินเอง', null)).toBe('other');
});

test('a visit without a right is unknown', () => {
  expect(insuranceGroupOf(null, null, null)).toBe('unknown');
});

test('filters by a whole scheme or by one HOSxP right, and lists rights under their scheme', async () => {
  const { insuranceFilterOptions, matchesInsuranceFilter } = await import('@/domain/delivery/insurance-right');
  const items = [
    { group: 'uc' as const, code: '10', name: 'UC ในเขต' },
    { group: 'uc' as const, code: '89', name: 'UC ผู้สูงอายุ' },
    { group: 'uc' as const, code: '89', name: 'UC ผู้สูงอายุ' },
    { group: 'ofc' as const, code: '11', name: 'ข้าราชการ' },
    { group: 'unknown' as const, code: null, name: null },
  ];
  expect(items.filter((item) => matchesInsuranceFilter('group:uc', item))).toHaveLength(3);
  expect(items.filter((item) => matchesInsuranceFilter('code:89', item))).toHaveLength(2);
  expect(items.filter((item) => matchesInsuranceFilter('', item))).toHaveLength(5);
  expect(insuranceFilterOptions(items)).toEqual([
    { group: 'uc', label: 'UC บัตรทอง', count: 3, rights: [{ code: '89', name: 'UC ผู้สูงอายุ', count: 2 }, { code: '10', name: 'UC ในเขต', count: 1 }] },
    { group: 'ofc', label: 'ข้าราชการ', count: 1, rights: [{ code: '11', name: 'ข้าราชการ', count: 1 }] },
    { group: 'unknown', label: 'ไม่ทราบสิทธิ', count: 1, rights: [] },
  ]);
});
