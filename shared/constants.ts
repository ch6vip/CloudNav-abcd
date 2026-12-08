import { AIConfig, ExternalSearchSource, SiteSettings } from '../types';

export const APP_VERSION = 'v2.0';
export const GITHUB_REPO_URL = 'https://github.com/aabacada/CloudNav-abcd';

export const STORAGE_KEYS = {
  DATA_CACHE: 'cloudnav_data_cache',
  LEGACY_AUTH_TOKEN: 'cloudnav_auth_token',
  LEGACY_LAST_LOGIN: 'lastLoginTime',
  WEBDAV_CONFIG: 'cloudnav_webdav_config',
  AI_CONFIG: 'cloudnav_ai_config',
  SITE_SETTINGS: 'cloudnav_site_settings',
  THEME: 'theme',
} as const;

export const DEFAULT_SITE_SETTINGS: SiteSettings = {
  title: 'CloudNav - 我的导航',
  navTitle: 'CloudNav',
  favicon: '',
  cardStyle: 'detailed',
  passwordExpiryDays: 7,
};

export const DEFAULT_AI_CONFIG: AIConfig = {
  provider: 'gemini',
  apiKey: '',
  baseUrl: '',
  model: 'gemini-2.5-flash',
};

const DEFAULT_ENGINE_ROWS: Array<[string, string, string, string]> = [
  ['bing', '必应', 'https://www.bing.com/search?q={query}', 'Search'],
  ['google', 'Google', 'https://www.google.com/search?q={query}', 'Search'],
  ['baidu', '百度', 'https://www.baidu.com/s?wd={query}', 'Globe'],
  ['sogou', '搜狗', 'https://www.sogou.com/web?query={query}', 'Globe'],
  ['yandex', 'Yandex', 'https://yandex.com/search/?text={query}', 'Globe'],
  ['github', 'GitHub', 'https://github.com/search?q={query}', 'Github'],
  ['linuxdo', 'Linux.do', 'https://linux.do/search?q={query}', 'Terminal'],
  ['bilibili', 'B站', 'https://search.bilibili.com/all?keyword={query}', 'Play'],
  ['youtube', 'YouTube', 'https://www.youtube.com/results?search_query={query}', 'Video'],
  ['wikipedia', '维基', 'https://zh.wikipedia.org/wiki/Special:Search?search={query}', 'BookOpen'],
];

export const createDefaultSearchSources = (): ExternalSearchSource[] => {
  const now = Date.now();
  return DEFAULT_ENGINE_ROWS.map(([id, name, url, icon]) => ({
    id,
    name,
    url,
    icon,
    enabled: true,
    createdAt: now,
  }));
};

export const FALLBACK_SEARCH_ICON_DATA_URL =
  'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIxNiIgaGVpZ2h0PSIxNiIgdmlld0JveD0iMCAwIDI0IDI0IiBmaWxsPSJub25lIiBzdHJva2U9ImN1cnJlbnRDb2xvciIgc3Ryb2tlLXdpZHRoPSIyIiBzdHJva2UtbGluZWNhcD0icm91bmQiIHN0cm9rZS1saW5lam9pbj0icm91bmQiPjxwYXRoIGQ9Im0yMSAyMS00LjM0LTQuMzQiPjwvcGF0aD48Y2lyY2xlIGN4PSIxMSIgY3k9IjExIiByPSI4Ij48L2NpcmNsZT48L3N2Zz4=';
