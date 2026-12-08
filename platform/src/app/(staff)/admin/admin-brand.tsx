'use client';

import { useEffect, useState, type CSSProperties, type FormEvent } from 'react';
import { contrast, themeTokens, type BrandInput, type BrandSettings, type ThemeColors, type ThemePreset } from '@/brand/brand';
import { useBrand } from '@/brand/brand-context';
import { Mascot } from '@/brand/mascot';
import { callApi } from '@/lib/api-client';

type BrandResponse = { brand: BrandSettings; presets?: ThemePreset[] };

const nameFields: { key: Exclude<keyof BrandInput, 'theme'>; label: string; hint: string; max: number }[] = [
  { key: 'appName', label: 'ชื่อโปรแกรม', hint: 'แสดงที่เมนู หน้าเข้าสู่ระบบ และชื่อแอปบนมือถือ', max: 40 },
  { key: 'hospitalName', label: 'ชื่อหน่วยงาน', hint: 'เช่น โรงพยาบาลตัวอย่าง', max: 80 },
  { key: 'hospitalShortName', label: 'ชื่อย่อหน่วยงาน', hint: 'พิมพ์บนสติ๊กเกอร์พัสดุ เช่น รพ.ตัวอย่าง', max: 40 },
  { key: 'mascotName', label: 'ชื่อมาสคอต', hint: 'เช่น น้องส่งยา', max: 40 },
];

const colorFields: { key: keyof ThemeColors; label: string }[] = [
  { key: 'primary', label: 'สีหลัก (ปุ่ม ลิงก์)' },
  { key: 'navy', label: 'สีเมนูด้านข้าง' },
  { key: 'accent', label: 'สีเน้น (ตัวเลขแจ้งเตือน)' },
];

function sameColors(a: ThemeColors, b: ThemeColors) {
  return a.primary === b.primary && a.navy === b.navy && a.accent === b.accent;
}

// Reads a picture the admin chose and shrinks it in the browser to a PNG no wider or taller than `maxSide`.
async function shrinkToPng(file: File, maxSide: number): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const scale = Math.min(1, maxSide / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    canvas.getContext('2d')?.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/png');
  } finally {
    URL.revokeObjectURL(url);
  }
}

