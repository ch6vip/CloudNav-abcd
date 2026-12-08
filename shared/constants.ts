import { ExternalSearchSource, SiteSettings, AIConfig } from '../types';

export const APP_VERSION = 'v1.8.3';
export const GITHUB_REPO_URL = 'https://github.com/aabacada/CloudNav-abcd';

export const STORAGE_KEYS = {
  DATA_CACHE: 'cloudnav_data_cache',
  LEGACY_AUTH_TOKEN: 'cloudnav_auth_token',
  LEGACY_LAST_LOGIN: 'lastLoginTime',
  WEBDAV_CONFIG: 'cloudnav_webdav_config',
  AI_CONFIG: 'cloudnav_ai_config',
  SITE_SETTINGS: 'cloudnav_site_settings',
  SEARCH_CONFIG: 'cloudnav_search_config',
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

export const createDefaultSearchSources = (): ExternalSearchSource[] => {
  const now = Date.now();
  return [
    {
      id: 'bing',
      name: '必应',
      url: 'https://www.bing.com/search?q={query}',
      icon: 'Search',
      enabled: true,
      createdAt: now,
    },
    {
      id: 'google',
      name: 'Google',
      url: 'https://www.google.com/search?q={query}',
      icon: 'Search',
      enabled: true,
      createdAt: now,
    },
    {
      id: 'baidu',
      name: '百度',
      url: 'https://www.baidu.com/s?wd={query}',
      icon: 'Globe',
      enabled: true,
      createdAt: now,
    },
    {
      id: 'sogou',
      name: '搜狗',
      url: 'https://www.sogou.com/web?query={query}',
      icon: 'Globe',
      enabled: true,
      createdAt: now,
    },
    {
      id: 'yandex',
      name: 'Yandex',
      url: 'https://yandex.com/search/?text={query}',
      icon: 'Globe',
      enabled: true,
      createdAt: now,
    },
    {
      id: 'github',
      name: 'GitHub',
      url: 'https://github.com/search?q={query}',
      icon: 'Github',
      enabled: true,
      createdAt: now,
    },
    {
      id: 'linuxdo',
      name: 'Linux.do',
      url: 'https://linux.do/search?q={query}',
      icon: 'Terminal',
      enabled: true,
      createdAt: now,
    },
    {
      id: 'bilibili',
      name: 'B站',
      url: 'https://search.bilibili.com/all?keyword={query}',
      icon: 'Play',
      enabled: true,
      createdAt: now,
    },
    {
      id: 'youtube',
      name: 'YouTube',
      url: 'https://www.youtube.com/results?search_query={query}',
      icon: 'Video',
      enabled: true,
      createdAt: now,
    },
    {
      id: 'wikipedia',
      name: '维基',
      url: 'https://zh.wikipedia.org/wiki/Special:Search?search={query}',
      icon: 'BookOpen',
      enabled: true,
      createdAt: now,
    },
  ];
};

export const FALLBACK_SEARCH_ICON_DATA_URL =
  'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIxNiIgaGVpZ2h0PSIxNiIgdmlld0JveD0iMCAwIDI0IDI0IiBmaWxsPSJub25lIiBzdHJva2U9ImN1cnJlbnRDb2xvciIgc3Ryb2tlLXdpZHRoPSIyIiBzdHJva2UtbGluZWNhcD0icm91bmQiIHN0cm9rZS1saW5lam9pbj0icm91bmQiPjxwYXRoIGQ9Im0yMSAyMS00LjM0LTQuMzQiPjwvcGF0aD48Y2lyY2xlIGN4PSIxMSIgY3k9IjExIiByPSI4Ij48L2NpcmNsZT48L3N2Zz4=';
