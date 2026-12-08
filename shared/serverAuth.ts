export interface KVNamespaceLike {
  get(key: string): Promise<string | null>;
  put(key: string, value: string, options?: { expirationTtl?: number }): Promise<void>;
  delete?(key: string): Promise<void>;
}

export interface CloudNavEnv {
  CLOUDNAV_KV: KVNamespaceLike;
  PASSWORD?: string;
}

export const SESSION_COOKIE_NAME = 'cloudnav_session';
const enc = new TextEncoder();
const toHex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');

export const timingSafeEqualStr = async (a: string, b: string): Promise<boolean> => {
  const [ha, hb] = await Promise.all([
    crypto.subtle.digest('SHA-256', enc.encode(a)),
    crypto.subtle.digest('SHA-256', enc.encode(b)),
  ]);
  const [ba, bb] = [new Uint8Array(ha), new Uint8Array(hb)];
  let diff = 0;
  for (let i = 0; i < ba.length; i++) diff |= ba[i] ^ bb[i];
  return diff === 0;
};

export const createSessionToken = async (secret: string, iat = Date.now()): Promise<string> => {
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(`cloudnav-session-key:${secret}`),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const payload = `v1.${iat}`;
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(payload));
  return `${payload}.${toHex(new Uint8Array(sig))}`;
};

export const verifySessionToken = async (token: string, secret: string, expiryDays: number) => {
  const parts = token.split('.');
  const iat = Number(parts[1]);
  if (parts.length !== 3 || parts[0] !== 'v1' || !Number.isFinite(iat) || iat <= 0) {
    return { valid: false, expired: false };
  }
  if (!(await timingSafeEqualStr(token, await createSessionToken(secret, iat)))) {
    return { valid: false, expired: false };
  }
  if (expiryDays > 0 && Date.now() - iat > expiryDays * 86_400_000) {
    return { valid: false, expired: true };
  }
  return { valid: true, expired: false };
};

const readCookie = (req: Request, name: string): string | null => {
  for (const part of (req.headers.get('Cookie') || '').split(';')) {
    const idx = part.indexOf('=');
    if (idx > -1 && part.slice(0, idx).trim() === name) return decodeURIComponent(part.slice(idx + 1).trim());
  }
  return null;
};

const cookieAttrs = (req: Request, maxAge: number) =>
  `Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${new URL(req.url).protocol === 'https:' ? '; Secure' : ''}`;

export const buildSessionCookie = (token: string, req: Request, expiryDays: number) =>
  `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; ${cookieAttrs(req, expiryDays > 0 ? Math.floor(expiryDays * 86_400) : 315_360_000)}`;

export const buildClearSessionCookie = (req: Request) =>
  `${SESSION_COOKIE_NAME}=; ${cookieAttrs(req, 0)}`;

export const getPasswordExpiryDays = async (env: CloudNavEnv): Promise<number> => {
  try {
    const parsed = JSON.parse((await env.CLOUDNAV_KV.get('website_config')) || '{}') as { passwordExpiryDays?: unknown };
    if (typeof parsed.passwordExpiryDays === 'number' && Number.isFinite(parsed.passwordExpiryDays) && parsed.passwordExpiryDays >= 0) {
      return parsed.passwordExpiryDays;
    }
  } catch { /* default */ }
  return 7;
};

export interface AuthResult {
  authenticated: boolean;
  expired: boolean;
  hasPassword: boolean;
  via: 'none' | 'header' | 'cookie' | 'no-password';
}

export const authenticateRequest = async (req: Request, env: CloudNavEnv): Promise<AuthResult> => {
  const pwd = env.PASSWORD;
  if (!pwd) return { authenticated: false, expired: false, hasPassword: false, via: 'no-password' };
  const hdr = req.headers.get('x-auth-password');
  if (hdr) {
    const ok = await timingSafeEqualStr(hdr, pwd);
    return { authenticated: ok, expired: false, hasPassword: true, via: ok ? 'header' : 'none' };
  }
  const token = readCookie(req, SESSION_COOKIE_NAME);
  if (token) {
    const v = await verifySessionToken(token, pwd, await getPasswordExpiryDays(env));
    return { authenticated: v.valid, expired: v.expired, hasPassword: true, via: v.valid ? 'cookie' : 'none' };
  }
  return { authenticated: false, expired: false, hasPassword: true, via: 'none' };
};

export const buildCorsHeaders = (req: Request, methods: string): Record<string, string> => {
  const origin = req.headers.get('Origin');
  const headers: Record<string, string> = {
    'Access-Control-Allow-Methods': methods,
    'Access-Control-Allow-Headers': 'Content-Type, x-auth-password',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
  if (
    origin &&
    (origin === new URL(req.url).origin ||
      /^(chrome|moz|safari-web)-extension:\/\//.test(origin))
  ) {
    headers['Access-Control-Allow-Origin'] = origin;
    headers['Access-Control-Allow-Credentials'] = 'true';
  }
  return headers;
};

export const jsonResponse = (
  body: unknown,
  req: Request,
  methods: string,
  status = 200,
  extra: Record<string, string> = {}
) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', ...buildCorsHeaders(req, methods), ...extra },
  });

export const encodeBasicAuth = (user: string, pass: string): string => {
  const bytes = enc.encode(`${user}:${pass}`);
  return `Basic ${btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join(''))}`;
};

const isPrivateHost = (host: string): boolean => {
  const h = host.toLowerCase().replace(/^\[|\]$/g, '');
  if (['localhost', 'metadata.google.internal'].includes(h) || /\.(localhost|local|internal)$/.test(h)) return true;
  const v4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(h);
  if (v4) {
    const [a, b] = [Number(v4[1]), Number(v4[2])];
    return a === 0 || a === 10 || a === 127 || a >= 224 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127);
  }
  return h.includes(':') && (h === '::1' || h === '::' || /^(fe80:|fc|fd|::ffff:)/.test(h));
};

export const validateExternalProxyUrl = (
  rawUrl: string
): { ok: true; url: URL } | { ok: false; error: string } => {
  try {
    const url = new URL((rawUrl || '').trim());
    if (url.protocol !== 'https:') return { ok: false, error: '仅允许使用 HTTPS 协议地址' };
    if (url.username || url.password) return { ok: false, error: 'URL 不允许内嵌凭据' };
    if (isPrivateHost(url.hostname)) return { ok: false, error: '禁止访问内网、本地回环或保留地址' };
    return { ok: true, url };
  } catch {
    return { ok: false, error: 'URL 格式无效' };
  }
};

export const sanitizeBackupFilename = (raw?: string): string | null => {
  const name = (raw || 'cloudnav_backup.json').trim();
  return name.length > 0 && name.length <= 128 && !name.includes('..') && /^[a-zA-Z0-9._-]+$/.test(name) ? name : null;
};

export const isValidDomainParam = (d: string): boolean =>
  Boolean(d && d.length <= 253 && /^[a-zA-Z0-9.-]+$/.test(d) && !d.includes('..'));
