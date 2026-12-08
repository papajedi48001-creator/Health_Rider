'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { callApi } from '@/lib/api-client';
import { withBasePath } from '@/lib/base-path';

type DownloadInfo = { codeSet: boolean; file: { name: string; size: number } | null };

// Settings > Download: the code hospitals type on the public /download page to get the installer.
export function AdminDownload() {
  const [info, setInfo] = useState<DownloadInfo | null>(null);
  const [code, setCode] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const result = await callApi<DownloadInfo>('/api/admin/download');
    if (!result.ok) return setMessage(result.message);
    setInfo(result.data);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    const result = await callApi<DownloadInfo>('/api/admin/download', { method: 'PUT', json: { code } });
    setBusy(false);
    if (!result.ok) return setMessage(`บันทึกไม่สำเร็จ: ${result.message}`);
    setInfo(result.data);
    setCode('');
    setMessage('บันทึกรหัสดาวน์โหลดแล้ว รหัสเดิมใช้ไม่ได้อีก');
  }

  async function turnOff() {
    setBusy(true);
    const result = await callApi<DownloadInfo>('/api/admin/download', { method: 'DELETE' });
    setBusy(false);
    if (!result.ok) return setMessage(result.message);
    setInfo(result.data);
    setMessage('ปิดการดาวน์โหลดแล้ว');
  }

  const page = withBasePath('/download');
  return (
    <section aria-labelledby="settings-download">
      <h2 id="settings-download">ดาวน์โหลดตัวติดตั้ง</h2>
      <p>
        หน้า <a href={page} target="_blank" rel="noreferrer">{page}</a> เปิดให้ทุกคนอ่านคู่มือติดตั้งได้ ส่วนไฟล์ตัวติดตั้งต้องใส่รหัสดาวน์โหลดที่ตั้งไว้ที่นี่
        แจ้งรหัสให้หน่วยงานที่ซื้อ license แล้วเท่านั้น
      </p>
      {message && <p aria-live="polite" className={message.startsWith('บันทึกไม่สำเร็จ') ? 'notice notice-danger' : 'notice'}>{message}</p>}
      {info && (
        <>
          <p>
            สถานะ: <strong>{info.codeSet ? 'เปิดให้ดาวน์โหลดด้วยรหัส' : 'ปิดอยู่ (ยังไม่ได้ตั้งรหัส)'}</strong>
            <br />
            ไฟล์: {info.file ? <code>{info.file.name}</code> : 'ยังไม่มีไฟล์บนเซิร์ฟเวอร์นี้ (สร้างตอน build image)'}
          </p>
          <form onSubmit={save}>
            <label>
              {info.codeSet ? 'เปลี่ยนรหัสดาวน์โหลด' : 'ตั้งรหัสดาวน์โหลด'}
              <input value={code} onChange={(event) => setCode(event.target.value)} minLength={6} maxLength={100} required autoComplete="off" />
            </label>
            <button type="submit" disabled={busy}>บันทึกรหัส</button>
          </form>
          {info.codeSet && <button type="button" className="btn btn-secondary" onClick={turnOff} disabled={busy}>ปิดการดาวน์โหลด</button>}
        </>
      )}
    </section>
  );
}
