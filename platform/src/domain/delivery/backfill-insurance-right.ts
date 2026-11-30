import { insuranceGroupOf } from '@/domain/delivery/insurance-right';
import type { HosPttype } from '@/hos/types';

// Jobs confirmed before the insurance right was kept have none. Once per server process they are looked up in
// HOSxP by visit number (ovst.pttype) and saved, so the report by right covers them too. A job whose visit HOSxP
// no longer has stays "unknown". HOSxP being down never blocks the page; the sweep tries again a few minutes later.
type Hos = { visitPttypes(visitNumbers: string[]): Promise<Map<string, string>>; pttypes(): Promise<Map<string, HosPttype>> };
type Store = {
  deliveryRequest: {
    findMany(args: { where: { pttype: null; hosVisitNumber: { not: null } }; select: { id: true; hosVisitNumber: true } }): Promise<Array<{ id: string; hosVisitNumber: string | null }>>;
    update(args: { where: { id: string }; data: { pttype: string; pttypeName: string | null; insuranceGroup: string } }): Promise<unknown>;
  };
};

const retryAfterMs = 5 * 60_000;
const visitsPerQuery = 500;

export function createInsuranceBackfill() {
  let done = false;
  let retryAt = 0;
  let running: Promise<number> | null = null;

  async function sweep(hos: () => Promise<Hos>, store: Store): Promise<number> {
    const rows = await store.deliveryRequest.findMany({ where: { pttype: null, hosVisitNumber: { not: null } }, select: { id: true, hosVisitNumber: true } });
    if (rows.length === 0) return 0;
    const source = await hos();
    const visits = [...new Set(rows.map((row) => row.hosVisitNumber as string))];
    const byVisit = new Map<string, string>();
    for (let index = 0; index < visits.length; index += visitsPerQuery) {
      for (const [visit, pttype] of await source.visitPttypes(visits.slice(index, index + visitsPerQuery))) byVisit.set(visit, pttype);
    }
    const names = await source.pttypes();
    let updated = 0;
    for (const row of rows) {
      const pttype = byVisit.get(row.hosVisitNumber as string);
      if (!pttype) continue;
      const known = names.get(pttype);
      const pttypeName = known?.name || null;
      await store.deliveryRequest.update({
        where: { id: row.id },
        data: { pttype, pttypeName, insuranceGroup: insuranceGroupOf(pttype, pttypeName, known?.schemeCode ?? null) },
      });
      updated += 1;
    }
    return updated;
  }

  // Returns how many jobs it filled; 0 once done, while waiting to retry, or on failure.
  return async function backfill(hos: () => Promise<Hos>, store: Store, now = Date.now()): Promise<number> {
    if (done || now < retryAt) return 0;
    running ??= sweep(hos, store)
      .then((count) => { done = true; return count; })
      .catch((error: unknown) => {
        retryAt = now + retryAfterMs;
        console.warn('Filling insurance rights from HOSxP failed:', error instanceof Error ? error.message : error);
        return 0;
      })
      .finally(() => { running = null; });
    return running;
  };
}

export const backfillInsuranceRights = createInsuranceBackfill();
