import { Category, LinkItem } from '../types';
import { escapeHtml } from '../shared/url';

/**
 * 生成兼容 Chrome / Edge / Firefox 的 Netscape Bookmark HTML 字符串，
 * 完整转义所有属性值并保留一/二级分类层级。
 */
export const generateBookmarkHtml = (
  links: LinkItem[],
  categories: Category[]
): string => {
  const now = Math.floor(Date.now() / 1000);

  let html = `<!DOCTYPE NETSCAPE-Bookmark-file-1>
<!-- This is an automatically generated file.
     It will be read and overwritten.
     DO NOT EDIT! -->
<META HTTP-EQUIV="Content-Type" CONTENT="text/html; charset=UTF-8">
<TITLE>Bookmarks</TITLE>
<H1>Bookmarks</H1>
<DL><p>
`;

  const linksByCat = new Map<string, LinkItem[]>();
  for (const link of links) {
    const list = linksByCat.get(link.categoryId) || [];
    list.push(link);
    linksByCat.set(link.categoryId, list);
  }

  const renderLinks = (items: LinkItem[], indent: string) => {
    let chunk = '';
    for (const link of items) {
      const date = Math.floor((link.createdAt || Date.now()) / 1000);
      const iconAttr = link.icon ? ` ICON="${escapeHtml(link.icon)}"` : '';
      chunk += `${indent}<DT><A HREF="${escapeHtml(link.url)}" ADD_DATE="${date}"${iconAttr}>${escapeHtml(link.title)}</A>\n`;
    }
    return chunk;
  };

  const categoryIds = new Set(categories.map((c) => c.id));
  const subCategoriesByParent = new Map<string, Category[]>();
  const topLevelCategories: Category[] = [];

  for (const cat of categories) {
    if (cat.parentId && categoryIds.has(cat.parentId)) {
      const subs = subCategoriesByParent.get(cat.parentId) || [];
      subs.push(cat);
      subCategoriesByParent.set(cat.parentId, subs);
    } else {
      topLevelCategories.push(cat);
    }
  }

  for (const parent of topLevelCategories) {
    const directLinks = linksByCat.get(parent.id) || [];
    const subCats = subCategoriesByParent.get(parent.id) || [];

    html += `    <DT><H3 ADD_DATE="${now}" LAST_MODIFIED="${now}">${escapeHtml(parent.name)}</H3>\n`;
    html += `    <DL><p>\n`;
    html += renderLinks(directLinks, '        ');

    for (const sub of subCats) {
      const subLinks = linksByCat.get(sub.id) || [];
      html += `        <DT><H3 ADD_DATE="${now}" LAST_MODIFIED="${now}">${escapeHtml(sub.name)}</H3>\n`;
      html += `        <DL><p>\n`;
      html += renderLinks(subLinks, '            ');
      html += `        </DL><p>\n`;
    }

    html += `    </DL><p>\n`;
  }

  const uncategorized = links.filter((l) => !categoryIds.has(l.categoryId));
  if (uncategorized.length > 0) {
    html += `    <DT><H3 ADD_DATE="${now}" LAST_MODIFIED="${now}">未分类</H3>\n`;
    html += `    <DL><p>\n`;
    html += renderLinks(uncategorized, '        ');
    html += `    </DL><p>\n`;
  }

  html += `</DL><p>\n`;
  return html;
};

export const downloadTextFile = (
  content: string,
  filename: string,
  mimeType: string = 'text/plain;charset=utf-8'
) => {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
};

export const downloadHtmlFile = (content: string, filename: string = 'bookmarks.html') => {
  downloadTextFile(content, filename, 'text/html;charset=utf-8');
};
