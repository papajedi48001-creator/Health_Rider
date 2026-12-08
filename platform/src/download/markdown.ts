// A small Markdown to HTML renderer for the install guide on the /download page: headings with GitHub-style
// ids, paragraphs, nested lists, fenced code, tables, rules, and inline code, bold and links. Everything is
// escaped first; only links to http(s), mailto or #anchors are kept.

const escapeHtml = (text: string) => text.replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char] ?? char);

export function headingId(text: string): string {
  return text.trim().toLowerCase().replace(/[^\p{L}\p{M}\p{N}\s-]/gu, '').replace(/\s/g, '-');
}

function inline(text: string): string {
  const codes: string[] = [];
  let html = escapeHtml(text).replace(/`([^`]+)`/g, (_, code: string) => `\u0000${codes.push(code) - 1}\u0000`);
  html = html.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  html = html.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (match, label: string, href: string) => {
    const url = href.replace(/&amp;/g, '&');
    if (!/^(https?:|mailto:|#)/.test(url)) return label;
    const external = /^https?:/.test(url) ? ' target="_blank" rel="noreferrer"' : '';
    return `<a href="${escapeHtml(url)}"${external}>${label}</a>`;
  });
  html = html.replace(/(^|[\s(])(https?:\/\/[^\s<)]+)/g, (_, before: string, url: string) => `${before}<a href="${url}" target="_blank" rel="noreferrer">${url}</a>`);
  return html.replace(/\u0000(\d+)\u0000/g, (_, index: string) => `<code>${codes[Number(index)]}</code>`);
}

type ListFrame = { indent: number; tag: 'ul' | 'ol' };

export function renderMarkdown(source: string): string {
  const lines = source.replace(/\r\n/g, '\n').split('\n');
  const out: string[] = [];
  const lists: ListFrame[] = [];
  let paragraph: string[] = [];
  let itemOpen = false;

  const flushParagraph = () => {
    if (paragraph.length) out.push(`<p>${inline(paragraph.join(' '))}</p>`);
    paragraph = [];
  };
  const closeLists = (toIndent = -1) => {
    while (lists.length && lists[lists.length - 1].indent > toIndent) {
      out.push(`</li></${lists.pop()!.tag}>`);
    }
    itemOpen = lists.length > 0;
  };

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    const fence = /^(\s*)```/.exec(line);
    if (fence) {
      flushParagraph();
      const body: string[] = [];
      for (index += 1; index < lines.length && !/^\s*```/.test(lines[index]); index += 1) body.push(lines[index].slice(fence[1].length));
      out.push(`<pre><code>${escapeHtml(body.join('\n'))}</code></pre>`);
      continue;
    }
    if (!line.trim()) {
      flushParagraph();
      // A blank line inside a list keeps the list open when the next line is still indented under it.
      const next = lines.slice(index + 1).find((candidate) => candidate.trim());
      if (lists.length && !(next && (/^\s+/.test(next) || /^\s*([-*]|\d+\.)\s/.test(next)))) closeLists();
      continue;
    }
    const heading = /^(#{1,4})\s+(.*)$/.exec(line);
    if (heading) {
      flushParagraph();
      closeLists();
      const level = heading[1].length;
      out.push(`<h${level + 1} id="${escapeHtml(headingId(heading[2]))}">${inline(heading[2])}</h${level + 1}>`);
      continue;
    }
    if (/^-{3,}\s*$/.test(line)) {
      flushParagraph();
      closeLists();
      out.push('<hr>');
      continue;
    }
    if (/^\s*\|/.test(line)) {
      flushParagraph();
      closeLists();
      const rows: string[][] = [];
      for (; index < lines.length && /^\s*\|/.test(lines[index]); index += 1) {
        const cells = lines[index].trim().replace(/^\||\|$/g, '').split('|').map((cell) => cell.trim());
        if (!cells.every((cell) => /^:?-{3,}:?$/.test(cell))) rows.push(cells);
      }
      index -= 1;
      const [head, ...body] = rows;
      out.push(`<div class="table-scroll"><table><thead><tr>${head.map((cell) => `<th>${inline(cell)}</th>`).join('')}</tr></thead><tbody>${body.map((row) => `<tr>${row.map((cell) => `<td>${inline(cell)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`);
      continue;
    }
    const item = /^(\s*)([-*]|\d+\.)\s+(.*)$/.exec(line);
    if (item) {
      flushParagraph();
      const indent = item[1].length;
      const tag = /\d/.test(item[2]) ? 'ol' : 'ul';
      closeLists(indent);
      const top = lists[lists.length - 1];
      if (!top || top.indent < indent) {
        out.push(`<${tag}><li>`);
        lists.push({ indent, tag });
      } else {
        out.push('</li><li>');
      }
      out.push(inline(item[3]));
      itemOpen = true;
      continue;
    }
    if (itemOpen && /^\s+/.test(line)) {
      out.push(`<br>${inline(line.trim())}`);
      continue;
    }
    closeLists();
    paragraph.push(line.trim());
  }
  flushParagraph();
  closeLists();
  return out.join('\n');
}
