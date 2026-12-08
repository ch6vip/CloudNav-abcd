import { Category, LinkItem } from '../../types';
import { authenticateRequest, buildCorsHeaders, CloudNavEnv, jsonResponse } from '../../shared/serverAuth';
import { generateId, isSafeIconUrl, normalizeHttpUrl } from '../../shared/url';

const METHODS = 'POST, OPTIONS';

export const onRequestOptions = async ({ request }: { request: Request }) =>
  new Response(null, { status: 204, headers: buildCorsHeaders(request, METHODS) });

export const onRequestPost = async ({ request, env }: { request: Request; env: CloudNavEnv }) => {
  if (!env.PASSWORD) return jsonResponse({ error: 'Server misconfigured: PASSWORD not set' }, request, METHODS, 500);
  if (!(await authenticateRequest(request, env)).authenticated) return jsonResponse({ error: 'Unauthorized' }, request, METHODS, 401);

  try {
    const body = (await request.json()) as Record<string, unknown>;
    const title = typeof body.title === 'string' ? body.title.trim() : '';
    const url = typeof body.url === 'string' ? normalizeHttpUrl(body.url) : null;
    if (!title || !url) return jsonResponse({ error: 'Invalid or missing title/url (http/https only)' }, request, METHODS, 400);

    const icon = typeof body.icon === 'string' && isSafeIconUrl(body.icon.trim()) ? body.icon.trim() : undefined;
    const raw = await env.CLOUDNAV_KV.get('app_data');
    const parsed = raw ? JSON.parse(raw) : {};
    const links: LinkItem[] = Array.isArray(parsed.links) ? parsed.links : [];
    const categories: Category[] = Array.isArray(parsed.categories) ? parsed.categories : [];

    const explicit = typeof body.categoryId === 'string' ? categories.find((c) => c.id === body.categoryId) : undefined;
    const target =
      explicit ||
      categories.find((c) => ['收集', '未分类', 'inbox', 'temp', 'later'].some((k) => c.name.toLowerCase().includes(k))) ||
      categories.find((c) => c.id === 'common') ||
      categories[0];

    const targetCatId = target?.id || 'common';
    const maxOrder = links
      .filter((l) => !l.pinned && l.categoryId === targetCatId)
      .reduce((m, l) => Math.max(m, typeof l.order === 'number' ? l.order : 0), -1);

    const newLink: LinkItem = {
      id: generateId(),
      title,
      url,
      description: typeof body.description === 'string' ? body.description.trim() : '',
      categoryId: targetCatId,
      createdAt: Date.now(),
      order: maxOrder + 1,
      pinned: body.pinned === true,
      icon,
    };

    await env.CLOUDNAV_KV.put('app_data', JSON.stringify({ links: [...links, newLink], categories }));
    return jsonResponse({ success: true, link: newLink, categoryName: target?.name || '默认' }, request, METHODS);
  } catch (err) {
    console.error('POST /api/link error:', err);
    return jsonResponse({ error: 'Failed to save link' }, request, METHODS, 500);
  }
};
