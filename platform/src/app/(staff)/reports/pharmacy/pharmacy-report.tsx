'use client';

import { useState } from 'react';
import { InsuranceChip } from '@/brand/insurance-chip';
import type { InsuranceGroup } from '@/domain/delivery/insurance-right';
import { FailureReasons, NoActivity, percent, ReportFilters, ReportSection, StatTile, thaiDate, useReport } from '@/reports/report-kit';

type Counts = { confirmed: number; delivered: number; failed: number; returned: number };
type PharmacyReportData = {
  totals: Counts & { successRate: number | null };
  byDay: Array<Counts & { date: string }>;
  bySubdistrict: Array<Counts & { subdistrictCode: string; subdistrictName: string | null }>;
  failureReasons: Array<{ reason: string; count: number }>;
  backlog: { prepared: number; claimed: number; in_transit: number; return_required: number; sync_review: number };
  right: InsuranceGroup | null;
  byInsuranceGroup: Array<Counts & { group: InsuranceGroup; label: string; share: number | null; successRate: number | null }>;
  byInsuranceRight: Array<Counts & { pttype: string | null; name: string; group: InsuranceGroup; share: number | null }>;
};

// One card per insurance scheme over every right; pressing a card (or a button below) narrows the whole report to it.
function InsuranceSummary({ data, right, onChange }: { data: PharmacyReportData; right: InsuranceGroup | null; onChange: (right: InsuranceGroup | null) => void }) {
  const total = data.byInsuranceGroup.reduce((sum, row) => sum + row.confirmed, 0);
  if (data.byInsuranceGroup.length === 0) return <p className="muted">ยังไม่มีผู้ป่วยในช่วงวันที่นี้</p>;
  return (
    <>
      <div className="ins-cards">
        {data.byInsuranceGroup.map((row) => (
          <button key={row.group} type="button" className={`ins-card ins-${row.group}`} aria-pressed={right === row.group}
            onClick={() => onChange(right === row.group ? null : row.group)}>
            <InsuranceChip group={row.group} short />
            <strong>{row.confirmed}</strong>
            <span className="muted">{percent(row.share)} ของทั้งหมด · ส่งสำเร็จ {percent(row.successRate)}</span>
            <span className="ins-bar" aria-hidden="true"><i style={{ width: `${row.share ?? 0}%` }} /></span>
          </button>
        ))}
      </div>
      <div className="ins-filter" role="group" aria-label="กรองรายงานตามสิทธิ">
        <span className="ins-filter-label">กรองทั้งรายงานตามสิทธิ</span>
        <button type="button" className={`btn btn-secondary btn-small${right === null ? ' is-active' : ''}`} onClick={() => onChange(null)}>ทุกสิทธิ ({total})</button>
        {data.byInsuranceGroup.map((row) => (
          <button key={row.group} type="button" className={`btn btn-secondary btn-small${right === row.group ? ' is-active' : ''}`} onClick={() => onChange(row.group)}>
            {row.label} ({row.confirmed})
          </button>
        ))}
      </div>
    </>
  );
}

