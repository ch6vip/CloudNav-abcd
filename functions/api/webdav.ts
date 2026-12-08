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

export const onRequestOptions = async ({ request }: { request: Request }) =>
  new Response(null, { status: 204, headers: buildCorsHeaders(request, METHODS) });

export const onRequestPost = async ({ request, env }: { request: Request; env: CloudNavEnv }) => {
  if (!env.PASSWORD) return jsonResponse({ error: 'Server misconfigured: PASSWORD not set' }, request, METHODS, 500);
  if (!(await authenticateRequest(request, env)).authenticated) return jsonResponse({ error: 'Unauthorized' }, request, METHODS, 401);

  try {
    const { operation, config, payload, filename } = (await request.json()) as {
      operation?: string;
      config?: { url?: string; username?: string; password?: string };
      payload?: unknown;
      filename?: string;
    };

    if (!config?.url?.trim() || !config.username || !config.password) {
      return jsonResponse({ error: 'Missing WebDAV configuration' }, request, METHODS, 400);
    }

    const urlCheck = validateExternalProxyUrl(config.url);
    if (!urlCheck.ok) return jsonResponse({ error: urlCheck.error }, request, METHODS, 400);

    const safeName = sanitizeBackupFilename(filename);
    if (!safeName) return jsonResponse({ error: 'Invalid backup filename' }, request, METHODS, 400);

    const baseUrl = urlCheck.url.toString().replace(/\/?$/, '/');
    const headers: Record<string, string> = {
      Authorization: encodeBasicAuth(config.username, config.password),
      'User-Agent': 'CloudNav/2.0',
    };

    let fetchUrl = baseUrl;
    let method = 'PROPFIND';
    let body: string | undefined;

    if (operation === 'check') {
      headers['Depth'] = '0';
    } else if (operation === 'upload') {
      fetchUrl = `${baseUrl}${safeName}`;
      method = 'PUT';
      headers['Content-Type'] = 'application/json';
      body = JSON.stringify(payload);
    } else if (operation === 'download') {
      fetchUrl = `${baseUrl}${safeName}`;
      method = 'GET';
    } else {
      return jsonResponse({ error: 'Invalid operation' }, request, METHODS, 400);
    }

    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 15_000);
    let res: Response;
    try {
      res = await fetch(fetchUrl, { method, headers, body, redirect: 'error', signal: ctrl.signal });
    } finally {
      clearTimeout(timer);
    }

    if (operation === 'download') {
      if (!res.ok) {
        return jsonResponse(
          { error: res.status === 404 ? 'Backup file not found' : `WebDAV Error: ${res.status}` },
          request,
          METHODS,
          res.status >= 400 && res.status < 600 ? res.status : 502
        );
      }
      return jsonResponse(await res.json(), request, METHODS);
    }

    return jsonResponse({ success: res.ok || res.status === 207, status: res.status }, request, METHODS);
  } catch (err) {
    const timeout = err instanceof Error && err.name === 'AbortError';
    return jsonResponse({ error: timeout ? 'WebDAV 请求超时' : 'WebDAV 请求失败' }, request, METHODS, timeout ? 504 : 502);
  }
};
