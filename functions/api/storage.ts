import { Category, LinkItem } from '../../types';
import {
  authenticateRequest,
  buildClearSessionCookie,
  buildCorsHeaders,
  buildSessionCookie,
  CloudNavEnv,
  createSessionToken,
  getPasswordExpiryDays,
  isValidDomainParam,
  jsonResponse,
  timingSafeEqualStr,
} from '../../shared/serverAuth';
import {
  hashCategoryPassword,
  isHashedCategoryPassword,
  verifyCategoryPassword,
} from '../../shared/passwordHash';
import { isSafeIconUrl } from '../../shared/url';

const METHODS = 'GET, POST, OPTIONS';

const sanitizeCat = ({ password, clearPassword: _, ...rest }: Category): Category => {
  const hasPassword = Boolean(rest.hasPassword || rest.passwordHash || password);
  const safe: Category = { ...rest, hasPassword: hasPassword || undefined };
  if (!safe.passwordHash || !isHashedCategoryPassword(safe.passwordHash)) delete safe.passwordHash;
  return safe;
};

const parseApp = (raw: string | null): { links: LinkItem[]; categories: Category[] } => {
  try {
    const p = raw ? JSON.parse(raw) : {};
    return { links: Array.isArray(p.links) ? p.links : [], categories: Array.isArray(p.categories) ? p.categories : [] };
  } catch {
    return { links: [], categories: [] };
  }
};

const unauth = (req: Request, expired: boolean) =>
  jsonResponse(
    { error: expired ? '会话已过期，请重新登录' : 'Unauthorized', code: expired ? 'SESSION_EXPIRED' : 'UNAUTHORIZED' },
    req,
    METHODS,
    401,
    expired ? { 'Set-Cookie': buildClearSessionCookie(req) } : {}
  );

export const onRequestOptions = async ({ request }: { request: Request }) =>
  new Response(null, { status: 204, headers: buildCorsHeaders(request, METHODS) });

export const onRequestGet = async ({ env, request }: { env: CloudNavEnv; request: Request }) => {
  try {
    const url = new URL(request.url);
    const getConfig = url.searchParams.get('getConfig');
    const auth = await authenticateRequest(request, env);

    if (url.searchParams.get('checkAuth') === 'true') {
      return jsonResponse(
        { hasPassword: auth.hasPassword, requiresAuth: auth.hasPassword, authenticated: auth.hasPassword ? auth.authenticated : true, expired: auth.expired },
        request,
        METHODS,
        200,
        auth.expired ? { 'Set-Cookie': buildClearSessionCookie(request) } : {}
      );
    }

    if (getConfig === 'website') {
      const cfg = JSON.parse((await env.CLOUDNAV_KV.get('website_config')) || '{}');
      if (auth.hasPassword && !auth.authenticated) {
        return jsonResponse({ title: cfg.title || '', navTitle: cfg.navTitle || '', favicon: cfg.favicon || '' }, request, METHODS);
      }
      return jsonResponse({ ...cfg, passwordExpiryDays: typeof cfg.passwordExpiryDays === 'number' ? cfg.passwordExpiryDays : 7 }, request, METHODS);
    }

    if (auth.hasPassword && !auth.authenticated) return unauth(request, auth.expired);

    if (getConfig === 'bootstrap') {
      const [rawApp, rawSearch, rawSite, rawAi] = await Promise.all([
        env.CLOUDNAV_KV.get('app_data'),
        env.CLOUDNAV_KV.get('search_config'),
        env.CLOUDNAV_KV.get('website_config'),
        env.CLOUDNAV_KV.get('ai_config'),
      ]);
      const app = parseApp(rawApp);
      const site = rawSite ? JSON.parse(rawSite) : null;
      return jsonResponse(
        {
          links: app.links,
          categories: app.categories.map(sanitizeCat),
          searchConfig: rawSearch ? JSON.parse(rawSearch) : null,
          websiteConfig: site ? { ...site, passwordExpiryDays: typeof site.passwordExpiryDays === 'number' ? site.passwordExpiryDays : 7 } : { passwordExpiryDays: 7 },
          aiConfig: rawAi ? JSON.parse(rawAi) : null,
        },
        request,
        METHODS
      );
    }

    if (getConfig === 'ai' || getConfig === 'search') {
      const val = await env.CLOUDNAV_KV.get(`${getConfig}_config`);
      return jsonResponse(val ? JSON.parse(val) : {}, request, METHODS);
    }

    if (getConfig === 'favicon') {
      const domain = (url.searchParams.get('domain') || '').trim().toLowerCase();
      if (!isValidDomainParam(domain)) return jsonResponse({ error: 'Invalid domain parameter' }, request, METHODS, 400);
      const icon = await env.CLOUDNAV_KV.get(`favicon:${domain}`);
      return jsonResponse({ icon: icon || null, cached: Boolean(icon) }, request, METHODS);
    }

    if (getConfig === 'favicons') {
      const domains = Array.from(new Set((url.searchParams.get('domains') || '').split(',').map((d) => d.trim().toLowerCase()).filter(isValidDomainParam))).slice(0, 100);
      const icons: Record<string, string> = {};
      await Promise.all(domains.map(async (d) => { const v = await env.CLOUDNAV_KV.get(`favicon:${d}`); if (v) icons[d] = v; }));
      return jsonResponse({ icons }, request, METHODS);
    }

    const app = parseApp(await env.CLOUDNAV_KV.get('app_data'));
    return jsonResponse({ links: app.links, categories: app.categories.map(sanitizeCat) }, request, METHODS);
  } catch (err) {
    console.error('GET /api/storage error:', err);
    return jsonResponse({ error: 'Failed to fetch data' }, request, METHODS, 500);
  }
};

