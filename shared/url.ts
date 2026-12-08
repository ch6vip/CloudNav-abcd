/**
 * 生成全局唯一 ID，优先使用 Web Crypto API
 */
export const generateId = (): string => {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
};

/**
 * 规范化 URL：无协议前缀时默认补全 https://，并校验只允许 http/https
 */
export const normalizeHttpUrl = (raw: string): string | null => {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  // 拒绝明显危险的协议，避免误补 https://javascript:...
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed) && !/^https?:\/\//i.test(trimmed)) {
    return null;
  }

  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    if (!parsed.hostname) return null;
    return parsed.toString();
  } catch {
    return null;
  }
};

/**
 * 判断 URL 是否为安全的 http/https 链接
 */
export const isSafeHttpUrl = (raw: string): boolean => {
  if (!raw || typeof raw !== 'string') return false;
  try {
    const parsed = new URL(raw.trim());
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
};

/**
 * 判断图标 URL 是否安全（允许 http/https 或 data:image/*）
 */
export const isSafeIconUrl = (raw: string): boolean => {
  if (!raw || typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (trimmed.startsWith('data:image/')) {
    return trimmed.length <= 65536;
  }
  return isSafeHttpUrl(trimmed);
};

/**
 * 安全提取主机名（不抛异常）
 */
export const getSafeHostname = (raw: string): string | null => {
  const normalized = normalizeHttpUrl(raw);
  if (!normalized) return null;
  try {
    return new URL(normalized).hostname;
  } catch {
    return null;
  }
};

/**
 * 判断域名是否看起来像完整的公网域名或 IP（用于自动抓取图标时避免输入中途频繁触发）
 */
export const isFetchableHostname = (hostname: string | null): hostname is string => {
  if (!hostname) return false;
  if (hostname === 'localhost') return true;
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(hostname)) return true;
  // 至少包含一个点，且顶级域长度 >= 2
  const parts = hostname.split('.');
  return parts.length >= 2 && parts.every((p) => p.length > 0) && parts[parts.length - 1].length >= 2;
};

/**
 * 统一的默认 Favicon 服务 URL
 */
export const buildFaviconUrl = (domainOrUrl: string): string => {
  const hostname = getSafeHostname(domainOrUrl) || domainOrUrl.trim();
  return `https://t3.gstatic.cn/faviconV2?client=SOCIAL&type=FAVICON&fallback_opts=TYPE,SIZE,URL&size=128&url=${encodeURIComponent(`https://${hostname}`)}`;
};

/**
 * 规范化 URL 用于去重比较
 */
export const normalizeUrlForDedup = (raw: string): string => {
  return raw.trim().replace(/\/+$/, '').toLowerCase();
};

/**
 * 转义 HTML 特殊字符，防止 XSS / 属性注入
 */
export const escapeHtml = (unsafe: string): string => {
  return String(unsafe)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
};

/**
 * 校验外部搜索模板 URL（必须是 http/https 且包含 {query}）
 */
export const isValidSearchTemplateUrl = (raw: string): boolean => {
  const trimmed = raw.trim();
  if (!trimmed.includes('{query}')) return false;
  const sample = trimmed.replaceAll('{query}', 'test');
  return isSafeHttpUrl(sample);
};
