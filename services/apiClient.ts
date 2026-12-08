import { AIConfig, Category, LinkItem, SearchConfig, SiteSettings } from '../types';

export interface AuthCheckResponse {
  hasPassword: boolean;
  requiresAuth: boolean;
  authenticated: boolean;
  expired?: boolean;
}

export interface BootstrapResponse {
  links: LinkItem[];
  categories: Category[];
  searchConfig: SearchConfig | null;
  websiteConfig: Partial<SiteSettings> | null;
  aiConfig: AIConfig | null;
}

export interface ApiResult<T = unknown> {
  ok: boolean;
  status: number;
  data?: T;
  error?: string;
  expired?: boolean;
}

const requestJson = async <T>(
  url: string,
  init: RequestInit = {}
): Promise<ApiResult<T>> => {
  try {
    const res = await fetch(url, {
      credentials: 'same-origin',
      ...init,
    });
    const contentType = res.headers.get('content-type') || '';
    const payload = contentType.includes('application/json')
      ? ((await res.json()) as Record<string, unknown>)
      : undefined;

    if (!res.ok) {
      const errorMsg =
        (payload && typeof payload.error === 'string' && payload.error) ||
        res.statusText ||
        `HTTP ${res.status}`;
      const expired =
        res.status === 401 &&
        Boolean(
          (payload && payload.code === 'SESSION_EXPIRED') ||
            errorMsg.includes('过期')
        );
      return {
        ok: false,
        status: res.status,
        error: errorMsg,
        expired,
      };
    }

    return {
      ok: true,
      status: res.status,
      data: payload as T,
    };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      error: err instanceof Error ? err.message : '网络请求失败',
    };
  }
};

export const checkAuthStatus = () =>
  requestJson<AuthCheckResponse>('/api/storage?checkAuth=true');

export const fetchPublicWebsiteConfig = () =>
  requestJson<Partial<SiteSettings>>('/api/storage?getConfig=website');

export const fetchBootstrapData = () =>
  requestJson<BootstrapResponse>('/api/storage?getConfig=bootstrap');

export const loginWithPassword = (password: string) =>
  requestJson<{ success: boolean; passwordExpiryDays?: number }>('/api/storage', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-auth-password': password,
    },
    body: JSON.stringify({ authOnly: true }),
  });

export const verifyAdminPassword = (password: string) =>
  requestJson<{ success: boolean }>('/api/storage', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-auth-password': password,
    },
    body: JSON.stringify({ authOnly: true }),
  });

export const logoutSession = () =>
  requestJson<{ success: boolean }>('/api/storage', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ logout: true }),
  });

export const saveAppData = (links: LinkItem[], categories: Category[]) =>
  requestJson<{ success: boolean; categories?: Category[] }>('/api/storage', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ links, categories }),
  });

export const saveSearchConfigRemote = (config: SearchConfig) =>
  requestJson<{ success: boolean }>('/api/storage', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ saveConfig: 'search', config }),
  });

export const saveAIConfigRemote = (config: AIConfig) =>
  requestJson<{ success: boolean }>('/api/storage', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ saveConfig: 'ai', config }),
  });

export const saveWebsiteConfigRemote = (config: SiteSettings) =>
  requestJson<{ success: boolean }>('/api/storage', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ saveConfig: 'website', config }),
  });

export const verifyCategoryPasswordRemote = (categoryId: string, password: string) =>
  requestJson<{ valid: boolean }>('/api/storage', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      action: 'verifyCategoryPassword',
      categoryId,
      password,
    }),
  });

export const fetchCachedFavicon = (domain: string, signal?: AbortSignal) =>
  requestJson<{ icon: string | null; cached: boolean }>(
    `/api/storage?getConfig=favicon&domain=${encodeURIComponent(domain)}`,
    { signal }
  );

export const fetchBatchCachedFavicons = (domains: string[]) =>
  requestJson<{ icons: Record<string, string> }>(
    `/api/storage?getConfig=favicons&domains=${encodeURIComponent(domains.join(','))}`
  );

export const cacheFaviconRemote = (domain: string, icon: string) =>
  requestJson<{ success: boolean }>('/api/storage', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ saveConfig: 'favicon', domain, icon }),
  });
