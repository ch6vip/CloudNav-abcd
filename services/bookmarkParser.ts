import { Category, LinkItem } from '../types';
import { generateId, isSafeHttpUrl, isSafeIconUrl } from '../shared/url';

export interface ImportResult {
  links: LinkItem[];
  categories: Category[];
}

const GENERIC_ROOT_FOLDERS = new Set([
  'Bookmarks Bar',
  'Bookmarks',
  '书签栏',
  '收藏夹栏',
  'Other Bookmarks',
  '其他书签',
  '其他收藏夹',
  'Mobile Bookmarks',
  '移动书签',
]);

const findDirectChild = (parent: Element, tagName: string): Element | null => {
  const upper = tagName.toUpperCase();
  for (const child of Array.from(parent.children)) {
    if (child.tagName.toUpperCase() === upper) {
      return child;
    }
  }
  return null;
};

/**
 * 解析 Chrome / Edge / Firefox 导出的 Netscape HTML 书签文件。
 * 兼容嵌套 <DT><H3/><DL/></DT> 与 HTML5 解析器展开的兄弟 <DT><H3/></DT><DL/> 两种结构，
 * 支持保留两级分类层级，并过滤非 http/https 的危险协议。
 */
export const parseBookmarksHtml = (text: string): ImportResult => {
  const parser = new DOMParser();
  const doc = parser.parseFromString(text, 'text/html');

  const links: LinkItem[] = [];
  const categories: Category[] = [];
  const categoryKeyToId = new Map<string, string>(); // `${parentId || ''}::${name}` -> id
  let seq = 0;

  const getOrCreateCategoryId = (name: string, parentId?: string): string => {
    const trimmed = name.trim();
    if (!trimmed || GENERIC_ROOT_FOLDERS.has(trimmed)) {
      return parentId || 'common';
    }

    const key = `${parentId || ''}::${trimmed}`;
    const existing = categoryKeyToId.get(key);
    if (existing) return existing;

    const newId = generateId();
    categories.push({
      id: newId,
      name: trimmed,
      icon: 'Folder',
      parentId,
    });
    categoryKeyToId.set(key, newId);
    return newId;
  };

  const traverseDl = (dlElement: Element, currentCatId: string, depth: number) => {
    const children = Array.from(dlElement.children);

    for (let i = 0; i < children.length; i++) {
      const node = children[i];
      const tag = node.tagName.toUpperCase();

      if (tag === 'DT') {
        const h3 = findDirectChild(node, 'H3');
        const a = findDirectChild(node, 'A');
        let nestedDl = findDirectChild(node, 'DL');

        // 某些浏览器或 HTML5 解析器会把 <DL> 放成 <DT> 的下一个兄弟元素（中间可能夹着 <P>）
        if (h3 && !nestedDl) {
          let nextIdx = i + 1;
          while (nextIdx < children.length && children[nextIdx].tagName.toUpperCase() === 'P') {
            nextIdx++;
          }
          if (nextIdx < children.length && children[nextIdx].tagName.toUpperCase() === 'DL') {
            nestedDl = children[nextIdx];
            i = nextIdx;
          }
        }

        if (h3 && nestedDl) {
          const folderName = (h3.textContent || '').trim();
          if (!folderName || GENERIC_ROOT_FOLDERS.has(folderName)) {
            traverseDl(nestedDl, currentCatId, depth);
          } else if (depth === 0) {
            const parentCatId = getOrCreateCategoryId(folderName, undefined);
            traverseDl(nestedDl, parentCatId, 1);
          } else if (depth === 1) {
            const subCatId = getOrCreateCategoryId(
              folderName,
              currentCatId === 'common' ? undefined : currentCatId
            );
            traverseDl(nestedDl, subCatId, 2);
          } else {
            // 超过两级目录的书签归并到当前二级分类，避免产生无法渲染的 3 级孤儿目录
            traverseDl(nestedDl, currentCatId, depth + 1);
          }
        } else if (a) {
          const rawUrl = (a.getAttribute('href') || '').trim();
          if (rawUrl && isSafeHttpUrl(rawUrl)) {
            const title = (a.textContent || rawUrl).trim();
            const rawIcon = (a.getAttribute('icon') || '').trim();
            const addDateAttr = a.getAttribute('add_date');
            const parsedDate = addDateAttr ? Number(addDateAttr) * 1000 : NaN;
            const createdAt =
              Number.isFinite(parsedDate) && parsedDate > 0
                ? parsedDate
                : Date.now() + seq;

            links.push({
              id: generateId(),
              title,
              url: rawUrl,
              categoryId: currentCatId,
              createdAt,
              order: seq++,
              icon: rawIcon && isSafeIconUrl(rawIcon) ? rawIcon : undefined,
            });
          }
        }
      } else if (tag === 'DL') {
        traverseDl(node, currentCatId, depth);
      }
    }
  };

  const rootDl = doc.querySelector('dl');
  if (rootDl) {
    traverseDl(rootDl, 'common', 0);
  }

  return { links, categories };
};

export const parseBookmarks = async (file: File): Promise<ImportResult> => {
  const text = await file.text();
  return parseBookmarksHtml(text);
};
