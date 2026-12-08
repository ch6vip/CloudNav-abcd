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
const SESSION_TOKEN_PREFIX = 'v1';

const encoder = new TextEncoder();

const bytesToHex = (bytes: Uint8Array): string =>
  Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');

const constantTimeEqualBytes = (a: Uint8Array, b: Uint8Array): boolean => {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
};

/**
 * 恒定时间字符串比对（通过先求 SHA-256 避免长度时序泄露）
 */
export const timingSafeEqualStr = async (a: string, b: string): Promise<boolean> => {
  const [hashA, hashB] = await Promise.all([
    crypto.subtle.digest('SHA-256', encoder.encode(a)),
    crypto.subtle.digest('SHA-256', encoder.encode(b)),
  ]);
  return constantTimeEqualBytes(new Uint8Array(hashA), new Uint8Array(hashB));
};

const importHmacKey = async (secret: string): Promise<CryptoKey> => {
  return crypto.subtle.importKey(
    'raw',
    encoder.encode(`cloudnav-session-key:${secret}`),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
};

export const createSessionToken = async (
  serverPassword: string,
  issuedAt: number = Date.now()
): Promise<string> => {
  const key = await importHmacKey(serverPassword);
  const payload = `${SESSION_TOKEN_PREFIX}.${issuedAt}`;
  const sig = await crypto.subtle.sign('HMAC', key, encoder.encode(payload));
  return `${payload}.${bytesToHex(new Uint8Array(sig))}`;
};

export const verifySessionToken = async (
  token: string,
  serverPassword: string,
  passwordExpiryDays: number
): Promise<{ valid: boolean; expired: boolean }> => {
  const parts = token.split('.');
  if (parts.length !== 3 || parts[0] !== SESSION_TOKEN_PREFIX) {
    return { valid: false, expired: false };
  }
  const issuedAt = Number(parts[1]);
  if (!Number.isFinite(issuedAt) || issuedAt <= 0) {
    return { valid: false, expired: false };
  }

  const expectedToken = await createSessionToken(serverPassword, issuedAt);
  const signatureOk = await timingSafeEqualStr(token, expectedToken);
  if (!signatureOk) {
    return { valid: false, expired: false };
  }

  if (passwordExpiryDays > 0) {
    const expiryMs = passwordExpiryDays * 24 * 60 * 60 * 1000;
    if (Date.now() - issuedAt > expiryMs) {
      return { valid: false, expired: true };
    }
  }

  return { valid: true, expired: false };
};

export const parseCookie = (request: Request, name: string): string | null => {
  const cookieHeader = request.headers.get('Cookie');
  if (!cookieHeader) return null;
  const cookies = cookieHeader.split(';');
  for (const part of cookies) {
    const eqIndex = part.indexOf('=');
    if (eqIndex === -1) continue;
    const key = part.slice(0, eqIndex).trim();
    if (key === name) {
      return decodeURIComponent(part.slice(eqIndex + 1).trim());
    }
  }
  return null;
};

export const buildSessionCookie = (
  token: string,
  request: Request,
  passwordExpiryDays: number
): string => {
  const isHttps = new URL(request.url).protocol === 'https:';
  const maxAge = passwordExpiryDays > 0 ? Math.floor(passwordExpiryDays * 24 * 60 * 60) : 315_360_000;
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${maxAge}`,
  ];
  if (isHttps) {
    parts.push('Secure');
  }
  return parts.join('; ');
};

export const buildClearSessionCookie = (request: Request): string => {
  const isHttps = new URL(request.url).protocol === 'https:';
  const parts = [
    `${SESSION_COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    'Max-Age=0',
  ];
  if (isHttps) {
    parts.push('Secure');
  }
  return parts.join('; ');
};

export const getPasswordExpiryDays = async (env: CloudNavEnv): Promise<number> => {
  try {
    const raw = await env.CLOUDNAV_KV.get('website_config');
    if (!raw) return 7;
    const parsed = JSON.parse(raw) as { passwordExpiryDays?: unknown };
    if (
      typeof parsed.passwordExpiryDays === 'number' &&
      Number.isFinite(parsed.passwordExpiryDays) &&
      parsed.passwordExpiryDays >= 0
    ) {
      return parsed.passwordExpiryDays;
    }
  } catch {
    // fallback to default
  }
  return 7;
};

export interface AuthResult {
  authenticated: boolean;
  expired: boolean;
  hasPassword: boolean;
  via: 'none' | 'header' | 'cookie' | 'no-password';
}

/**
 * 统一鉴权：优先兼容浏览器扩展的 x-auth-password 头，其次校验 HttpOnly 签名会话 Cookie
 */
export const authenticateRequest = async (
  request: Request,
  env: CloudNavEnv
): Promise<AuthResult> => {
  const serverPassword = env.PASSWORD;
  if (!serverPassword) {
    return { authenticated: false, expired: false, hasPassword: false, via: 'no-password' };
  }

  const headerPassword = request.headers.get('x-auth-password');
  if (headerPassword) {
    const ok = await timingSafeEqualStr(headerPassword, serverPassword);
    if (ok) {
      return { authenticated: true, expired: false, hasPassword: true, via: 'header' };
    }
    return { authenticated: false, expired: false, hasPassword: true, via: 'none' };
  }

  const cookieToken = parseCookie(request, SESSION_COOKIE_NAME);
  if (cookieToken) {
    const expiryDays = await getPasswordExpiryDays(env);
    const verified = await verifySessionToken(cookieToken, serverPassword, expiryDays);
    if (verified.valid) {
      return { authenticated: true, expired: false, hasPassword: true, via: 'cookie' };
    }
    return { authenticated: false, expired: verified.expired, hasPassword: true, via: 'none' };
  }

  return { authenticated: false, expired: false, hasPassword: true, via: 'none' };
};

/**
 * 收敛 CORS：仅允许同源及浏览器扩展来源，阻止任意第三方站点跨域读取敏感接口
 */
export const buildCorsHeaders = (request: Request, methods: string): Record<string, string> => {
  const origin = request.headers.get('Origin');
  const requestOrigin = new URL(request.url).origin;
  const headers: Record<string, string> = {
    'Access-Control-Allow-Methods': methods,
    'Access-Control-Allow-Headers': 'Content-Type, x-auth-password',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };

  if (
    origin &&
    (origin === requestOrigin ||
      origin.startsWith('chrome-extension://') ||
      origin.startsWith('moz-extension://') ||
      origin.startsWith('safari-web-extension://'))
  ) {
    headers['Access-Control-Allow-Origin'] = origin;
    headers['Access-Control-Allow-Credentials'] = 'true';
  }

  return headers;
};

export const jsonResponse = (
  body: unknown,
  request: Request,
  methods: string,
  status: number = 200,
  extraHeaders: Record<string, string> = {}
): Response => {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...buildCorsHeaders(request, methods),
      ...extraHeaders,
    },
  });
};