export function PharmacyReport() {
  const [right, setRight] = useState<InsuranceGroup | null>(null);
  const { range, setRange, data, message, csvHref } = useReport<PharmacyReportData>('/api/reports/pharmacy', { right: right ?? '' });
  const rightLabel = right && data?.byInsuranceGroup.find((row) => row.group === right)?.label;
  const active = data && data.totals.confirmed + data.totals.delivered + data.totals.failed + data.totals.returned > 0;

  return (
    <div>
      <ReportFilters range={range} onChange={setRange} csvHref={csvHref} />
      <p aria-live="polite">{message}</p>
      {data && (
        <>
          <ReportSection title="สรุปตามสิทธิการรักษา">
            <InsuranceSummary data={data} right={right} onChange={setRight} />
          </ReportSection>
          {rightLabel && <p className="report-right-note" aria-live="polite">ตัวเลขด้านล่างนับเฉพาะสิทธิ {rightLabel}</p>}
          <ReportSection title="งานค้างตอนนี้">
            <div className="stat-row">
              <StatTile icon="package" value={data.backlog.prepared} label="เตรียมพัสดุแล้ว รอไรเดอร์" tone="info" />
              <StatTile icon="truck" value={data.backlog.claimed + data.backlog.in_transit} label="อยู่ระหว่างนำส่ง" tone="info" />
              <StatTile icon="undo" value={data.backlog.return_required} label="รอรับยาคืน" tone="warning" />
              <StatTile icon="alert" value={data.backlog.sync_review} label="รอผู้ประสานงานตรวจสอบ" tone="warning" />
            </div>
          </ReportSection>
          <ReportSection title="สรุปช่วงวันที่ที่เลือก">
            <div className="stat-row">
              <StatTile icon="clipboard" value={data.totals.confirmed} label="ยืนยันจาก HOSxP" />
              <StatTile icon="checkCircle" value={data.totals.delivered} label="ส่งสำเร็จ" tone="success" />
              <StatTile icon="xCircle" value={data.totals.failed} label="ส่งไม่สำเร็จ" tone="danger" />
              <StatTile icon="undo" value={data.totals.returned} label="รับยาคืนแล้ว" />
              <StatTile icon="chart" value={percent(data.totals.successRate)} label="อัตราส่งสำเร็จ" tone="success" />
            </div>
          </ReportSection>
          {!active ? <NoActivity /> : (
            <>
              <ReportSection title="รายวัน">
                <table>
                  <thead><tr><th>วันที่</th><th className="num">ยืนยันจาก HOSxP</th><th className="num">ส่งสำเร็จ</th><th className="num">ส่งไม่สำเร็จ</th><th className="num">รับยาคืน</th></tr></thead>
                  <tbody>
                    {data.byDay.map((day) => (
                      <tr key={day.date} className={day.confirmed + day.delivered + day.failed + day.returned === 0 ? 'row-quiet' : undefined}>
                        <td>{thaiDate(day.date)}</td>
                        <td className="num">{day.confirmed}</td>
                        <td className={`num${day.delivered ? " outcome-delivered" : ""}`}>{day.delivered}</td>
                        <td className={`num${day.failed ? " outcome-failed" : ""}`}>{day.failed}</td>
                        <td className="num">{day.returned}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot><tr><th>รวม</th><th className="num">{data.totals.confirmed}</th><th className="num">{data.totals.delivered}</th><th className="num">{data.totals.failed}</th><th className="num">{data.totals.returned}</th></tr></tfoot>
                </table>
              </ReportSection>
              <ReportSection title="แยกตามตำบล">
                <table>
                  <thead><tr><th>ตำบล</th><th className="num">ยืนยันจาก HOSxP</th><th className="num">ส่งสำเร็จ</th><th className="num">ส่งไม่สำเร็จ</th><th className="num">รับยาคืน</th></tr></thead>
                  <tbody>
                    {data.bySubdistrict.map((row) => (
                      <tr key={row.subdistrictCode}>
                        <td>{row.subdistrictName ?? row.subdistrictCode}</td>
                        <td className="num">{row.confirmed}</td>
                        <td className="num">{row.delivered}</td>
                        <td className="num">{row.failed}</td>
                        <td className="num">{row.returned}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </ReportSection>
              <ReportSection title="แยกตามสิทธิการรักษา">
                <table>
                  <thead><tr><th>สิทธิ</th><th className="num">ยืนยันจาก HOSxP</th><th className="num">ส่งสำเร็จ</th><th className="num">ส่งไม่สำเร็จ</th><th className="num">รับยาคืน</th><th className="num">สัดส่วน</th></tr></thead>
                  <tbody>
                    {data.byInsuranceRight.filter((row) => !right || row.group === right).map((row) => (
                      <tr key={row.pttype ?? `group-${row.group}`}>
                        <td><InsuranceChip group={row.group} code={row.pttype} name={row.name} />{row.pttype && <span className="muted"> รหัส {row.pttype}</span>}</td>
                        <td className="num">{row.confirmed}</td>
                        <td className={`num${row.delivered ? ' outcome-delivered' : ''}`}>{row.delivered}</td>
                        <td className={`num${row.failed ? ' outcome-failed' : ''}`}>{row.failed}</td>
                        <td className="num">{row.returned}</td>
                        <td className="num">{percent(row.share)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </ReportSection>
              <ReportSection title="สาเหตุที่ส่งไม่สำเร็จ">
                <FailureReasons reasons={data.failureReasons} />
              </ReportSection>
            </>
          )}
        </>
      )}
    </div>
  );
}
