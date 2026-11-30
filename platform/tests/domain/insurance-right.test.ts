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
