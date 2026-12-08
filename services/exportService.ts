import { Category, LinkItem } from '../types';
import { escapeHtml } from '../shared/url';

export const generateBookmarkHtml = (links: LinkItem[], categories: Category[]): string => {
  const now = Math.floor(Date.now() / 1000);
  const byCat = new Map<string, LinkItem[]>();
  for (const l of links) {
    const arr = byCat.get(l.categoryId) || [];
    arr.push(l);
    byCat.set(l.categoryId, arr);
  }

  const fmtLinks = (items: LinkItem[], pad: string) =>
    items
      .map((l) => {
        const d = Math.floor((l.createdAt || Date.now()) / 1000);
        const icon = l.icon ? ` ICON="${escapeHtml(l.icon)}"` : '';
        return `${pad}<DT><A HREF="${escapeHtml(l.url)}" ADD_DATE="${d}"${icon}>${escapeHtml(l.title)}</A>\n`;
      })
      .join('');

  const ids = new Set(categories.map((c) => c.id));
  const subsByParent = new Map<string, Category[]>();
  const parents: Category[] = [];
  for (const c of categories) {
    if (c.parentId && ids.has(c.parentId)) {
      const list = subsByParent.get(c.parentId) || [];
      list.push(c);
      subsByParent.set(c.parentId, list);
    } else {
      parents.push(c);
    }
  }

  let body = '';
  for (const p of parents) {
    body += `    <DT><H3 ADD_DATE="${now}" LAST_MODIFIED="${now}">${escapeHtml(p.name)}</H3>\n    <DL><p>\n`;
    body += fmtLinks(byCat.get(p.id) || [], '        ');
    for (const s of subsByParent.get(p.id) || []) {
      body += `        <DT><H3 ADD_DATE="${now}" LAST_MODIFIED="${now}">${escapeHtml(s.name)}</H3>\n        <DL><p>\n`;
      body += fmtLinks(byCat.get(s.id) || [], '            ');
      body += `        </DL><p>\n`;
    }
    body += `    </DL><p>\n`;
  }

  const orphan = links.filter((l) => !ids.has(l.categoryId));
  if (orphan.length) {
    body += `    <DT><H3 ADD_DATE="${now}" LAST_MODIFIED="${now}">未分类</H3>\n    <DL><p>\n${fmtLinks(orphan, '        ')}    </DL><p>\n`;
  }

  return `<!DOCTYPE NETSCAPE-Bookmark-file-1>\n<META HTTP-EQUIV="Content-Type" CONTENT="text/html; charset=UTF-8">\n<TITLE>Bookmarks</TITLE>\n<H1>Bookmarks</H1>\n<DL><p>\n${body}</DL><p>\n`;
};

export const downloadTextFile = (content: string, filename: string, mime = 'text/plain;charset=utf-8') => {
  const url = URL.createObjectURL(new Blob([content], { type: mime }));
  const a = Object.assign(document.createElement('a'), { href: url, download: filename });
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
};

export const downloadHtmlFile = (content: string, filename = 'bookmarks.html') =>
  downloadTextFile(content, filename, 'text/html;charset=utf-8');
