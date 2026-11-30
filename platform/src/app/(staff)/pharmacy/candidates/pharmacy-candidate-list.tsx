'use client';

import { useCallback, useEffect, useState } from 'react';
import { InsuranceChip } from '@/brand/insurance-chip';
import { insuranceGroupLabels, insuranceGroups } from '@/domain/delivery/insurance-right';
import type { ZonedCandidate } from '@/hos/types';
import { callApi } from '@/lib/api-client';
import { bangkokDateString } from '@/lib/time';
import { ServiceDatePicker } from './service-date-picker';

const ALL_SUBDISTRICTS = '';
const ALL_ZONES = '';
const NO_ZONE = 'none';
const ALL_RIGHTS = '';

export function PharmacyCandidateList() {
  const [date, setDate] = useState(() => bangkokDateString(new Date()));
  const [candidates, setCandidates] = useState<ZonedCandidate[]>([]);
  const [message, setMessage] = useState('กำลังโหลดรายการจาก HOSxP');
  const [confirming, setConfirming] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [subdistrictFilter, setSubdistrictFilter] = useState(ALL_SUBDISTRICTS);
  const [zoneFilter, setZoneFilter] = useState(ALL_ZONES);
  const [rightFilter, setRightFilter] = useState(ALL_RIGHTS);

  const loadCandidates = useCallback(async (on: string) => {
    setMessage('กำลังโหลดรายการจาก HOSxP');
    const result = await callApi<ZonedCandidate[]>(`/api/pharmacy/candidates?date=${on}`);
    if (!result.ok) {
      setCandidates([]);
      setMessage('ไม่สามารถโหลดรายการจาก HOSxP ได้');
      return;
    }
    setCandidates(result.data);
    setMessage(result.data.length === 0 ? 'ไม่พบผู้ป่วยที่รอยืนยัน' : '');
  }, []);

  useEffect(() => {
    void loadCandidates(date);
  }, [date, loadCandidates]);

  async function confirm(candidate: ZonedCandidate) {
    setConfirming(candidate.visitNumber);
    setMessage('');
    const result = await callApi('/api/pharmacy/candidates/confirm', { json: { visitNumber: candidate.visitNumber, date } });
    setConfirming(null);
    if (!result.ok) {
      setMessage(`ไม่สามารถสร้างงานส่งยาได้: ${result.message}`);
      return;
    }
    setCandidates((current) => current.filter((item) => item.visitNumber !== candidate.visitNumber));
    window.dispatchEvent(new Event('health-rider:counts'));
    setMessage('สร้างงานส่งยาแล้ว');
  }

  async function confirmZone(zone: { id: string; displayName: string }, count: number) {
    if (!window.confirm(`ยืนยันสร้างงานส่งยาทั้ง ${count} รายในโซน ${zone.displayName}?`)) return;
    setConfirming(zone.id);
    setMessage('');
    const result = await callApi<{ confirmed: number; visitNumbers: string[] }>('/api/pharmacy/candidates/confirm-zone', { json: { zoneId: zone.id, date } });
    setConfirming(null);
    if (!result.ok) {
      setMessage(`ไม่สามารถสร้างงานส่งยาทั้งโซนได้: ${result.message}`);
      return;
    }
    const done = new Set(result.data.visitNumbers);
    setCandidates((current) => current.filter((item) => !done.has(item.visitNumber)));
    setZoneFilter(ALL_ZONES);
    window.dispatchEvent(new Event('health-rider:counts'));
    setMessage(`สร้างงานส่งยาแล้ว ${result.data.confirmed} รายในโซน ${zone.displayName}`);
  }

  type ConfirmMany = { confirmed: number; visitNumbers: string[]; failed: Array<{ visitNumber: string; patientName: string | null; reason: string }> };

  // Creates jobs for every patient in the list as it is filtered now; patients without a zone cannot be confirmed yet.
  async function confirmAll(ready: ZonedCandidate[], withoutZone: number) {
    const skipped = withoutZone > 0 ? `\n(ข้าม ${withoutZone} รายที่ยังไม่มีโซน)` : '';
    if (!window.confirm(`ยืนยันสร้างงานส่งยาทั้งหมด ${ready.length} ราย?${skipped}`)) return;
    setConfirming('all');
    setMessage(`กำลังสร้างงานส่งยา ${ready.length} ราย`);
    const result = await callApi<ConfirmMany>('/api/pharmacy/candidates/confirm-many', { json: { visitNumbers: ready.map((item) => item.visitNumber), date } });
    setConfirming(null);
    if (!result.ok) {
      setMessage(`ไม่สามารถสร้างงานส่งยาได้: ${result.message}`);
      return;
    }
    // Ones confirmed elsewhere meanwhile no longer wait either, so they leave the list too.
    const done = new Set([...result.data.visitNumbers, ...result.data.failed.filter((item) => item.reason === 'ยืนยันไปแล้ว').map((item) => item.visitNumber)]);
    setCandidates((current) => current.filter((item) => !done.has(item.visitNumber)));
    window.dispatchEvent(new Event('health-rider:counts'));
    const failed = result.data.failed;
    setMessage(failed.length === 0
      ? `สร้างงานส่งยาแล้ว ${result.data.confirmed} ราย`
      : `สร้างงานส่งยาแล้ว ${result.data.confirmed} ราย ไม่สำเร็จ ${failed.length} ราย: ${failed.map((item) => `${item.patientName ?? item.visitNumber} (${item.reason})`).join(', ')}`);
  }

  const subdistricts = new Map<string, { name: string; count: number }>();
  for (const candidate of candidates) {
    const entry = subdistricts.get(candidate.subdistrictCode) ?? { name: candidate.subdistrictName ?? `ตำบล ${candidate.subdistrictCode}`, count: 0 };
    entry.count += 1;
    subdistricts.set(candidate.subdistrictCode, entry);
  }
  const inSubdistrict = subdistrictFilter === ALL_SUBDISTRICTS
    ? candidates
    : candidates.filter((candidate) => candidate.subdistrictCode === subdistrictFilter);

  const zones = new Map<string, { zone: { id: string; displayName: string }; count: number }>();
  for (const candidate of inSubdistrict) {
    if (!candidate.zone) continue;
    const entry = zones.get(candidate.zone.id) ?? { zone: candidate.zone, count: 0 };
    entry.count += 1;
    zones.set(candidate.zone.id, entry);
  }
  const zoneless = inSubdistrict.filter((candidate) => !candidate.zone).length;
  const selectedZone = zones.get(zoneFilter);

  // A day can hold 100–200 visits, so pharmacy narrows the list by zone and by HN, name or address words.
  const terms = query.trim().split(/\s+/).filter(Boolean);
  const rights = new Map<string, number>();
  for (const candidate of inSubdistrict) rights.set(candidate.insuranceGroup, (rights.get(candidate.insuranceGroup) ?? 0) + 1);
  const shown = inSubdistrict.filter((candidate) => {
    if (rightFilter !== ALL_RIGHTS && candidate.insuranceGroup !== rightFilter) return false;
    if (zoneFilter === NO_ZONE ? candidate.zone !== null : zoneFilter !== ALL_ZONES && candidate.zone?.id !== zoneFilter) return false;
    const haystack = `${candidate.hn} ${candidate.patientName} ${candidate.deliveryAddress} ${candidate.pttypeName ?? ''}`;
    return terms.every((term) => haystack.includes(term));
  });

  const ready = shown.filter((candidate) => candidate.zone);

  return (
    <section aria-live="polite">
      <div className="filter-bar">
        <ServiceDatePicker value={date} onChange={setDate} />
        <label>
          ตำบล
          <select value={subdistrictFilter} onChange={(event) => { setSubdistrictFilter(event.target.value); setZoneFilter(ALL_ZONES); }}>
            <option value={ALL_SUBDISTRICTS}>ทุกตำบล ({candidates.length} ราย)</option>
            {[...subdistricts.entries()].sort(([left], [right]) => left.localeCompare(right)).map(([code, { name, count }]) => (
              <option key={code} value={code}>{name} ({count} ราย)</option>
            ))}
          </select>
        </label>
        <label>
          โซนจัดส่ง
          <select value={zoneFilter} onChange={(event) => setZoneFilter(event.target.value)}>
            <option value={ALL_ZONES}>ทุกโซน ({inSubdistrict.length} ราย)</option>
            {[...zones.values()].sort((left, right) => left.zone.displayName.localeCompare(right.zone.displayName, 'th', { numeric: true })).map(({ zone, count }) => (
              <option key={zone.id} value={zone.id}>{zone.displayName} ({count} ราย)</option>
            ))}
            {zoneless > 0 && <option value={NO_ZONE}>ยังไม่มีโซน ({zoneless} ราย)</option>}
          </select>
        </label>
        <label>
          สิทธิการรักษา
          <select value={rightFilter} onChange={(event) => setRightFilter(event.target.value)}>
            <option value={ALL_RIGHTS}>ทุกสิทธิ ({inSubdistrict.length} ราย)</option>
            {insuranceGroups.filter((group) => rights.has(group)).map((group) => (
              <option key={group} value={group}>{insuranceGroupLabels[group]} ({rights.get(group)} ราย)</option>
            ))}
          </select>
        </label>
        <label>
          ค้นหา HN / ชื่อ / ที่อยู่
          <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} />
        </label>
      </div>
      {candidates.some((candidate) => !candidate.zone) && (
        <div className="zone-alert" role="alert">
          <p>
            มี {candidates.filter((candidate) => !candidate.zone).length} รายที่ยังไม่มีโซนจัดส่ง จึงยืนยันส่งยาและออก QR ไม่ได้
            <small>ที่อยู่ไม่ตรงกับโซนใด ให้ผู้ดูแลระบบเพิ่มโซนของหมู่บ้านนั้นที่เมนูโซนจัดส่ง แล้วตั้ง รพ.สต. รับผิดชอบ</small>
          </p>
          {zoneFilter !== NO_ZONE && (
            <button type="button" className="btn btn-warning btn-small" onClick={() => { setSubdistrictFilter(ALL_SUBDISTRICTS); setZoneFilter(NO_ZONE); }}>
              ดูรายการที่ยังไม่มีโซน
            </button>
          )}
        </div>
      )}
      {selectedZone && (
        <button type="button" disabled={confirming !== null} onClick={() => void confirmZone(selectedZone.zone, selectedZone.count)}>
          {confirming === selectedZone.zone.id ? 'กำลังยืนยันทั้งโซน' : `ยืนยันทั้งโซน ${selectedZone.zone.displayName} (${selectedZone.count} ราย)`}
        </button>
      )}
      {ready.length > 0 && (
        <button type="button" className="btn btn-primary" disabled={confirming !== null} onClick={() => void confirmAll(ready, shown.length - ready.length)}>
          {confirming === 'all' ? 'กำลังสร้างงานทั้งหมด' : `สร้างงานทั้งหมด (${ready.length} ราย)`}
        </button>
      )}
      {candidates.length > 0 && (
        <p>{shown.length === candidates.length ? `ทั้งหมด ${candidates.length} ราย` : `พบ ${shown.length} จาก ${candidates.length} ราย`}</p>
      )}
      {message && <p>{message}</p>}
      <ul>
        {shown.map((candidate) => (
          <li key={candidate.visitNumber} className={candidate.zone ? undefined : 'candidate-zoneless'}>
            <h2>{candidate.patientName} <InsuranceChip group={candidate.insuranceGroup} code={candidate.pttype} name={candidate.pttypeName} /></h2>
            <p>HN: {candidate.hn} · อายุ {candidate.patientAge ?? '-'} ปี</p>
            <p>{candidate.deliveryAddress}</p>
            <p>{candidate.zone ? `โซน: ${candidate.zone.displayName}` : `ยังไม่มีโซนสำหรับตำบล ${candidate.subdistrictCode} หมู่ ${candidate.villageCode}`}</p>
            <button
              type="button"
              disabled={confirming !== null || !candidate.zone}
              onClick={() => void confirm(candidate)}
            >
              {confirming === candidate.visitNumber ? 'กำลังยืนยัน' : 'ยืนยันสร้างงานส่งยา'}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
