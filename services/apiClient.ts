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

const requestJson = async <T>(url: string, init: RequestInit = {}): Promise<ApiResult<T>> => {
  try {
    const res = await fetch(url, { credentials: 'same-origin', ...init });
    const payload = (res.headers.get('content-type') || '').includes('application/json')
      ? ((await res.json()) as Record<string, unknown>)
      : undefined;
    if (!res.ok) {
      const error = (typeof payload?.error === 'string' && payload.error) || res.statusText || `HTTP ${res.status}`;
      const expired = res.status === 401 && (payload?.code === 'SESSION_EXPIRED' || error.includes('过期'));
      return { ok: false, status: res.status, error, expired };
    }
    return { ok: true, status: res.status, data: payload as T };
  } catch (err) {
    return { ok: false, status: 0, error: err instanceof Error ? err.message : '网络请求失败' };
  }
};

const postStorage = <T>(body: Record<string, unknown>, extraHeaders?: Record<string, string>) =>
  requestJson<T>('/api/storage', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...extraHeaders },
    body: JSON.stringify(body),
  });

export const checkAuthStatus = () => requestJson<AuthCheckResponse>('/api/storage?checkAuth=true');
export const fetchPublicWebsiteConfig = () => requestJson<Partial<SiteSettings>>('/api/storage?getConfig=website');
export const fetchBootstrapData = () => requestJson<BootstrapResponse>('/api/storage?getConfig=bootstrap');
export const loginWithPassword = (pwd: string) =>
  postStorage<{ success: boolean; passwordExpiryDays?: number }>({ authOnly: true }, { 'x-auth-password': pwd });
export const verifyAdminPassword = (pwd: string) =>
  postStorage<{ success: boolean }>({ authOnly: true }, { 'x-auth-password': pwd });
export const logoutSession = () => postStorage<{ success: boolean }>({ logout: true });
export const saveAppData = (links: LinkItem[], categories: Category[]) =>
  postStorage<{ success: boolean; categories?: Category[] }>({ links, categories });
export const saveSearchConfigRemote = (config: SearchConfig) => postStorage({ saveConfig: 'search', config });
export const saveAIConfigRemote = (config: AIConfig) => postStorage({ saveConfig: 'ai', config });
export const saveWebsiteConfigRemote = (config: SiteSettings) => postStorage({ saveConfig: 'website', config });
export const verifyCategoryPasswordRemote = (categoryId: string, password: string) =>
  postStorage<{ valid: boolean }>({ action: 'verifyCategoryPassword', categoryId, password });
export const fetchCachedFavicon = (domain: string, signal?: AbortSignal) =>
  requestJson<{ icon: string | null; cached: boolean }>(`/api/storage?getConfig=favicon&domain=${encodeURIComponent(domain)}`, { signal });
export const fetchBatchCachedFavicons = (domains: string[]) =>
  requestJson<{ icons: Record<string, string> }>(`/api/storage?getConfig=favicons&domains=${encodeURIComponent(domains.join(','))}`);
export const cacheFaviconRemote = (domain: string, icon: string) => postStorage({ saveConfig: 'favicon', domain, icon });
