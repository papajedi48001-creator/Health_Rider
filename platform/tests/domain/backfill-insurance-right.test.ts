import { expect, test, vi } from 'vitest';
import { createInsuranceBackfill } from '@/domain/delivery/backfill-insurance-right';

test('fills the insurance right of older jobs from their HOSxP visit, once', async () => {
  const update = vi.fn(async () => undefined);
  const store = { deliveryRequest: {
    findMany: vi.fn(async () => [{ id: 'r1', hosVisitNumber: 'VN1' }, { id: 'r2', hosVisitNumber: 'VN2' }]),
    update,
  } };
  const hos = async () => ({
    visitPttypes: async () => new Map([['VN1', '10']]),
    pttypes: async () => new Map([['10', { name: 'UC ในเขต', schemeCode: 'UCS' }]]),
  });
  const backfill = createInsuranceBackfill();
  await expect(backfill(hos, store)).resolves.toBe(1);
  expect(update).toHaveBeenCalledWith({ where: { id: 'r1' }, data: { pttype: '10', pttypeName: 'UC ในเขต', insuranceGroup: 'uc' } });
  await expect(backfill(hos, store)).resolves.toBe(0);
  expect(store.deliveryRequest.findMany).toHaveBeenCalledTimes(1);
});

test('a HOSxP outage is retried later instead of failing the page', async () => {
  const store = { deliveryRequest: { findMany: vi.fn(async () => [{ id: 'r1', hosVisitNumber: 'VN1' }]), update: vi.fn() } };
  const backfill = createInsuranceBackfill();
  const down = async () => { throw new Error('down'); };
  await expect(backfill(down, store, 0)).resolves.toBe(0);
  await expect(backfill(down, store, 1000)).resolves.toBe(0);
  expect(store.deliveryRequest.findMany).toHaveBeenCalledTimes(1);
});
