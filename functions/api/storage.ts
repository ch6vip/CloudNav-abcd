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

interface StoredAppData {
  links: LinkItem[];
  categories: Category[];
}

const sanitizeCategoryForClient = (cat: Category): Category => {
  const { password, clearPassword: _clear, ...rest } = cat;
  const hasPassword = Boolean(cat.hasPassword || cat.passwordHash || password);
  const safe: Category = {
    ...rest,
    hasPassword: hasPassword || undefined,
  };
  if (cat.passwordHash && isHashedCategoryPassword(cat.passwordHash)) {
    safe.passwordHash = cat.passwordHash;
  } else {
    delete safe.passwordHash;
  }
  return safe;
};

const parseAppData = (raw: string | null): StoredAppData => {
  if (!raw) return { links: [], categories: [] };
  try {
    const parsed = JSON.parse(raw) as Partial<StoredAppData>;
    return {
      links: Array.isArray(parsed.links) ? parsed.links : [],
      categories: Array.isArray(parsed.categories) ? parsed.categories : [],
    };
  } catch {
    return { links: [], categories: [] };
  }
};

const unauthorizedResponse = (request: Request, expired: boolean): Response => {
  const extraHeaders: Record<string, string> = {};
  if (expired) {
    extraHeaders['Set-Cookie'] = buildClearSessionCookie(request);
  }
  return jsonResponse(
    {
      error: expired ? '会话已过期，请重新登录' : 'Unauthorized',
      code: expired ? 'SESSION_EXPIRED' : 'UNAUTHORIZED',
    },
    request,
    METHODS,
    401,
    extraHeaders
  );
};

export const onRequestOptions = async (context: { request: Request }) => {
  return new Response(null, {
    status: 204,
    headers: buildCorsHeaders(context.request, METHODS),
  });
};

export const onRequestGet = async (context: { env: CloudNavEnv; request: Request }) => {
  const { env, request } = context;

  try {
    const url = new URL(request.url);
    const checkAuth = url.searchParams.get('checkAuth');
    const getConfig = url.searchParams.get('getConfig');

    const auth = await authenticateRequest(request, env);

    // 1. 认证状态检查（无需登录即可调用，用于前端判定是否展示登录页）
    if (checkAuth === 'true') {
      const extraHeaders: Record<string, string> = {};
      if (auth.expired) {
        extraHeaders['Set-Cookie'] = buildClearSessionCookie(request);
      }
      return jsonResponse(
        {
          hasPassword: auth.hasPassword,
          requiresAuth: auth.hasPassword,
          authenticated: auth.hasPassword ? auth.authenticated : true,
          expired: auth.expired,
        },
        request,
        METHODS,
        200,
        extraHeaders
      );
    }

    // 2. 网站配置：未登录时仅返回公开的标题/图标，防止泄露策略配置
    if (getConfig === 'website') {
      const rawWebsite = await env.CLOUDNAV_KV.get('website_config');
      const websiteConfig = rawWebsite ? JSON.parse(rawWebsite) : {};
      const passwordExpiryDays =
        typeof websiteConfig.passwordExpiryDays === 'number'
          ? websiteConfig.passwordExpiryDays
          : 7;

      if (auth.hasPassword && !auth.authenticated) {
        return jsonResponse(
          {
            title: websiteConfig.title || '',
            navTitle: websiteConfig.navTitle || '',
            favicon: websiteConfig.favicon || '',
          },
          request,
          METHODS
        );
      }

      return jsonResponse(
        {
          ...websiteConfig,
          passwordExpiryDays,
        },
        request,
        METHODS
      );
    }

    // 以下接口在配置了 PASSWORD 时均强制鉴权
    if (auth.hasPassword && !auth.authenticated) {
      return unauthorizedResponse(request, auth.expired);
    }

    // 3. 聚合初始化接口：一次请求拉取全部必要数据，消除启动瀑布流
    if (getConfig === 'bootstrap') {
      const [rawApp, rawSearch, rawWebsite, rawAi] = await Promise.all([
        env.CLOUDNAV_KV.get('app_data'),
        env.CLOUDNAV_KV.get('search_config'),
        env.CLOUDNAV_KV.get('website_config'),
        env.CLOUDNAV_KV.get('ai_config'),
      ]);

      const appData = parseAppData(rawApp);
      const searchConfig = rawSearch ? JSON.parse(rawSearch) : null;
      const websiteConfig = rawWebsite ? JSON.parse(rawWebsite) : null;
      const aiConfig = rawAi ? JSON.parse(rawAi) : null;

      return jsonResponse(
        {
          links: appData.links,
          categories: appData.categories.map(sanitizeCategoryForClient),
          searchConfig,
          websiteConfig: websiteConfig
            ? {
                ...websiteConfig,
                passwordExpiryDays:
                  typeof websiteConfig.passwordExpiryDays === 'number'
                    ? websiteConfig.passwordExpiryDays
                    : 7,
              }
            : { passwordExpiryDays: 7 },
          aiConfig,
        },
        request,
        METHODS
      );
    }

    // 4. AI 配置（已严格鉴权）
    if (getConfig === 'ai') {
      const aiConfig = await env.CLOUDNAV_KV.get('ai_config');
      return jsonResponse(aiConfig ? JSON.parse(aiConfig) : {}, request, METHODS);
    }

    // 5. 搜索配置（已严格鉴权）
    if (getConfig === 'search') {
      const searchConfig = await env.CLOUDNAV_KV.get('search_config');
      return jsonResponse(searchConfig ? JSON.parse(searchConfig) : {}, request, METHODS);
    }

    // 6. 单个图标缓存查询（已鉴权 + 校验域名）
    if (getConfig === 'favicon') {
      const domain = (url.searchParams.get('domain') || '').trim().toLowerCase();
      if (!isValidDomainParam(domain)) {
        return jsonResponse({ error: 'Invalid domain parameter' }, request, METHODS, 400);
      }
      const cachedIcon = await env.CLOUDNAV_KV.get(`favicon:${domain}`);
      return jsonResponse(
        { icon: cachedIcon || null, cached: Boolean(cachedIcon) },
        request,
        METHODS
      );
    }

    // 7. 批量图标缓存查询（消除首页 N 次独立请求）
    if (getConfig === 'favicons') {
      const domainsParam = url.searchParams.get('domains') || '';
      const domains = Array.from(
        new Set(
          domainsParam
            .split(',')
            .map((d) => d.trim().toLowerCase())
            .filter(isValidDomainParam)
        )
      ).slice(0, 100);

      const entries = await Promise.all(
        domains.map(async (domain) => {
          const icon = await env.CLOUDNAV_KV.get(`favicon:${domain}`);
          return icon ? ([domain, icon] as const) : null;
        })
      );

      const icons: Record<string, string> = {};
      for (const entry of entries) {
        if (entry) {
          icons[entry[0]] = entry[1];
        }
      }

      return jsonResponse({ icons }, request, METHODS);
    }

    // 8. 主数据（兼容浏览器扩展和旧客户端，仍严格鉴权且脱敏目录明文密码）
    const appData = parseAppData(await env.CLOUDNAV_KV.get('app_data'));
    return jsonResponse(
      {
        links: appData.links,
        categories: appData.categories.map(sanitizeCategoryForClient),
      },
      request,
      METHODS
    );
  } catch (err) {
    console.error('GET /api/storage error:', err);
    return jsonResponse({ error: 'Failed to fetch data' }, request, METHODS, 500);
  }
};

