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

test('filters by any ticked HOSxP rights and lists rights under their scheme', async () => {
  const { insuranceFilterOptions, matchesInsuranceFilter } = await import('@/domain/delivery/insurance-right');
  const items = [
    { group: 'uc' as const, code: '10', name: 'UC ในเขต' },
    { group: 'uc' as const, code: '89', name: 'UC ผู้สูงอายุ' },
    { group: 'uc' as const, code: '89', name: 'UC ผู้สูงอายุ' },
    { group: 'ofc' as const, code: '11', name: 'ข้าราชการ' },
    { group: 'unknown' as const, code: null, name: null },
  ];
  const count = (keys: string[]) => items.filter((item) => matchesInsuranceFilter(new Set(keys), item)).length;
  expect(count([])).toBe(5);
  expect(count(['89'])).toBe(2);
  expect(count(['89', '11'])).toBe(3);
  expect(count(['group:unknown'])).toBe(1);
  expect(insuranceFilterOptions(items)).toEqual([
    { group: 'uc', label: 'UC บัตรทอง', count: 3, rights: [{ key: '89', name: 'UC ผู้สูงอายุ', count: 2 }, { key: '10', name: 'UC ในเขต', count: 1 }] },
    { group: 'ofc', label: 'ข้าราชการ', count: 1, rights: [{ key: '11', name: 'ข้าราชการ', count: 1 }] },
    { group: 'unknown', label: 'ไม่ทราบสิทธิ', count: 1, rights: [{ key: 'group:unknown', name: 'ไม่ทราบสิทธิ', count: 1 }] },
  ]);
});
