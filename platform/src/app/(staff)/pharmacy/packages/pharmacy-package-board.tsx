'use client';

import { useCallback, useEffect, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { DeliveryInfoButton } from '@/app/(staff)/operations/delivery-details';
import { CancelJobDialog, DeleteJobDialog, EditJobDialog, type EditableJob } from '@/app/(staff)/pharmacy/packages/package-job-dialogs';
import { PackageQrSheet, type PackageLabel } from '@/app/(staff)/pharmacy/packages/package-qr-label';
import type { DeliveryAttemptStatus } from '@/domain/delivery/status';
import { callApi } from '@/lib/api-client';
import { forgetIssuedToken, issuedToken, keepIssuedToken } from '@/lib/issued-qr-tokens';
import { EmptyState } from '@/brand/empty-state';
import { Icon } from '@/brand/icons';
import { failureReasonLabels, formatThaiDateTime, shortCode } from '@/lib/labels';
import { isLateReturn } from '@/lib/time';
import { InsuranceChip } from '@/brand/insurance-chip';
import { insuranceGroupLabels, insuranceGroups, type InsuranceGroup } from '@/domain/delivery/insurance-right';

type Zone = { id: string; displayName: string; subdistrictCode: string; subdistrictName: string | null; villageCode: string; healthCenterName?: string | null };
type Row = {
  id: string; visitNumber: string | null; hn: string; patientName: string; telephone?: string | null; deliveryAddress: string; deliveryVersion?: number; zone: Zone;
  insurance?: { group: InsuranceGroup; code: string | null; name: string | null };
  // No rider has ever had this job, so pharmacy may delete it.
  deletable?: boolean;
  latestAttempt: { id: string; status: DeliveryAttemptStatus; failureReason: string | null; failedAt: string | null } | null;
};
type Board = { toPrepare: Row[]; awaitingRider: Row[]; returnRequired: Row[]; canManageZones?: boolean };
export type BoardView = 'prepare' | 'awaiting' | 'returns';

const viewKey: Record<BoardView, 'toPrepare' | 'awaitingRider' | 'returnRequired'> = { prepare: 'toPrepare', awaiting: 'awaitingRider', returns: 'returnRequired' };

type Issued = { attemptId: string; token?: string };

function labelFor(row: Row, issued: Issued & { token: string }): PackageLabel {
  keepIssuedToken(issued.attemptId, issued.token);
  return {
    attemptId: issued.attemptId, token: issued.token, patientName: row.patientName, deliveryAddress: row.deliveryAddress,
    hn: row.hn, visitNumber: row.visitNumber, subdistrictCode: row.zone.subdistrictCode, villageCode: row.zone.villageCode,
    healthCenterName: row.zone.healthCenterName ?? null,
  };
}

// Preparing issues a package and its first QR; for a package already waiting for a rider, a new QR replaces the old one.
function issueRequest(view: BoardView, row: Row): { url: string; body: unknown } {
  return view === 'prepare'
    ? { url: '/api/pharmacy/attempts/prepare', body: { deliveryRequestId: row.id } }
    : { url: `/api/pharmacy/attempts/${row.latestAttempt!.id}/qr`, body: {} };
}

// One pharmacy queue per menu item: packages to prepare, packages waiting for a rider, or medication to take back.
export function PharmacyPackageBoard({ view }: { view: BoardView }) {
  const [board, setBoard] = useState<Board | null>(null);
  const [message, setMessage] = useState('กำลังโหลดรายการ');
  const [labels, setLabels] = useState<PackageLabel[] | null>(null);
  const [reprinting, setReprinting] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState<string | null>(null);
  const [subdistrictFilter, setSubdistrictFilter] = useState('');
  const [zoneFilter, setZoneFilter] = useState('');
  const [rightFilter, setRightFilter] = useState('');
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState<{ job: EditableJob; mode: 'edit' | 'delete' | 'cancel' } | null>(null);

  const load = useCallback(async () => {
    const result = await callApi<Board>('/api/pharmacy/requests');
    if (!result.ok) return setMessage(result.message);
    setBoard(result.data);
    setMessage('');
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function run(key: string, url: string, body: unknown, done: string, row?: Row) {
    setBusy(key);
    const result = await callApi<Issued>(url, { json: body });
    setBusy(null);
    if (!result.ok) return setMessage(result.message);
    const { token } = result.data;
    if (row && token) { setLabels([labelFor(row, { ...result.data, token })]); setReprinting(false); }
    await load();
    window.dispatchEvent(new Event('health-rider:counts'));
    setMessage(done);
  }

  // Prints the label again with the QR this browser issued, after the server confirms that QR is still the live one.
  async function reprint(rows: Row[]) {
    setBusy('reprint');
    const printed: PackageLabel[] = [];
    const missing: string[] = [];
    for (const row of rows) {
      const attemptId = row.latestAttempt!.id;
      const token = issuedToken(attemptId);
      const result = token ? await callApi<Issued>(`/api/pharmacy/attempts/${attemptId}/qr/reprint`, { json: { token } }) : null;
      if (token && result?.ok) printed.push(labelFor(row, { attemptId, token }));
      else {
        if (token) forgetIssuedToken(attemptId);
        missing.push(row.patientName);
      }
    }
    setBusy(null);
    if (printed.length > 0) { setLabels(printed); setReprinting(true); }
    setMessage(missing.length === 0
      ? `พิมพ์ฉลากซ้ำ ${printed.length} ชิ้น ใช้ QR เดิม`
      : `พิมพ์ซ้ำไม่ได้ ${missing.length} ราย (${missing.join(', ')}) เพราะเครื่องนี้ไม่มี QR เดิม หรือ QR เดิมใช้ไม่ได้แล้ว กด "ออก QR ใหม่" แทน`);
  }

  // Issues the QR for every ticked row one by one, so one failure does not lose the labels already issued.
  async function printSelected(rows: Row[]) {
    setBusy('batch');
    const issued: PackageLabel[] = [];
    const failed: string[] = [];
    for (const row of rows) {
      const { url, body } = issueRequest(view, row);
      const result = await callApi<Issued>(url, { json: body });
      const token = result.ok ? result.data.token : undefined;
      if (result.ok && token) issued.push(labelFor(row, { ...result.data, token }));
      else failed.push(row.patientName);
    }
    setBusy(null);
    setSelected(new Set());
    if (issued.length > 0) { setLabels(issued); setReprinting(false); }
    await load();
    window.dispatchEvent(new Event('health-rider:counts'));
    setMessage(failed.length === 0 ? `ออก QR แล้ว ${issued.length} ชิ้น พิมพ์ฉลากติดพัสดุ` : `ออก QR แล้ว ${issued.length} ชิ้น ไม่สำเร็จ ${failed.length} ราย: ${failed.join(', ')}`);
  }

  function toggle(id: string) {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }

  const allRows = board ? board[viewKey[view]] : [];
  const subdistricts = new Map<string, string>();
  for (const row of allRows) {
    if (!subdistricts.has(row.zone.subdistrictCode) || row.zone.subdistrictName) {
      subdistricts.set(row.zone.subdistrictCode, row.zone.subdistrictName ?? `ตำบล ${row.zone.subdistrictCode}`);
    }
  }
  const zones = new Map<string, string>();
  for (const row of allRows) {
    if (!subdistrictFilter || row.zone.subdistrictCode === subdistrictFilter) zones.set(row.zone.id, row.zone.displayName);
  }
  // Every queue has a search box: pharmacy looks up the patient in hand by HN or name words.
  const terms = query.trim().split(/\s+/).filter(Boolean);
  const emptyText = (none: string) => (terms.length > 0 ? 'ไม่พบคนไข้ที่ตรงกับคำค้นหา' : none);
  const rightOf = (row: Row): InsuranceGroup => row.insurance?.group ?? 'unknown';
  const rights = new Set(allRows.map(rightOf));
  const inZone = allRows.filter((row) => (!subdistrictFilter || row.zone.subdistrictCode === subdistrictFilter) && (!zoneFilter || row.zone.id === zoneFilter)
    && (!rightFilter || rightOf(row) === rightFilter));
  const rightChip = (row: Row) => <InsuranceChip group={rightOf(row)} code={row.insurance?.code ?? null} name={row.insurance?.name ?? null} />;
  const shown = inZone.filter((row) => terms.every((term) => `${row.hn} ${row.patientName}`.includes(term)));
  // No QR goes out for a village no รพ.สต. looks after; the server refuses it too. Reprinting a QR already issued is still fine.
  const blocked = (row: Row) => view !== 'returns' && !row.zone.healthCenterName;
  const blockedCount = allRows.filter(blocked).length;
  const selectable = shown.filter((row) => !blocked(row));
  const ticked = selectable.filter((row) => selected.has(row.id));
  const allTicked = selectable.length > 0 && ticked.length === selectable.length;
  const canManageZones = board?.canManageZones === true;
  const zoneLink = (text: string, label?: string) => canManageZones
    ? <Link href="/admin/zones" className="btn btn-warning btn-small" aria-label={label}>{text}</Link>
    : null;
  const noHealthCenterBanner = blockedCount > 0 && (
    <div className="zone-alert" role="alert">
      <p>
        <span><Icon name="alert" /> มี {blockedCount} งานที่ออก QR ไม่ได้ เพราะโซนยังไม่มี รพ.สต. รับผิดชอบ</span>
        <small>{canManageZones ? 'ตั้ง รพ.สต. ให้โซนที่เมนูโซนจัดส่ง หรือกด "แก้ไข" เพื่อเปลี่ยนโซนของงาน' : 'แจ้งผู้ดูแลระบบให้ตั้ง รพ.สต. ที่เมนูโซนจัดส่ง หรือกด "แก้ไข" เพื่อเปลี่ยนโซนของงาน'}</small>
      </p>
      {zoneLink('ไปจัดการโซน')}
    </div>
  );
  const healthCenterTag = (row: Row) => (blocked(row)
    ? <span className="hc-tag hc-missing">ยังไม่มี รพ.สต. รับผิดชอบ</span>
    : row.zone.healthCenterName && <span className="hc-tag">{row.zone.healthCenterName}</span>);
  const blockedActions = (row: Row) => (
    <>
      <button type="button" disabled>ออก QR ไม่ได้</button>
      {zoneLink('จัดการโซน', `จัดการโซนของ ${row.patientName}`)}
    </>
  );

  // Shown on the queues that issue QR: tick people one by one, or every package in the filtered zone.
  const selectBar = (action: string, extra?: ReactNode) => (
    <div className="select-bar">
      <label>
        <input
          type="checkbox"
          checked={allTicked}
          disabled={selectable.length === 0}
          onChange={() => setSelected(allTicked ? new Set() : new Set(selectable.map((row) => row.id)))}
        />
        เลือกทั้งหมด{terms.length > 0 ? 'ที่ค้นพบ' : zoneFilter ? 'ในโซนนี้' : subdistrictFilter ? 'ในตำบลนี้' : ''} ({selectable.length})
      </label>
      <button type="button" className="btn btn-primary btn-small" disabled={ticked.length === 0 || busy !== null} onClick={() => void printSelected(ticked)}>
        {busy === 'batch' ? 'กำลังออก QR' : `${action} (${ticked.length})`}
      </button>
      {extra}
    </div>
  );
  const pick = (row: Row) => (
    <label className="pick">
      <input type="checkbox" checked={!blocked(row) && selected.has(row.id)} disabled={blocked(row)} onChange={() => toggle(row.id)} aria-label={`เลือกพิมพ์ ${row.patientName}`} />
      เลือกพิมพ์
    </label>
  );

  // The latest package of a request, for the details pop-up; a request not yet prepared has none.
  const info = (row: Row) => row.latestAttempt && <DeliveryInfoButton attemptId={row.latestAttempt.id} patientName={row.patientName} />;

  // Edit and delete sit on every row of the two queues before a rider has the package; both open a confirmation pop-up.
  const jobOf = (row: Row): EditableJob => ({
    id: row.id, hn: row.hn, patientName: row.patientName, telephone: row.telephone ?? null, deliveryAddress: row.deliveryAddress,
    deliveryVersion: row.deliveryVersion ?? 1, zoneId: row.zone.id, zoneName: row.zone.displayName,
    packageCode: row.latestAttempt?.status === 'prepared' ? shortCode(row.latestAttempt.id) : null,
    // On "รอไรเดอร์รับงาน", delete removes only the waiting package and the job returns to "เตรียมพัสดุ".
    packageId: view === 'awaiting' && row.latestAttempt?.status === 'prepared' ? row.latestAttempt.id : null,
  });
  const editButtons = (row: Row) => (
    <>
      <button type="button" className="btn btn-secondary btn-small" disabled={busy !== null} onClick={() => setEditing({ job: jobOf(row), mode: 'edit' })} aria-label={`แก้ไข ${row.patientName}`}>
        แก้ไข
      </button>
      {(view === 'awaiting' || row.deletable !== false) && (
        <button type="button" className="btn btn-danger btn-small" disabled={busy !== null} onClick={() => setEditing({ job: jobOf(row), mode: 'delete' })} aria-label={`ลบ ${row.patientName}`}>
          ลบ
        </button>
      )}
      {view === 'prepare' && row.deletable === false && row.latestAttempt?.status === 'returned' && (
        <button type="button" className="btn btn-danger btn-small" disabled={busy !== null} onClick={() => setEditing({ job: jobOf(row), mode: 'cancel' })} aria-label={`ยกเลิกรายการ ${row.patientName}`}>
          ยกเลิกรายการ
        </button>
      )}
    </>
  );
  async function afterChange(done: string) {
    setEditing(null);
    setSelected(new Set());
    await load();
    window.dispatchEvent(new Event('health-rider:counts'));
    setMessage(done);
  }

  return (
    <div>
      {editing?.mode === 'edit' && <EditJobDialog job={editing.job} onClose={() => setEditing(null)} onSaved={(done) => void afterChange(done)} />}
      {editing?.mode === 'cancel' && <CancelJobDialog job={editing.job} onClose={() => setEditing(null)} onCancelled={(done) => void afterChange(done)} />}
      {editing?.mode === 'delete' && <DeleteJobDialog job={editing.job} onClose={() => setEditing(null)} onDeleted={(done) => void afterChange(done)} />}
      {board && (
        <div className="filter-bar">
          <label>
            ตำบล
            <select value={subdistrictFilter} onChange={(event) => { setSubdistrictFilter(event.target.value); setZoneFilter(''); }}>
              <option value="">ทุกตำบล</option>
              {[...subdistricts.entries()].sort(([left], [right]) => left.localeCompare(right)).map(([code, name]) => (
                <option key={code} value={code}>{name}</option>
              ))}
            </select>
          </label>
          <label>
            โซนจัดส่ง
            <select value={zoneFilter} onChange={(event) => setZoneFilter(event.target.value)}>
              <option value="">ทุกโซน</option>
              {[...zones.entries()].sort(([, left], [, right]) => left.localeCompare(right, 'th', { numeric: true })).map(([id, name]) => (
                <option key={id} value={id}>{name}</option>
              ))}
            </select>
          </label>
          <label>
            สิทธิการรักษา
            <select value={rightFilter} onChange={(event) => setRightFilter(event.target.value)}>
              <option value="">ทุกสิทธิ</option>
              {insuranceGroups.filter((group) => rights.has(group)).map((group) => (
                <option key={group} value={group}>{insuranceGroupLabels[group]}</option>
              ))}
            </select>
          </label>
          <label>
            ค้นหา HN / ชื่อคนไข้
            <input type="search" list="package-patients" autoComplete="off" value={query} onChange={(event) => setQuery(event.target.value)} />
          </label>
        </div>
      )}
      {/* The browser suggests matching patients while typing; picking one fills "name HN", which narrows to that patient. */}
      <datalist id="package-patients">
        {inZone.map((row) => <option key={row.id} value={`${row.patientName} ${row.hn}`} />)}
      </datalist>
      <p aria-live="polite">{message}</p>
      {board && view !== 'returns' && noHealthCenterBanner}
      {labels && <PackageQrSheet labels={labels} reprint={reprinting} onClose={() => setLabels(null)} />}
      {board && view === 'prepare' && (
        <section>
          <h2>ต้องเตรียมพัสดุ ({shown.length})</h2>
          {shown.length === 0 ? <EmptyState text={emptyText('ไม่มีรายการที่ต้องเตรียมพัสดุ')} /> : (
            <>
            {selectBar('เตรียมพัสดุและพิมพ์ QR ที่เลือก')}
            <ul className="pick-list">
              {shown.map((row) => (
                <li key={row.id} className={blocked(row) ? 'row-blocked' : undefined}>
                  {pick(row)}
                  <p><strong>{row.patientName}</strong> {rightChip(row)} · HN {row.hn} · {row.zone.displayName} {healthCenterTag(row)}</p>
                  {row.latestAttempt?.status === 'returned' && <p>ส่งใหม่หลังรับยาคืนแล้ว {info(row)}</p>}
                  <div className="row-actions">
                    {blocked(row) ? blockedActions(row) : (
                      <button type="button" disabled={busy === row.id} onClick={() => void run(row.id, '/api/pharmacy/attempts/prepare', { deliveryRequestId: row.id }, 'เตรียมพัสดุแล้ว พิมพ์ฉลาก QR ติดพัสดุ', row)}>
                        {busy === row.id ? 'กำลังเตรียม' : 'เตรียมพัสดุและออก QR'}
                      </button>
                    )}
                    {editButtons(row)}
                  </div>
                </li>
              ))}
            </ul>
            </>
          )}
        </section>
      )}
      {board && view === 'awaiting' && (
        <section>
          <h2>รอไรเดอร์รับงาน ({shown.length})</h2>
          {shown.length === 0 ? <EmptyState text={emptyText('ไม่มีพัสดุที่รอไรเดอร์รับงาน')} /> : (
            <>
            {selectBar('ออก QR ใหม่และพิมพ์ที่เลือก', (
              <button type="button" className="btn btn-small btn-reprint" disabled={ticked.length === 0 || busy !== null} onClick={() => void reprint(ticked)}>
                {busy === 'reprint' ? 'กำลังพิมพ์ซ้ำ' : `พิมพ์ซ้ำ QR เดิมที่เลือก (${ticked.length})`}
              </button>
            ))}
            <ul className="pick-list">
              {shown.map((row) => row.latestAttempt && (
                <li key={row.id} className={blocked(row) ? 'row-blocked' : undefined}>
                  {pick(row)}
                  <p><strong>{row.patientName}</strong> {rightChip(row)} · พัสดุ {shortCode(row.latestAttempt.id)} · {row.zone.displayName} {healthCenterTag(row)}</p>
                  <div className="row-actions">
                    <button type="button" className="btn-reprint" disabled={busy !== null} onClick={() => void reprint([row])} aria-label={`พิมพ์ซ้ำ ${row.patientName}`}>
                      พิมพ์ซ้ำ
                    </button>
                    {blocked(row) ? blockedActions(row) : (
                      <button type="button" disabled={busy === row.latestAttempt.id} onClick={() => void run(row.latestAttempt!.id, `/api/pharmacy/attempts/${row.latestAttempt!.id}/qr`, {}, 'ออก QR ใหม่แล้ว QR เดิมใช้ไม่ได้อีก', row)}>
                        ออก QR ใหม่
                      </button>
                    )}
                    {editButtons(row)}
                    {info(row)}
                  </div>
                </li>
              ))}
            </ul>
            </>
          )}
        </section>
      )}
      {board && view === 'returns' && (
        <section>
          <h2>รอรับยาคืน ({shown.length})</h2>
          {shown.length === 0 ? <EmptyState text={emptyText('ไม่มียาที่รอรับคืน')} /> : (
            <ul>
              {shown.map((row) => row.latestAttempt && (
                <li key={row.id}>
                  <p><strong>{row.patientName}</strong> {rightChip(row)} · พัสดุ {shortCode(row.latestAttempt.id)} {info(row)}</p>
                  <p>เหตุผล: {failureReasonLabels[row.latestAttempt.failureReason as keyof typeof failureReasonLabels] ?? '-'} · {formatThaiDateTime(row.latestAttempt.failedAt)}
                    {isLateReturn(row.latestAttempt.failedAt) && <> <span className="chip chip-warning">คืนช้ากว่ากำหนด</span></>}</p>
                  <button type="button" disabled={busy === row.latestAttempt.id} onClick={() => void run(row.latestAttempt!.id, `/api/pharmacy/attempts/${row.latestAttempt!.id}/return`, {}, 'รับยาคืนแล้ว เตรียมพัสดุใหม่ได้เมื่อพร้อมส่งอีกครั้ง')}>
                    ยืนยันรับยาคืน
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}