export const onRequestPost = async (context: { request: Request; env: CloudNavEnv }) => {
  const { request, env } = context;

  try {
    const body = (await request.json()) as Record<string, unknown>;

    // 1. 登出：清理 HttpOnly 会话 Cookie
    if (body.logout === true) {
      return jsonResponse(
        { success: true },
        request,
        METHODS,
        200,
        { 'Set-Cookie': buildClearSessionCookie(request) }
      );
    }

    const serverPassword = env.PASSWORD;

    // 2. 登录 / 密码验证：使用恒定时间比对并下发签名 HttpOnly 会话 Cookie
    if (body.authOnly === true) {
      if (!serverPassword) {
        return jsonResponse(
          { error: 'Server misconfigured: PASSWORD not set' },
          request,
          METHODS,
          500
        );
      }

      const providedPassword =
        request.headers.get('x-auth-password') ||
        (typeof body.password === 'string' ? body.password : '');

      if (!providedPassword) {
        return unauthorizedResponse(request, false);
      }

      const ok = await timingSafeEqualStr(providedPassword, serverPassword);
      if (!ok) {
        return unauthorizedResponse(request, false);
      }

      const expiryDays = await getPasswordExpiryDays(env);
      const token = await createSessionToken(serverPassword, Date.now());
      const cookie = buildSessionCookie(token, request, expiryDays);

      return jsonResponse(
        { success: true, passwordExpiryDays: expiryDays },
        request,
        METHODS,
        200,
        { 'Set-Cookie': cookie }
      );
    }

    // 3. 其余全部写操作及敏感操作均强制要求已配置 PASSWORD 并通过鉴权（Fail-Closed）
    if (!serverPassword) {
      return jsonResponse(
        { error: 'Server misconfigured: PASSWORD not set' },
        request,
        METHODS,
        500
      );
    }

    const auth = await authenticateRequest(request, env);
    if (!auth.authenticated) {
      return unauthorizedResponse(request, auth.expired);
    }

    // 4. 校验目录密码（服务端校验，不在前端暴露明文）
    if (body.action === 'verifyCategoryPassword') {
      const categoryId = typeof body.categoryId === 'string' ? body.categoryId : '';
      const inputPassword = typeof body.password === 'string' ? body.password : '';
      if (!categoryId || !inputPassword) {
        return jsonResponse({ valid: false }, request, METHODS, 400);
      }

      const appData = parseAppData(await env.CLOUDNAV_KV.get('app_data'));
      const cat = appData.categories.find((c) => c.id === categoryId);
      if (!cat) {
        return jsonResponse({ valid: false }, request, METHODS, 404);
      }

      const storedSecret = cat.passwordHash || cat.password;
      if (!storedSecret) {
        return jsonResponse({ valid: true }, request, METHODS);
      }

      const valid = await verifyCategoryPassword(inputPassword, storedSecret);
      return jsonResponse({ valid }, request, METHODS);
    }

    // 5. 保存搜索配置
    if (body.saveConfig === 'search') {
      await env.CLOUDNAV_KV.put('search_config', JSON.stringify(body.config ?? {}));
      return jsonResponse({ success: true }, request, METHODS);
    }

    // 6. 保存图标缓存（现已强制鉴权 + 域名/图标 URL 校验）
    if (body.saveConfig === 'favicon') {
      const domain = typeof body.domain === 'string' ? body.domain.trim().toLowerCase() : '';
      const icon = typeof body.icon === 'string' ? body.icon.trim() : '';

      if (!isValidDomainParam(domain) || !isSafeIconUrl(icon)) {
        return jsonResponse(
          { error: 'Invalid domain or icon URL' },
          request,
          METHODS,
          400
        );
      }

      await env.CLOUDNAV_KV.put(`favicon:${domain}`, icon, {
        expirationTtl: 30 * 24 * 60 * 60,
      });
      return jsonResponse({ success: true }, request, METHODS);
    }

    // 7. 保存 AI 配置
    if (body.saveConfig === 'ai') {
      await env.CLOUDNAV_KV.put('ai_config', JSON.stringify(body.config ?? {}));
      return jsonResponse({ success: true }, request, METHODS);
    }

    // 8. 保存网站配置
    if (body.saveConfig === 'website') {
      const cfg = (body.config ?? {}) as Record<string, unknown>;
      const rawDays = cfg.passwordExpiryDays;
      const passwordExpiryDays =
        typeof rawDays === 'number' && Number.isFinite(rawDays) && rawDays >= 0
          ? Math.floor(rawDays)
          : 7;

      const normalizedConfig = {
        ...cfg,
        passwordExpiryDays,
      };
      await env.CLOUDNAV_KV.put('website_config', JSON.stringify(normalizedConfig));

      const extraHeaders: Record<string, string> = {};
      if (auth.via === 'cookie') {
        const refreshedToken = await createSessionToken(serverPassword, Date.now());
        extraHeaders['Set-Cookie'] = buildSessionCookie(
          refreshedToken,
          request,
          passwordExpiryDays
        );
      }

      return jsonResponse({ success: true }, request, METHODS, 200, extraHeaders);
    }

    // 9. 保存主数据（links + categories），并对目录密码进行加盐哈希与保留合并
    if (!Array.isArray(body.links) || !Array.isArray(body.categories)) {
      return jsonResponse(
        { error: 'Invalid payload: links and categories arrays are required' },
        request,
        METHODS,
        400
      );
    }

    const existingAppData = parseAppData(await env.CLOUDNAV_KV.get('app_data'));
    const existingCatMap = new Map<string, Category>(
      existingAppData.categories.map((c) => [c.id, c])
    );

    const processedCategories: Category[] = await Promise.all(
      (body.categories as Category[]).map(async (incoming) => {
        const { password, clearPassword, passwordHash, hasPassword, ...base } = incoming;
        const prev = existingCatMap.get(incoming.id);

        if (clearPassword) {
          return { ...base, hasPassword: false };
        }

        if (typeof password === 'string' && password.trim()) {
          const hashed = await hashCategoryPassword(password.trim());
          return { ...base, passwordHash: hashed, hasPassword: true };
        }

        if (typeof passwordHash === 'string' && isHashedCategoryPassword(passwordHash)) {
          return { ...base, passwordHash, hasPassword: true };
        }

        if (hasPassword && prev) {
          if (prev.passwordHash && isHashedCategoryPassword(prev.passwordHash)) {
            return { ...base, passwordHash: prev.passwordHash, hasPassword: true };
          }
          if (prev.password) {
            const migratedHash = await hashCategoryPassword(prev.password);
            return { ...base, passwordHash: migratedHash, hasPassword: true };
          }
        }

        return { ...base };
      })
    );

    await env.CLOUDNAV_KV.put(
      'app_data',
      JSON.stringify({
        links: body.links,
        categories: processedCategories,
      })
    );

    return jsonResponse(
      {
        success: true,
        categories: processedCategories.map(sanitizeCategoryForClient),
      },
      request,
      METHODS
    );
  } catch (err) {
    console.error('POST /api/storage error:', err);
    return jsonResponse({ error: 'Failed to save data' }, request, METHODS, 500);
  }
};
