'use client';

import Link from 'next/link';
import { Icon } from '@/brand/icons';
import { baht, NoActivity, ReportFilters, useReport } from '@/reports/report-kit';
import type { InsuranceGroup } from '@/domain/delivery/insurance-right';
import { useBrand } from '@/brand/brand-context';

type Line = {
  patientName: string; orderedDate: string; orderedTime: string; deliveredAt: string; deliveryCode: string; visitNumber: string | null; hn: string;
  rider: string | null; rateSatang: number | null; insurance: string; insuranceGroup: InsuranceGroup;
};
type Centre = { name: string; hospcode: string | null; deliveries: number; totalSatang: number; unpriced: number; byGroup: Partial<Record<InsuranceGroup, number>>; lines: Line[] };
type DistrictReportData = {
  from: string; to: string; period: string;
  totals: { deliveries: number; totalSatang: number; unpriced: number; byGroup: Partial<Record<InsuranceGroup, number>> };
  groups: Array<{ group: InsuranceGroup; label: string }>;
  byHealthCenter: Centre[];
};

const title = 'รายงานการจัดส่งภาพรวมอำเภอ';

function price(satang: number | null): string {
  return satang === null ? 'ยังไม่มีราคา' : baht(satang);
}

// Prints the sheet only; the browser's print dialog saves it as a PDF, and the file name follows the page title.
function printSheet(data: DistrictReportData) {
  const before = document.title;
  document.title = `${title}-${data.from}-${data.to}`;
  window.addEventListener('afterprint', () => { document.title = before; }, { once: true });
  window.print();
}

export function DistrictReport() {
  const { hospitalName } = useBrand();
  const { range, setRange, data, message, csvHref } = useReport<DistrictReportData>('/api/reports/district');
  const printedAt = new Intl.DateTimeFormat('th-TH', { dateStyle: 'long', timeStyle: 'short', timeZone: 'Asia/Bangkok' }).format(new Date());

  return (
    <div className="district-report">
      <ReportFilters
        range={range}
        onChange={setRange}
        csvHref={csvHref}
        actions={<button type="button" className="btn btn-primary btn-small" disabled={!data || data.totals.deliveries === 0} onClick={() => data && printSheet(data)}><Icon name="printer" size={18} /> บันทึกเป็น PDF / พิมพ์</button>}
      />
      <p aria-live="polite">{message}</p>
      {data && data.totals.unpriced > 0 && (
        <p className="notice no-print">มีงานที่ส่งสำเร็จแต่ยังไม่มีราคา {data.totals.unpriced} งาน ยอดวางบิลยังไม่รวมงานเหล่านี้ ตั้งราคาได้ที่ <Link href="/admin/rates">ค่าบริการ</Link></p>
      )}
      {data && (data.totals.deliveries === 0 ? <NoActivity /> : (
        <article className="print-sheet" aria-label={title}>
          <header className="sheet-head">
            <h2>{title}</h2>
            <p>{hospitalName} {data.period}</p>
            <small>พิมพ์เมื่อ {printedAt}</small>
          </header>

          <section className="sheet-summary" aria-label="สรุปแยกตาม รพ.สต.">
            <h3>สรุปแยกตาม รพ.สต.</h3>
            <table>
              <thead>
                <tr>
                  <th className="num">ลำดับ</th><th>รพ.สต.</th><th>รหัสสถานบริการ</th><th className="num">งานส่งสำเร็จ</th>
                  {data.groups.map((group) => <th key={group.group} className="num">{group.label}</th>)}
                  <th className="num">ราคาวางบิลรวม (บาท)</th>
                </tr>
              </thead>
              <tbody>
                {data.byHealthCenter.map((row, index) => (
                  <tr key={row.name}>
                    <td className="num">{index + 1}</td>
                    <td>{row.name}</td>
                    <td>{row.hospcode ?? '-'}</td>
                    <td className="num">{row.deliveries}</td>
                    {data.groups.map((group) => <td key={group.group} className="num">{row.byGroup[group.group] ?? '-'}</td>)}
                    <td className="num">{baht(row.totalSatang)}{row.unpriced > 0 && <small className="muted"> (ไม่มีราคา {row.unpriced})</small>}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <th /><th>รวมทั้งอำเภอ</th><th /><th className="num">{data.totals.deliveries}</th>
                  {data.groups.map((group) => <th key={group.group} className="num">{data.totals.byGroup[group.group] ?? '-'}</th>)}
                  <th className="num">{baht(data.totals.totalSatang)}</th>
                </tr>
              </tfoot>
            </table>
            <div className="sheet-signatures">
              <span>ลงชื่อ ........................................ ผู้จัดทำ</span>
              <span>ลงชื่อ ........................................ ผู้ตรวจสอบ</span>
            </div>
          </section>

          <section className="sheet-detail" aria-label="รายละเอียดการส่งแนบท้าย">
            <h3>รายละเอียดการส่งแนบท้าย</h3>
            {data.byHealthCenter.map((row) => (
              <section key={row.name} className="sheet-centre" aria-label={row.name}>
                <h4>{row.name}{row.hospcode && <> · รหัส {row.hospcode}</>} <small>{row.deliveries} งาน · {baht(row.totalSatang)} บาท</small></h4>
                <table className="sheet-lines">
                  <thead>
                    <tr>
                      <th className="num">ลำดับ</th><th>ชื่อผู้ใช้บริการ</th><th>วันที่สร้างออเดอร์</th><th>เวลา</th><th>เลขที่การจัดส่ง</th><th>เลขออเดอร์</th>
                      <th>HN</th><th>บริการขนส่ง</th><th className="num">ราคาวางบิล</th><th>ประเภทสิทธิ</th>
                    </tr>
                  </thead>
                  <tbody>
                    {row.lines.map((line, index) => (
                      <tr key={`${line.deliveryCode}-${index}`}>
                        <td className="num">{index + 1}</td>
                        <td>{line.patientName}</td>
                        <td>{line.orderedDate}</td>
                        <td>{line.orderedTime}</td>
                        <td><code>{line.deliveryCode}</code></td>
                        <td>{line.visitNumber ?? '-'}</td>
                        <td>{line.hn}</td>
                        <td>{line.rider ?? '-'}</td>
                        <td className="num">{price(line.rateSatang)}</td>
                        <td>{line.insurance}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr><th /><th colSpan={7}>รวม {row.name}</th><th className="num">{baht(row.totalSatang)}</th><th /></tr>
                  </tfoot>
                </table>
              </section>
            ))}
          </section>
        </article>
      ))}
    </div>
  );
}