/**
 * UTF-8 安全的 Basic Auth 编码，避免 btoa 对非 Latin-1 字符抛错
 */
export const encodeBasicAuth = (username: string, password: string): string => {
  const bytes = encoder.encode(`${username}:${password}`);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return `Basic ${btoa(binary)}`;
};

const isPrivateOrReservedHost = (hostname: string): boolean => {
  const lower = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (
    lower === 'localhost' ||
    lower.endsWith('.localhost') ||
    lower.endsWith('.local') ||
    lower.endsWith('.internal') ||
    lower === 'metadata.google.internal'
  ) {
    return true;
  }

  // IPv4 校验
  const ipv4Match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(lower);
  if (ipv4Match) {
    const [a, b] = [Number(ipv4Match[1]), Number(ipv4Match[2])];
    if (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 100 && b >= 64 && b <= 127) ||
      a >= 224
    ) {
      return true;
    }
  }

  // IPv6 回环、链路本地、私网与映射 IPv4
  if (lower.includes(':')) {
    if (
      lower === '::1' ||
      lower === '::' ||
      lower.startsWith('fe80:') ||
      lower.startsWith('fc') ||
      lower.startsWith('fd') ||
      lower.startsWith('::ffff:')
    ) {
      return true;
    }
  }

  return false;
};

/**
 * SSRF 防护：校验外部代理目标 URL，要求 https 且禁止内网/环回/云元数据地址
 */
export const validateExternalProxyUrl = (
  rawUrl: string
): { ok: true; url: URL } | { ok: false; error: string } => {
  if (!rawUrl || typeof rawUrl !== 'string') {
    return { ok: false, error: 'URL 不能为空' };
  }
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return { ok: false, error: 'URL 格式无效' };
  }

  if (parsed.protocol !== 'https:') {
    return { ok: false, error: '出于安全考虑，仅允许使用 HTTPS 协议地址' };
  }
  if (parsed.username || parsed.password) {
    return { ok: false, error: 'URL 不允许内嵌凭据' };
  }
  if (isPrivateOrReservedHost(parsed.hostname)) {
    return { ok: false, error: '禁止访问内网、本地回环或保留地址' };
  }

  return { ok: true, url: parsed };
};

export const sanitizeBackupFilename = (raw?: string): string | null => {
  const candidate = (raw || 'cloudnav_backup.json').trim();
  if (candidate.length === 0 || candidate.length > 128) return null;
  if (candidate.includes('..') || !/^[a-zA-Z0-9._-]+$/.test(candidate)) {
    return null;
  }
  return candidate;
};

export const isValidDomainParam = (domain: string): boolean => {
  if (!domain || domain.length > 253) return false;
  return /^[a-zA-Z0-9.-]+$/.test(domain) && !domain.includes('..');
};
