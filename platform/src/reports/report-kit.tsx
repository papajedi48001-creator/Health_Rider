'use client';

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { callApi } from '@/lib/api-client';
import { failureReasonLabels } from '@/lib/labels';
import { bangkokDateString } from '@/lib/time';
import { Icon, type IconName } from '@/brand/icons';
import { EmptyState } from '@/brand/empty-state';
import { withBasePath } from '@/lib/base-path';
import { ThaiDatePicker } from '@/brand/thai-date-picker';

export type Range = { from: string; to: string };

const dayMs = 24 * 60 * 60 * 1000;

function presets(now = new Date()): Array<{ label: string; range: Range }> {
  const today = bangkokDateString(now);
  const monthStart = `${today.slice(0, 8)}01`;
  const lastMonthEnd = bangkokDateString(new Date(new Date(`${monthStart}T00:00:00+07:00`).getTime() - dayMs));
  return [
    { label: 'วันนี้', range: { from: today, to: today } },
    { label: '7 วันล่าสุด', range: { from: bangkokDateString(new Date(now.getTime() - 6 * dayMs)), to: today } },
    { label: 'เดือนนี้', range: { from: monthStart, to: today } },
    { label: 'เดือนก่อน', range: { from: `${lastMonthEnd.slice(0, 8)}01`, to: lastMonthEnd } },
  ];
}

// Loads one report for a date range; starts on the current month like the API's default.
// Extra filters (such as an insurance right) join the query string; an empty value is left out.
export function useReport<T>(endpoint: string, filters: Record<string, string> = {}) {
  const [range, setRange] = useState<Range>(() => presets()[2].range);
  const extra = Object.entries(filters).filter(([, value]) => value !== '');
  const filterKey = JSON.stringify(extra);
  const [data, setData] = useState<T | null>(null);
  const [message, setMessage] = useState('กำลังโหลดรายงาน');

  const latest = useRef(0);

  // Only the latest request is shown, so a slow answer for an earlier range never replaces the one picked since.
  const load = useCallback(async () => {
    const call = ++latest.current;
    setMessage('กำลังโหลดรายงาน');
    const result = await callApi<T>(`${endpoint}?${new URLSearchParams({ ...range, ...Object.fromEntries(JSON.parse(filterKey) as Array<[string, string]>) })}`);
    if (call !== latest.current) return;
    if (!result.ok) {
      setData(null);
      return setMessage(result.message);
    }
    setData(result.data);
    setMessage('');
  }, [endpoint, range, filterKey]);

  useEffect(() => { void load(); }, [load]);

  return { range, setRange, data, message, csvHref: withBasePath(`${endpoint}?${new URLSearchParams({ ...range, ...Object.fromEntries(extra), format: 'csv' })}`) };
}

export function ReportFilters({ range, onChange, csvHref, actions }: { range: Range; onChange: (range: Range) => void; csvHref: string; actions?: ReactNode }) {
  return (
    <form aria-label="ช่วงวันที่ของรายงาน" className="filter-bar report-filters" onSubmit={(event) => event.preventDefault()}>
      <ThaiDatePicker label="ตั้งแต่วันที่" value={range.from} max={range.to} onChange={(from) => onChange({ ...range, from })} />
      <ThaiDatePicker label="ถึงวันที่" value={range.to} min={range.from} onChange={(to) => onChange({ ...range, to })} />
      <div className="preset-row" role="group" aria-label="ช่วงเวลาที่ใช้บ่อย">
        {presets().map((preset) => (
          <button key={preset.label} type="button" className={`btn btn-secondary btn-small${preset.range.from === range.from && preset.range.to === range.to ? ' is-active' : ''}`} onClick={() => onChange(preset.range)}>
            {preset.label}
          </button>
        ))}
        {actions}
        <a className="btn btn-primary btn-small" href={csvHref} download><Icon name="download" size={18} /> ดาวน์โหลด CSV</a>
      </div>
    </form>
  );
}

export function StatTile({ icon, value, label, tone }: { icon: IconName; value: ReactNode; label: string; tone?: 'success' | 'danger' | 'warning' | 'info' }) {
  return (
    <span className={`stat${tone ? ` chip-${tone}` : ''}`}>
      <span className="stat-icon"><Icon name={icon} size={22} /></span>
      <span className="stat-body"><strong>{value}</strong>{label}</span>
    </span>
  );
}

export function ReportSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="report-section" aria-label={title}>
      <h2>{title}</h2>
      {children}
    </section>
  );
}

export function percent(value: number | null): string {
  return value === null ? '-' : `${value}%`;
}

export function minutes(value: number | null): string {
  return value === null ? '-' : `${value} นาที`;
}

export function baht(satang: number): string {
  return (satang / 100).toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function thaiDate(date: string): string {
  return new Intl.DateTimeFormat('th-TH', { day: 'numeric', month: 'short', year: '2-digit', timeZone: 'Asia/Bangkok' }).format(new Date(`${date}T12:00:00+07:00`));
}

export function FailureReasons({ reasons }: { reasons: Array<{ reason: string; count: number }> }) {
  if (reasons.length === 0) return <p className="muted">ไม่มีงานที่ส่งไม่สำเร็จในช่วงนี้</p>;
  const total = reasons.reduce((sum, row) => sum + row.count, 0);
  return (
    <table>
      <thead><tr><th>สาเหตุ</th><th className="num">จำนวน</th><th className="num">สัดส่วน</th></tr></thead>
      <tbody>
        {reasons.map((row) => (
          <tr key={row.reason}>
            <td>{failureReasonLabels[row.reason as keyof typeof failureReasonLabels] ?? row.reason}</td>
            <td className="num">{row.count}</td>
            <td className="num">{Math.round((row.count / total) * 100)}%</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function NoActivity() {
  return <EmptyState text="ยังไม่มีงานในช่วงวันที่นี้ ลองเลือกช่วงวันที่อื่น" />;
}