export const onRequestPost = async ({ request, env }: { request: Request; env: CloudNavEnv }) => {
  try {
    const body = (await request.json()) as Record<string, unknown>;
    if (body.logout === true) {
      return jsonResponse({ success: true }, request, METHODS, 200, { 'Set-Cookie': buildClearSessionCookie(request) });
    }

    const serverPwd = env.PASSWORD;
    if (!serverPwd) return jsonResponse({ error: 'Server misconfigured: PASSWORD not set' }, request, METHODS, 500);

    if (body.authOnly === true) {
      const provided = request.headers.get('x-auth-password') || (typeof body.password === 'string' ? body.password : '');
      if (!provided || !(await timingSafeEqualStr(provided, serverPwd))) return unauth(request, false);
      const expiryDays = await getPasswordExpiryDays(env);
      const cookie = buildSessionCookie(await createSessionToken(serverPwd), request, expiryDays);
      return jsonResponse({ success: true, passwordExpiryDays: expiryDays }, request, METHODS, 200, { 'Set-Cookie': cookie });
    }

    const auth = await authenticateRequest(request, env);
    if (!auth.authenticated) return unauth(request, auth.expired);

    if (body.action === 'verifyCategoryPassword') {
      const categoryId = typeof body.categoryId === 'string' ? body.categoryId : '';
      const input = typeof body.password === 'string' ? body.password : '';
      if (!categoryId || !input) return jsonResponse({ valid: false }, request, METHODS, 400);
      const cat = parseApp(await env.CLOUDNAV_KV.get('app_data')).categories.find((c) => c.id === categoryId);
      if (!cat) return jsonResponse({ valid: false }, request, METHODS, 404);
      const secret = cat.passwordHash || cat.password;
      return jsonResponse({ valid: secret ? await verifyCategoryPassword(input, secret) : true }, request, METHODS);
    }

    if (body.saveConfig === 'favicon') {
      const domain = typeof body.domain === 'string' ? body.domain.trim().toLowerCase() : '';
      const icon = typeof body.icon === 'string' ? body.icon.trim() : '';
      if (!isValidDomainParam(domain) || !isSafeIconUrl(icon)) return jsonResponse({ error: 'Invalid domain or icon URL' }, request, METHODS, 400);
      await env.CLOUDNAV_KV.put(`favicon:${domain}`, icon, { expirationTtl: 30 * 86_400 });
      return jsonResponse({ success: true }, request, METHODS);
    }

    if (body.saveConfig === 'search' || body.saveConfig === 'ai') {
      await env.CLOUDNAV_KV.put(`${body.saveConfig}_config`, JSON.stringify(body.config ?? {}));
      return jsonResponse({ success: true }, request, METHODS);
    }

    if (body.saveConfig === 'website') {
      const cfg = (body.config ?? {}) as Record<string, unknown>;
      const days = typeof cfg.passwordExpiryDays === 'number' && Number.isFinite(cfg.passwordExpiryDays) && cfg.passwordExpiryDays >= 0 ? Math.floor(cfg.passwordExpiryDays) : 7;
      await env.CLOUDNAV_KV.put('website_config', JSON.stringify({ ...cfg, passwordExpiryDays: days }));
      const extra: Record<string, string> = auth.via === 'cookie'
        ? { 'Set-Cookie': buildSessionCookie(await createSessionToken(serverPwd), request, days) }
        : {};
      return jsonResponse({ success: true }, request, METHODS, 200, extra);
    }

    if (!Array.isArray(body.links) || !Array.isArray(body.categories)) {
      return jsonResponse({ error: 'Invalid payload: links and categories arrays are required' }, request, METHODS, 400);
    }

    const prevMap = new Map(parseApp(await env.CLOUDNAV_KV.get('app_data')).categories.map((c) => [c.id, c]));
    const categories: Category[] = await Promise.all(
      (body.categories as Category[]).map(async ({ password, clearPassword, passwordHash, hasPassword, ...base }) => {
        if (clearPassword) return { ...base, hasPassword: false };
        if (typeof password === 'string' && password.trim()) {
          return { ...base, passwordHash: await hashCategoryPassword(password.trim()), hasPassword: true };
        }
        if (typeof passwordHash === 'string' && isHashedCategoryPassword(passwordHash)) {
          return { ...base, passwordHash, hasPassword: true };
        }
        const prev = prevMap.get(base.id);
        if (hasPassword && prev) {
          const hash = prev.passwordHash && isHashedCategoryPassword(prev.passwordHash)
            ? prev.passwordHash
            : prev.password ? await hashCategoryPassword(prev.password) : undefined;
          if (hash) return { ...base, passwordHash: hash, hasPassword: true };
        }
        return base;
      })
    );

    await env.CLOUDNAV_KV.put('app_data', JSON.stringify({ links: body.links, categories }));
    return jsonResponse({ success: true, categories: categories.map(sanitizeCat) }, request, METHODS);
  } catch (err) {
    console.error('POST /api/storage error:', err);
    return jsonResponse({ error: 'Failed to save data' }, request, METHODS, 500);
  }
};
