import { Category, LinkItem } from '../types';
import { generateId, isSafeHttpUrl, isSafeIconUrl } from '../shared/url';

const ROOT_FOLDERS = new Set([
  'Bookmarks Bar', 'Bookmarks', '书签栏', '收藏夹栏',
  'Other Bookmarks', '其他书签', '其他收藏夹', 'Mobile Bookmarks', '移动书签',
]);

const directChild = (el: Element, tag: string) =>
  Array.from(el.children).find((c) => c.tagName.toUpperCase() === tag) || null;

export const parseBookmarksHtml = (text: string): { links: LinkItem[]; categories: Category[] } => {
  const doc = new DOMParser().parseFromString(text, 'text/html');
  const links: LinkItem[] = [];
  const categories: Category[] = [];
  const catKeyMap = new Map<string, string>();
  let seq = 0;

  const ensureCat = (name: string, parentId?: string): string => {
    const trimmed = name.trim();
    if (!trimmed || ROOT_FOLDERS.has(trimmed)) return parentId || 'common';
    const key = `${parentId || ''}::${trimmed}`;
    const existing = catKeyMap.get(key);
    if (existing) return existing;
    const id = generateId();
    categories.push({ id, name: trimmed, icon: 'Folder', parentId });
    catKeyMap.set(key, id);
    return id;
  };

  const walk = (dl: Element, catId: string, depth: number) => {
    const kids = Array.from(dl.children);
    for (let i = 0; i < kids.length; i++) {
      const node = kids[i];
      const tag = node.tagName.toUpperCase();
      if (tag === 'DL') { walk(node, catId, depth); continue; }
      if (tag !== 'DT') continue;

      const h3 = directChild(node, 'H3');
      const a = directChild(node, 'A');
      let nestedDl = directChild(node, 'DL');
      if (h3 && !nestedDl) {
        let j = i + 1;
        while (j < kids.length && kids[j].tagName.toUpperCase() === 'P') j++;
        if (j < kids.length && kids[j].tagName.toUpperCase() === 'DL') { nestedDl = kids[j]; i = j; }
      }

      if (h3 && nestedDl) {
        const folder = (h3.textContent || '').trim();
        if (!folder || ROOT_FOLDERS.has(folder)) walk(nestedDl, catId, depth);
        else if (depth === 0) walk(nestedDl, ensureCat(folder), 1);
        else if (depth === 1) walk(nestedDl, ensureCat(folder, catId === 'common' ? undefined : catId), 2);
        else walk(nestedDl, catId, depth + 1);
      } else if (a) {
        const url = (a.getAttribute('href') || '').trim();
        if (url && isSafeHttpUrl(url)) {
          const icon = (a.getAttribute('icon') || '').trim();
          const parsedTs = Number(a.getAttribute('add_date')) * 1000;
          links.push({
            id: generateId(),
            title: (a.textContent || url).trim(),
            url,
            categoryId: catId,
            createdAt: Number.isFinite(parsedTs) && parsedTs > 0 ? parsedTs : Date.now() + seq,
            order: seq++,
            icon: icon && isSafeIconUrl(icon) ? icon : undefined,
          });
        }
      }
    }
  };

  const root = doc.querySelector('dl');
  if (root) walk(root, 'common', 0);
  return { links, categories };
};

export const parseBookmarks = async (file: File) => parseBookmarksHtml(await file.text());