// Settings > Brand: rename the program, hospital and mascot, upload another mascot and pick the colour theme.
// A saved change reloads the page so every screen picks it up.
export function AdminBrand() {
  const current = useBrand();
  const [presets, setPresets] = useState<ThemePreset[]>([]);
  const [draft, setDraft] = useState<BrandInput>(current);
  const [full, setFull] = useState<File | null>(null);
  const [face, setFace] = useState<File | null>(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void callApi<BrandResponse>('/api/admin/brand').then((result) => {
      if (!result.ok) return setMessage(result.message);
      setPresets(result.data.presets ?? []);
      setDraft(result.data.brand);
    });
  }, []);

  const tokens = themeTokens(draft.theme);
  const preview = Object.fromEntries(Object.entries(tokens).map(([name, value]) => [`--${name}`, value])) as CSSProperties;
  const activePreset = presets.find((preset) => sameColors(preset.colors, draft.theme));
  const adjusted = draft.theme.primary !== tokens.primary || draft.theme.accent !== tokens.accent;
  const lowContrast = contrast(draft.theme.primary, '#ffffff') < 4.5 || contrast(draft.theme.accent, '#ffffff') < 4.5;

  async function done(result: Awaited<ReturnType<typeof callApi<BrandResponse>>>, success: string) {
    setBusy(false);
    if (!result.ok) return setMessage(`บันทึกไม่สำเร็จ: ${result.message}`);
    setMessage(`${success} กำลังโหลดหน้าใหม่`);
    window.location.reload();
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    const { appName, hospitalName, hospitalShortName, mascotName, theme } = draft;
    await done(await callApi<BrandResponse>('/api/admin/brand', { method: 'PUT', json: { appName, hospitalName, hospitalShortName, mascotName, theme } }), 'บันทึกชื่อและสีแล้ว');
  }

  async function reset() {
    setBusy(true);
    await done(await callApi<BrandResponse>('/api/admin/brand', { method: 'DELETE' }), 'กลับไปใช้ชื่อและสีเดิมแล้ว');
  }

  async function uploadMascot(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!full) return;
    setBusy(true);
    try {
      const json = { full: await shrinkToPng(full, 900), face: face ? await shrinkToPng(face, 256) : null };
      await done(await callApi<BrandResponse>('/api/admin/brand/mascot', { method: 'PUT', json }), 'บันทึกรูปมาสคอตแล้ว');
    } catch {
      setBusy(false);
      setMessage('บันทึกไม่สำเร็จ: เปิดไฟล์รูปนี้ไม่ได้ ลองใช้ไฟล์ PNG หรือ JPG');
    }
  }

  async function removeMascot() {
    setBusy(true);
    await done(await callApi<BrandResponse>('/api/admin/brand/mascot', { method: 'DELETE' }), 'กลับไปใช้มาสคอตเดิมแล้ว');
  }

  return (
    <section aria-labelledby="settings-brand">
      <h2 id="settings-brand">ชื่อ มาสคอต และสีของโปรแกรม</h2>
      <form className="brand-settings" onSubmit={(event) => void save(event)}>
        <div className="brand-names">
          {nameFields.map((field) => (
            <label key={field.key}>
              {field.label}
              <input value={draft[field.key]} maxLength={field.max} required onChange={(event) => setDraft({ ...draft, [field.key]: event.target.value })} />
              <small className="muted">{field.hint}</small>
            </label>
          ))}
        </div>
        <fieldset className="brand-themes">
          <legend>ชุดสี</legend>
          <div className="brand-preset-list">
            {presets.map((preset) => (
              <button key={preset.id} type="button" className={`brand-preset${activePreset?.id === preset.id ? ' is-active' : ''}`} aria-pressed={activePreset?.id === preset.id} onClick={() => setDraft({ ...draft, theme: preset.colors })}>
                <span className="brand-swatches" aria-hidden="true">
                  <i style={{ background: preset.colors.primary }} /><i style={{ background: preset.colors.navy }} /><i style={{ background: preset.colors.accent }} />
                </span>
                {preset.label}
              </button>
            ))}
          </div>
          <div className="brand-colors">
            {colorFields.map((field) => (
              <label key={field.key}>
                {field.label}
                <span className="brand-color-input">
                  <input type="color" value={draft.theme[field.key]} onChange={(event) => setDraft({ ...draft, theme: { ...draft.theme, [field.key]: event.target.value } })} />
                  <code>{draft.theme[field.key]}</code>
                </span>
              </label>
            ))}
          </div>
          {(adjusted || lowContrast) && <p className="notice">สีที่เลือกอ่อนเกินไปสำหรับตัวหนังสือบนพื้นขาว ระบบจะใช้สีที่เข้มขึ้นเล็กน้อยตามตัวอย่างด้านล่าง</p>}
        </fieldset>
        <div className="brand-preview" style={preview} aria-label="ตัวอย่าง">
          <div className="brand-preview-top">
            <Mascot width={44} variant="face" />
            <span><strong>{draft.appName || 'ชื่อโปรแกรม'}</strong><small>{draft.hospitalName}</small></span>
          </div>
          <div className="brand-preview-body">
            <strong className="brand-preview-title">สวัสดีครับ ผม{draft.mascotName}</strong>
            <span className="brand-preview-actions">
              <span className="btn btn-primary">เข้าสู่ระบบ</span>
              <span className="brand-preview-badge">12</span>
              <a href="#settings-brand" onClick={(event) => event.preventDefault()}>ลิงก์ตัวอย่าง</a>
            </span>
          </div>
        </div>
        <div className="brand-actions">
          <button type="submit" disabled={busy}>{busy ? 'กำลังบันทึก' : 'บันทึกชื่อและสี'}</button>
          <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => void reset()}>กลับไปใช้ชื่อและสีเดิม</button>
        </div>
      </form>
      <form className="brand-mascot" onSubmit={(event) => void uploadMascot(event)}>
        <h3>รูปมาสคอต</h3>
        <div className="brand-mascot-row">
          <Mascot width={120} variant="small" />
          <div className="brand-mascot-fields">
            <label>
              รูปเต็มตัว (PNG พื้นหลังโปร่งใส แนะนำกว้าง 600 ถึง 900 px)
              <input type="file" accept="image/png,image/jpeg,image/webp" required onChange={(event) => setFull(event.target.files?.[0] ?? null)} />
            </label>
            <label>
              รูปหน้า สำหรับวงกลมเล็ก (ไม่บังคับ ถ้าไม่ใส่จะใช้ส่วนบนของรูปเต็มตัว)
              <input type="file" accept="image/png,image/jpeg,image/webp" onChange={(event) => setFace(event.target.files?.[0] ?? null)} />
            </label>
          </div>
        </div>
        <div className="brand-actions">
          <button type="submit" disabled={busy || !full}>{busy ? 'กำลังบันทึก' : 'อัปโหลดมาสคอต'}</button>
          {current.mascot.full && <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => void removeMascot()}>กลับไปใช้มาสคอตเดิม</button>}
        </div>
      </form>
      <p aria-live="polite" className={message.startsWith('บันทึกไม่สำเร็จ') ? 'notice notice-danger' : undefined}>{message}</p>
    </section>
  );
}
