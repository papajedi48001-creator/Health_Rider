import { HeroBanner } from '@/brand/hero-banner';
import { DistrictReport } from '@/app/(staff)/reports/district/district-report';

export default function DistrictReportPage() {
  return (
    <main>
      <HeroBanner title="รายงานการจัดส่งภาพรวมอำเภอ" text="สรุปงานส่งสำเร็จแยกตาม รพ.สต. พร้อมรายละเอียดทุกรายการสำหรับวางบิล" />
      <h1>รายงานการจัดส่งภาพรวมอำเภอ</h1>
      <p>หน้าแรกสรุปจำนวนงานส่งสำเร็จและราคาวางบิลของแต่ละ รพ.สต. ตามด้วยรายละเอียดการส่งทุกรายการแนบท้าย นับงานตามวันที่ส่งสำเร็จ กด &quot;บันทึกเป็น PDF&quot; แล้วเลือกปลายทางเป็น &quot;บันทึกเป็น PDF&quot; เพื่อเก็บไฟล์หรือพิมพ์</p>
      <DistrictReport />
    </main>
  );
}
