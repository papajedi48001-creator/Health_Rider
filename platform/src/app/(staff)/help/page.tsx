import { Fragment } from 'react';
import { getSessionFromCookies } from '@/auth/current-session';
import { Icon } from '@/brand/icons';
import { Mascot } from '@/brand/mascot';
import { manualBook, manualFor, manualUpdated, type ManualBlock, type ManualSection } from '@/help/manual';
import { withBasePath } from '@/lib/base-path';
import { roleLabels } from '@/lib/labels';
import { currentBrand } from '@/brand/brand-store';

// **words** in the manual text mark button and menu names. The manual names the original program and hospital,
// which read as this installation's own names.
async function Rich({ text: source }: { text: string }) {
  const { appName, hospitalName } = await currentBrand();
  const text = source.replaceAll('โรงพยาบาลวาริชภูมิ', hospitalName).replaceAll('ภูไทไรเดอร์', appName);
  return <>{text.split('**').map((part, index) => (index % 2 === 1 ? <b key={index} className="manual-ui">{part}</b> : <Fragment key={index}>{part}</Fragment>))}</>;
}

function Block({ block }: { block: ManualBlock }) {
  switch (block.kind) {
    case 'p': return <p><Rich text={block.text} /></p>;
    case 'note': return <div className="manual-note"><strong>ข้อควรรู้</strong><p><Rich text={block.text} /></p></div>;
    case 'steps': return <ol className="manual-steps">{block.items.map((item) => <li key={item}><Rich text={item} /></li>)}</ol>;
    case 'list': return <ul className="manual-bullets">{block.items.map((item) => <li key={item}><Rich text={item} /></li>)}</ul>;
    case 'image': return <Shot src={block.src} caption={block.caption} />;
    case 'phones': return <div className="manual-phones">{block.items.map((item) => <Shot key={item.src} src={item.src} caption={item.caption} phone />)}</div>;
    case 'table': return (
      <table className="manual-table">
        <thead><tr>{block.head.map((cell) => <th key={cell}>{cell}</th>)}</tr></thead>
        <tbody>{block.rows.map((row) => <tr key={row[0]}>{row.map((cell, index) => <td key={index}><Rich text={cell} /></td>)}</tr>)}</tbody>
      </table>
    );
  }
}

function Shot({ src, caption, phone }: { src: string; caption: string; phone?: boolean }) {
  return (
    <figure className={phone ? 'manual-shot manual-shot-phone' : 'manual-shot'}>
      {/* Fixed sizes keep the page height steady while lazy pictures load (every screenshot has one of these two sizes). */}
      <img src={withBasePath(`/manual/img/${src}.jpg`)} alt={caption} loading="lazy" width={phone ? 640 : 1600} height={phone ? 1313 : 1000} />
      <figcaption>{caption}</figcaption>
    </figure>
  );
}

// Chapters keep their numbers from the PDFs, while the signed-in role's chapters are listed first. The
// administrator manual's chapters are numbered A1, A2, ...
const chapterNumber = (section: ManualSection) => {
  const index = manualBook(section.book).findIndex((each) => each.id === section.id) + 1;
  return section.book === 'admin' ? `A${index}` : String(index).padStart(2, '0');
};

export default async function HelpPage() {
  const session = await getSessionFromCookies();
  const sections = manualFor(session?.role ?? 'pharmacy');
  const isAdmin = session?.role === 'admin';
  const { appName } = await currentBrand();

  return (
    <main className="manual">
      <header className="manual-cover">
        <div>
          <span className="manual-kicker">ระบบส่งยาถึงบ้าน · ปรับปรุง {manualUpdated}</span>
          <h1>คู่มือการใช้งาน {appName}</h1>
          <p>สำหรับเภสัชกรรม ไรเดอร์ ผู้ประสานงาน และผู้ดูแลระบบ หัวข้อของบทบาทคุณอยู่ด้านบน</p>
          <div className="manual-downloads">
            <a className="btn manual-download" href={withBasePath('/manual/health-rider-user-manual.pdf')} download>
              <Icon name="download" /> คู่มือการใช้งาน PDF
            </a>
            {isAdmin && (
              <a className="btn manual-download" href={withBasePath('/manual/health-rider-admin-manual.pdf')} download>
                <Icon name="download" /> คู่มือผู้ดูแลระบบ PDF
              </a>
            )}
          </div>
        </div>
        <Mascot width={150} variant="small" />
      </header>
      <nav aria-label="สารบัญคู่มือ" className="manual-toc">
        <ol>
          {sections.map((section) => (
            <li key={section.id}><a href={`#${section.id}`}><span>{chapterNumber(section)}</span>{section.title}</a></li>
          ))}
        </ol>
      </nav>
      {sections.map((section) => (
        <section key={section.id} id={section.id} className="manual-section">
          <div className="manual-chapter">
            <span className="manual-number">{chapterNumber(section)}</span>
            <div>
              <h2>{section.title}</h2>
              {section.roles && <div className="manual-roles">{section.roles.map((role) => <span key={role}>{roleLabels[role]}</span>)}</div>}
            </div>
          </div>
          {section.blocks.map((block, index) => <Block key={index} block={block} />)}
          {section.parts?.map((part, index) => (
            <Fragment key={part.title}>
              <h3><span>{chapterNumber(section).replace(/^0/, '')}.{index + 1}</span>{part.title}</h3>
              {part.blocks.map((block, blockIndex) => <Block key={blockIndex} block={block} />)}
            </Fragment>
          ))}
        </section>
      ))}
    </main>
  );
}
