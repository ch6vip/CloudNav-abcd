import {
  authenticateRequest,
  buildCorsHeaders,
  CloudNavEnv,
  encodeBasicAuth,
  jsonResponse,
  sanitizeBackupFilename,
  validateExternalProxyUrl,
} from '../../shared/serverAuth';

const METHODS = 'POST, OPTIONS';
const WEBDAV_TIMEOUT_MS = 15_000;

export const onRequestOptions = async (context: { request: Request }) => {
  return new Response(null, {
    status: 204,
    headers: buildCorsHeaders(context.request, METHODS),
  });
};

export const onRequestPost = async (context: { request: Request; env: CloudNavEnv }) => {
  const { request, env } = context;

  // 强制鉴权，防止成为开放式匿名 SSRF 代理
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
    const body = (await request.json()) as {
      operation?: unknown;
      config?: { url?: unknown; username?: unknown; password?: unknown };
      payload?: unknown;
      filename?: unknown;
    };

    const { operation, config, payload, filename } = body;

    if (
      !config ||
      typeof config.url !== 'string' ||
      typeof config.username !== 'string' ||
      typeof config.password !== 'string' ||
      !config.url.trim() ||
      !config.username ||
      !config.password
    ) {
      return jsonResponse({ error: 'Missing WebDAV configuration' }, request, METHODS, 400);
    }

    const urlCheck = validateExternalProxyUrl(config.url);
    if (!urlCheck.ok) {
      return jsonResponse({ error: urlCheck.error }, request, METHODS, 400);
    }

    const safeFilename = sanitizeBackupFilename(
      typeof filename === 'string' ? filename : undefined
    );
    if (!safeFilename) {
      return jsonResponse({ error: 'Invalid backup filename' }, request, METHODS, 400);
    }

    let baseUrl = urlCheck.url.toString();
    if (!baseUrl.endsWith('/')) baseUrl += '/';
    const fileUrl = `${baseUrl}${safeFilename}`;

    const authHeader = encodeBasicAuth(config.username, config.password);
    const headers: Record<string, string> = {
      Authorization: authHeader,
      'User-Agent': 'CloudNav/1.8',
    };

    let fetchUrl = baseUrl;
    let method = 'PROPFIND';
    let requestBody: string | undefined;

    if (operation === 'check') {
      fetchUrl = baseUrl;
      method = 'PROPFIND';
      headers['Depth'] = '0';
    } else if (operation === 'upload') {
      fetchUrl = fileUrl;
      method = 'PUT';
      headers['Content-Type'] = 'application/json';
      requestBody = JSON.stringify(payload);
    } else if (operation === 'download') {
      fetchUrl = fileUrl;
      method = 'GET';
    } else {
      return jsonResponse({ error: 'Invalid operation' }, request, METHODS, 400);
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), WEBDAV_TIMEOUT_MS);

    let response: Response;
    try {
      response = await fetch(fetchUrl, {
        method,
        headers,
        body: requestBody,
        redirect: 'error',
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timer);
    }

    if (operation === 'download') {
      if (!response.ok) {
        if (response.status === 404) {
          return jsonResponse({ error: 'Backup file not found' }, request, METHODS, 404);
        }
        return jsonResponse(
          { error: `WebDAV Error: ${response.status}` },
          request,
          METHODS,
          response.status >= 400 && response.status < 600 ? response.status : 502
        );
      }
      const data = await response.json();
      return jsonResponse(data, request, METHODS);
    }

    const success = response.ok || response.status === 207;
    return jsonResponse({ success, status: response.status }, request, METHODS);
  } catch (err) {
    const isTimeout = err instanceof Error && err.name === 'AbortError';
    return jsonResponse(
      { error: isTimeout ? 'WebDAV 请求超时' : 'WebDAV 请求失败' },
      request,
      METHODS,
      isTimeout ? 504 : 502
    );
  }
};
