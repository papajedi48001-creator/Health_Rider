'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { deliveryAttemptStatuses, type DeliveryAttemptStatus } from '@/domain/delivery/status';
import { Icon, type IconName } from '@/brand/icons';
import { statusTone } from '@/lib/status-tone';
import { callApi } from '@/lib/api-client';
import { withBasePath } from '@/lib/base-path';
import { formatThaiDateTime, shortCode, statusLabels } from '@/lib/labels';
import { bangkokDateString } from '@/lib/time';
import { DeliveryDetails } from '@/app/(staff)/operations/delivery-details';
import { PersonName } from '@/account/person-name';
import { ThaiDatePicker } from '@/brand/thai-date-picker';

const statusIcons: Record<DeliveryAttemptStatus, IconName> = {
  prepared: 'package', claimed: 'scooter', in_transit: 'truck', delivered: 'checkCircle',
  delivery_failed: 'xCircle', return_required: 'undo', returned: 'checkCircle', sync_review: 'alert',
};

type Attempt = {
  id: string; status: DeliveryAttemptStatus; createdAt: string; deliveredAt: string | null; failedAt: string | null;
  rider: { id: string; displayName: string; avatarUpdatedAt: string | null } | null;
  deliveryRequest: { id: string; hn: string; patientName: string; telephone: string | null; deliveryAddress: string; deliveryVersion: number; deliveryZone: { displayName: string } };
};
type Dashboard = { attempts: Attempt[]; zones: Array<{ id: string; displayName: string }> };

const amendableStatuses: DeliveryAttemptStatus[] = ['claimed', 'in_transit', 'sync_review'];

