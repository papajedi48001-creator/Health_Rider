import { readFile } from 'node:fs/promises';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Brand } from '@/brand/logo';
import { currentBrand } from '@/brand/brand-store';
import { downloadCodeHash, installGuidePath, installerFile } from '@/download/installer';
import { renderMarkdown } from '@/download/markdown';
import { withBasePath } from '@/lib/base-path';
import { isLicensedEdition } from '@/lib/edition';
import { vendor } from '@/license/vendor';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'ดาวน์โหลดตัวติดตั้ง' };

const errors: Record<string, string> = {
  code: 'รหัสดาวน์โหลดไม่ถูกต้อง',
  wait: 'ใส่รหัสผิดหลายครั้ง โปรดรอ 15 นาทีแล้วลองใหม่',
  missing: 'ยังไม่มีไฟล์ตัวติดตั้งบนเซิร์ฟเวอร์นี้ โปรดติดต่อผู้พัฒนา',
};

const megabytes = (bytes: number) => `${(bytes / 1024 / 1024).toLocaleString('th-TH', { maximumFractionDigits: 1 })} MB`;

// Public page: anyone may read the install guide; the installer itself needs the code from the vendor.
export default async function DownloadPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  if (isLicensedEdition()) notFound();
  const { error } = await searchParams;
  const [file, codeSet, guide, { appName }] = await Promise.all([
    installerFile(),
    downloadCodeHash().then(Boolean),
    readFile(installGuidePath(), 'utf8').catch(() => null),
    currentBrand(),
  ]);
  const version = file ? /v(\d+\.\d+\.\d+)/.exec(file.name)?.[1] : null;

  return (
    <main className="download-page">
      <header className="download-header">
        <Brand size={40} />
        <Link href="/login">เข้าสู่ระบบ</Link>
      </header>
      <section className="download-card" aria-labelledby="download-title">
        <h1 id="download-title">ดาวน์โหลดตัวติดตั้ง {appName}</h1>
        <p>ติดตั้งระบบครบชุดในเครื่องเดียว (ฐานข้อมูล ตัวระบบ และ HTTPS) บน Windows หรือ Linux ด้วย Docker อ่านขั้นตอนในคู่มือด้านล่างก่อนติดตั้ง</p>
        {file && version ? (
          <p className="download-file">ไฟล์: <code>{file.name}</code> · เวอร์ชัน {version} · {megabytes(file.size)}</p>
        ) : (
          <p className="notice">ยังไม่มีไฟล์ตัวติดตั้งบนเซิร์ฟเวอร์นี้</p>
        )}
        {error && errors[error] && <p className="notice notice-danger" role="alert">{errors[error]}</p>}
        {codeSet && file ? (
          <form method="post" action={withBasePath('/api/download')} className="download-form">
            <label>
              รหัสดาวน์โหลด
              <input name="code" type="password" autoComplete="off" required minLength={6} />
            </label>
            <button type="submit">ดาวน์โหลด</button>
          </form>
        ) : (
          <p className="notice">ยังไม่เปิดให้ดาวน์โหลด</p>
        )}
        <p className="muted">
          ขอรหัสดาวน์โหลดและ license ได้จากผู้พัฒนา {vendor.name} · โทร <a href={`tel:${vendor.phone.replaceAll('-', '')}`}>{vendor.phone}</a>
          {' · '}Facebook <a href={`https://www.facebook.com/${vendor.facebook}`} target="_blank" rel="noreferrer">{vendor.facebook}</a>
          {' · '}อีเมล <a href={`mailto:${vendor.email}`}>{vendor.email}</a>
        </p>
      </section>
      <section className="download-card" aria-labelledby="manuals-title">
        <h2 id="manuals-title">คู่มือ PDF</h2>
        <p>คู่มือพร้อมภาพหน้าจอ ดาวน์โหลดได้โดยไม่ต้องใช้รหัส</p>
        <div className="download-manuals">
          <a className="btn" href={withBasePath('/manual/health-rider-user-manual.pdf')} download>คู่มือการใช้งาน (เภสัชกรรม ไรเดอร์ ผู้ประสานงาน)</a>
          <a className="btn btn-secondary" href={withBasePath('/manual/health-rider-admin-manual.pdf')} download>คู่มือผู้ดูแลระบบ</a>
        </div>
      </section>
      {guide && (
        // The guide is this repository's own file, rendered with everything escaped (src/download/markdown.ts).
        <article className="download-guide" dangerouslySetInnerHTML={{ __html: renderMarkdown(guide) }} />
      )}
    </main>
  );
}
