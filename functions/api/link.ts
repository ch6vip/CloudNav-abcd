import { Category, LinkItem } from '../../types';
import {
  authenticateRequest,
  buildCorsHeaders,
  CloudNavEnv,
  jsonResponse,
} from '../../shared/serverAuth';
import { generateId, isSafeIconUrl, normalizeHttpUrl } from '../../shared/url';

const METHODS = 'POST, OPTIONS';

export const onRequestOptions = async (context: { request: Request }) => {
  return new Response(null, {
    status: 204,
    headers: buildCorsHeaders(context.request, METHODS),
  });
};

export const onRequestPost = async (context: { request: Request; env: CloudNavEnv }) => {
  const { request, env } = context;

  if (!env.PASSWORD) {
    return jsonResponse(
      { error: 'Server misconfigured: PASSWORD not set' },
      request,
      METHODS,
      500
    );
  }

  const auth = await authenticateRequest(request, env);
  if (!auth.authenticated) {
    return jsonResponse({ error: 'Unauthorized' }, request, METHODS, 401);
  }

  try {
    const newLinkData = (await request.json()) as {
      title?: unknown;
      url?: unknown;
      description?: unknown;
      categoryId?: unknown;
      icon?: unknown;
      pinned?: unknown;
    };

    const rawTitle = typeof newLinkData.title === 'string' ? newLinkData.title.trim() : '';
    const rawUrl = typeof newLinkData.url === 'string' ? newLinkData.url.trim() : '';

    if (!rawTitle || !rawUrl) {
      return jsonResponse({ error: 'Missing title or url' }, request, METHODS, 400);
    }

    const normalizedUrl = normalizeHttpUrl(rawUrl);
    if (!normalizedUrl) {
      return jsonResponse(
        { error: 'Invalid URL: only http:// and https:// URLs are allowed' },
        request,
        METHODS,
        400
      );
    }

    const rawIcon = typeof newLinkData.icon === 'string' ? newLinkData.icon.trim() : '';
    const safeIcon = rawIcon && isSafeIconUrl(rawIcon) ? rawIcon : undefined;

    const currentDataStr = await env.CLOUDNAV_KV.get('app_data');
    let currentData: { links: LinkItem[]; categories: Category[] } = {
      links: [],
      categories: [],
    };

    if (currentDataStr) {
      const parsed = JSON.parse(currentDataStr) as Partial<{
        links: LinkItem[];
        categories: Category[];
      }>;
      currentData = {
        links: Array.isArray(parsed.links) ? parsed.links : [],
        categories: Array.isArray(parsed.categories) ? parsed.categories : [],
      };
    }

    // 确定目标分类
    let targetCatId = '';
    let targetCatName = '';

    if (typeof newLinkData.categoryId === 'string' && newLinkData.categoryId) {
      const explicitCat = currentData.categories.find(
        (c) => c.id === newLinkData.categoryId
      );
      if (explicitCat) {
        targetCatId = explicitCat.id;
        targetCatName = explicitCat.name;
      }
    }

    if (!targetCatId) {
      if (currentData.categories.length > 0) {
        const keywords = ['收集', '未分类', 'inbox', 'temp', 'later'];
        const match = currentData.categories.find((c) =>
          keywords.some((k) => c.name.toLowerCase().includes(k))
        );

        if (match) {
          targetCatId = match.id;
          targetCatName = match.name;
        } else {
          const common = currentData.categories.find((c) => c.id === 'common');
          if (common) {
            targetCatId = 'common';
            targetCatName = common.name;
          } else {
            targetCatId = currentData.categories[0].id;
            targetCatName = currentData.categories[0].name;
          }
        }
      } else {
        targetCatId = 'common';
        targetCatName = '默认';
      }
    }

    const categoryLinks = currentData.links.filter(
      (l) => !l.pinned && l.categoryId === targetCatId
    );
    const maxOrder =
      categoryLinks.length > 0
        ? Math.max(...categoryLinks.map((l) => (typeof l.order === 'number' ? l.order : 0)))
        : -1;

    const now = Date.now();
    const newLink: LinkItem = {
      id: generateId(),
      title: rawTitle,
      url: normalizedUrl,
      description:
        typeof newLinkData.description === 'string' ? newLinkData.description.trim() : '',
      categoryId: targetCatId,
      createdAt: now,
      order: maxOrder + 1,
      pinned: newLinkData.pinned === true,
      icon: safeIcon,
    };

    currentData.links = [...currentData.links, newLink];
    await env.CLOUDNAV_KV.put('app_data', JSON.stringify(currentData));

    return jsonResponse(
      {
        success: true,
        link: newLink,
        categoryName: targetCatName,
      },
      request,
      METHODS
    );
  } catch (err) {
    console.error('POST /api/link error:', err);
    return jsonResponse({ error: 'Failed to save link' }, request, METHODS, 500);
  }
};