export function OperationsDashboard() {
  const [filters, setFilters] = useState({ date: bangkokDateString(new Date()), status: '', zoneId: '', includeOpen: '1' });
  const [data, setData] = useState<Dashboard | null>(null);
  const [message, setMessage] = useState('กำลังโหลด');
  const [editing, setEditing] = useState<string | null>(null);
  const [detailsOf, setDetailsOf] = useState<string | null>(null);
  const closeDetails = useCallback(() => setDetailsOf(null), []);

  // Status is filtered here rather than on the server, so every status tile keeps its count while one is picked.
  const serverQuery = new URLSearchParams(Object.entries(filters).filter(([key, value]) => value && key !== 'status')).toString();
  const load = useCallback(async () => {
    const result = await callApi<Dashboard>(`/api/operations/dashboard?${serverQuery}`);
    if (!result.ok) return setMessage(result.message);
    setData(result.data);
    setMessage(result.data.attempts.length === 0 ? 'ไม่มีงานตามตัวกรองนี้' : '');
  }, [serverQuery]);

  useEffect(() => {
    void load();
  }, [load]);

  async function amend(event: FormEvent<HTMLFormElement>, attempt: Attempt) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const result = await callApi(`/api/operations/requests/${attempt.deliveryRequest.id}/amend`, {
      json: {
        deliveryAddress: form.get('deliveryAddress'), telephone: form.get('telephone'), reason: form.get('reason'),
        expectedVersion: attempt.deliveryRequest.deliveryVersion,
      },
    });
    if (!result.ok) return setMessage(result.message);
    setEditing(null);
    await load();
    setMessage('แก้ไขข้อมูลจัดส่งแล้ว ไรเดอร์จะเห็นข้อมูลใหม่เมื่อเปิดงานขณะออนไลน์');
  }

  const counts = data?.attempts.reduce<Record<string, number>>((total, attempt) => ({ ...total, [attempt.status]: (total[attempt.status] ?? 0) + 1 }), {}) ?? {};
  // The download follows every filter on screen, status included.
  const csvQuery = new URLSearchParams({ ...Object.fromEntries(Object.entries(filters).filter(([, value]) => value)), format: 'csv' }).toString();
  const shown = (data?.attempts ?? []).filter((attempt) => !filters.status || attempt.status === filters.status);

  return (
    <div>
      <form aria-label="ตัวกรอง" className="filter-bar ops-filters" onSubmit={(event) => event.preventDefault()}>
        <ThaiDatePicker label="วันที่" value={filters.date} onChange={(date) => setFilters({ ...filters, date })} />
        <label>
          สถานะ
          <select value={filters.status} onChange={(event) => setFilters({ ...filters, status: event.target.value })}>
            <option value="">ทั้งหมด</option>
            {deliveryAttemptStatuses.map((status) => <option key={status} value={status}>{statusLabels[status]}</option>)}
          </select>
        </label>
        <label>
          โซน
          <select value={filters.zoneId} onChange={(event) => setFilters({ ...filters, zoneId: event.target.value })}>
            <option value="">ทั้งหมด</option>
            {data?.zones.map((zone) => <option key={zone.id} value={zone.id}>{zone.displayName}</option>)}
          </select>
        </label>
        <label className="check-label">
          <input type="checkbox" checked={filters.includeOpen === '1'} onChange={(event) => setFilters({ ...filters, includeOpen: event.target.checked ? '1' : '' })} />
          รวมงานที่ยังไม่ปิดจากวันอื่น
        </label>
        <a className="btn btn-secondary btn-small" href={withBasePath(`/api/operations/dashboard?${csvQuery}`)} download><Icon name="download" size={18} /> ส่งออก CSV</a>
      </form>
      <p aria-live="polite">{message}</p>
      {data && data.attempts.length > 0 && (
        <>
          <div className="stat-row stat-strip" role="group" aria-label="กรองตามสถานะ">
            {Object.entries(counts).map(([status, count]) => (
              <button
                key={status}
                type="button"
                className={`stat stat-button ${statusTone(status as DeliveryAttemptStatus)}`}
                aria-pressed={filters.status === status}
                onClick={() => setFilters({ ...filters, status: filters.status === status ? '' : status })}
              >
                <span className="stat-icon"><Icon name={statusIcons[status as DeliveryAttemptStatus]} size={22} /></span>
                <span className="stat-body"><strong>{count}</strong>{statusLabels[status as DeliveryAttemptStatus]}</span>
              </button>
            ))}
          </div>
          {filters.status && (
            <p className="filter-note">
              แสดงเฉพาะ “{statusLabels[filters.status as DeliveryAttemptStatus]}” {shown.length} งาน{' '}
              <button type="button" className="link-button" onClick={() => setFilters({ ...filters, status: '' })}>แสดงทุกสถานะ</button>
            </p>
          )}
          <table className="ops-table">
            <thead><tr><th className="ops-code">พัสดุ</th><th className="ops-patient">ผู้ป่วย</th><th>โซน</th><th className="ops-rider">ไรเดอร์</th><th className="ops-status">สถานะ</th><th className="ops-time">เวลาล่าสุด</th><th className="ops-actions" /></tr></thead>
            <tbody>
              {shown.map((attempt) => (
                <tr key={attempt.id}>
                  <td className="ops-code"><code>{shortCode(attempt.id)}</code></td>
                  <td className="ops-patient">{attempt.deliveryRequest.patientName}<br /><code>{attempt.deliveryRequest.hn}</code></td>
                  <td className="ops-zone">{attempt.deliveryRequest.deliveryZone.displayName}</td>
                  <td className="ops-rider" data-label="ไรเดอร์">{attempt.rider ? <PersonName person={attempt.rider} /> : '-'}</td>
                  <td className="ops-status">
                    <span className={`chip ${statusTone(attempt.status)}`}>{statusLabels[attempt.status]}</span>
                    {amendableStatuses.includes(attempt.status) && (editing === attempt.id ? (
                      <form className="ops-amend" onSubmit={(event) => void amend(event, attempt)} aria-label="แก้ไขข้อมูลระหว่างส่ง">
                        <label>ที่อยู่ <textarea name="deliveryAddress" defaultValue={attempt.deliveryRequest.deliveryAddress} /></label>
                        <label>โทรศัพท์ <input name="telephone" defaultValue={attempt.deliveryRequest.telephone ?? ''} /></label>
                        <label>เหตุผล <input name="reason" required /></label>
                        <button type="submit">บันทึกการแก้ไข</button>
                        <button type="button" onClick={() => setEditing(null)}>ยกเลิก</button>
                      </form>
                    ) : <button type="button" className="link-button ops-amend" onClick={() => setEditing(attempt.id)}>แก้ที่อยู่/โทรศัพท์</button>)}
                  </td>
                  <td className="ops-time">{formatThaiDateTime(attempt.deliveredAt ?? attempt.failedAt ?? attempt.createdAt)}</td>
                  <td className="row-actions ops-actions">
                    <button type="button" className="icon-button info-button" aria-label={`ดูรายละเอียดการส่ง ${attempt.deliveryRequest.patientName}`} title="ดูรายละเอียด" onClick={() => setDetailsOf(attempt.id)}>
                      <Icon name="info" size={20} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
      {detailsOf && <DeliveryDetails attemptId={detailsOf} onClose={closeDetails} />}
    </div>
  );
}
