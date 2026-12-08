export const generateId = (): string =>
  typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

export const normalizeHttpUrl = (raw: string): string | null => {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed) && !/^https?:\/\//i.test(trimmed)) return null;
  try {
    const u = new URL(/^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`);
    return (u.protocol === 'http:' || u.protocol === 'https:') && u.hostname ? u.toString() : null;
  } catch {
    return null;
  }
};

export const isSafeHttpUrl = (raw: string): boolean => {
  try {
    const u = new URL((raw || '').trim());
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch {
    return false;
  }
};

export const isSafeIconUrl = (raw: string): boolean => {
  const t = (raw || '').trim();
  return t.startsWith('data:image/') ? t.length <= 65536 : isSafeHttpUrl(t);
};

export const getSafeHostname = (raw: string): string | null => {
  const normalized = normalizeHttpUrl(raw);
  if (!normalized) return null;
  try {
    return new URL(normalized).hostname;
  } catch {
    return null;
  }
};

export const isFetchableHostname = (host: string | null): host is string => {
  if (!host) return false;
  if (host === 'localhost' || /^\d{1,3}(\.\d{1,3}){3}$/.test(host)) return true;
  const parts = host.split('.');
  return parts.length >= 2 && parts.every(Boolean) && parts[parts.length - 1].length >= 2;
};

export const buildFaviconUrl = (domainOrUrl: string): string => {
  const host = getSafeHostname(domainOrUrl) || domainOrUrl.trim();
  return `https://t3.gstatic.cn/faviconV2?client=SOCIAL&type=FAVICON&fallback_opts=TYPE,SIZE,URL&size=128&url=${encodeURIComponent(`https://${host}`)}`;
};

export const normalizeUrlForDedup = (raw: string): string =>
  raw.trim().replace(/\/+$/, '').toLowerCase();

export const escapeHtml = (unsafe: string): string =>
  String(unsafe)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');

export const isValidSearchTemplateUrl = (raw: string): boolean => {
  const t = raw.trim();
  return t.includes('{query}') && isSafeHttpUrl(t.replaceAll('{query}', 'test'));
};

const AVATAR_GRADIENTS = [
  'from-blue-500 to-indigo-600',
  'from-violet-500 to-purple-600',
  'from-cyan-500 to-blue-600',
  'from-emerald-500 to-teal-600',
  'from-amber-500 to-orange-600',
  'from-rose-500 to-pink-600',
];

export const getAvatarGradient = (seed: string): string => {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) hash = (hash * 31 + seed.charCodeAt(i)) | 0;
  return AVATAR_GRADIENTS[Math.abs(hash) % AVATAR_GRADIENTS.length];
};
