export interface LinkItem {
  id: string;
  title: string;
  url: string;
  icon?: string;
  description?: string;
  categoryId: string;
  createdAt: number;
  order?: number;
  pinned?: boolean;
  pinnedOrder?: number;
}

export interface Category {
  id: string;
  name: string;
  icon: string; // Lucide icon name or emoji
  /**
   * 仅用于向后端提交新密码或兼容离线旧数据；服务端返回时不会下发明文密码。
   */
  password?: string;
  /**
   * 加盐哈希（v1:<salt>:<hash>），用于备份/恢复和离线解锁校验，避免明文落盘。
   */
  passwordHash?: string;
  /**
   * 标记该分类是否受密码保护（由服务端或本地计算填充）。
   */
  hasPassword?: boolean;
  /**
   * 编辑分类时用于显式请求清除已有密码的瞬时标记。
   */
  clearPassword?: boolean;
  parentId?: string;
}

export interface SiteSettings {
  title: string;
  navTitle: string;
  favicon: string;
  cardStyle: 'detailed' | 'simple';
  passwordExpiryDays: number; // 密码过期天数，0表示永久不退出
}

export type SyncStatus = 'idle' | 'saving' | 'saved' | 'error' | 'offline';

export interface AppState {
  links: LinkItem[];
  categories: Category[];
  darkMode: boolean;
  settings?: SiteSettings;
}

export interface WebDavConfig {
  url: string;
  username: string;
  password: string;
  enabled: boolean;
}

export type AIProvider = 'gemini' | 'openai';

export interface AIConfig {
  provider: AIProvider;
  apiKey: string;
  baseUrl: string;
  model: string;
}

export type SearchMode = 'internal' | 'external';

export interface ExternalSearchSource {
  id: string;
  name: string;
  url: string;
  icon?: string;
  enabled: boolean;
  createdAt: number;
}

export interface SearchConfig {
  mode: SearchMode;
  externalSources: ExternalSearchSource[];
  selectedSource?: ExternalSearchSource | null;
}

export interface BackupPayload {
  links: LinkItem[];
  categories: Category[];
  searchConfig?: SearchConfig;
  aiConfig?: AIConfig;
  siteSettings?: SiteSettings;
}

export const DEFAULT_CATEGORIES: Category[] = [
  { id: 'common', name: '常用推荐', icon: 'Star' },
  { id: 'sub-search', name: '搜索引擎', icon: 'Search', parentId: 'common' },
  { id: 'sub-news', name: '即时资讯', icon: 'Newspaper', parentId: 'common' },
  { id: 'dev', name: '开发工具', icon: 'Code' },
  { id: 'design', name: '设计资源', icon: 'Palette' },
  { id: 'ent', name: '休闲娱乐', icon: 'Gamepad2' },
  { id: 'ai', name: '人工智能', icon: 'Bot' },
];

export const INITIAL_LINKS: LinkItem[] = [
  { id: 's1', title: 'Google', url: 'https://www.google.com', categoryId: 'sub-search', createdAt: 1700000001000, order: 0, description: '全球最大的搜索引擎', pinned: true, pinnedOrder: 0, icon: 'https://t3.gstatic.cn/faviconV2?client=SOCIAL&type=FAVICON&fallback_opts=TYPE,SIZE,URL&size=128&url=https://www.google.com' },
  { id: 's2', title: '百度', url: 'https://www.baidu.com', categoryId: 'sub-search', createdAt: 1700000002000, order: 1, description: '国内主流搜索引擎', pinned: true, pinnedOrder: 1, icon: 'https://t3.gstatic.cn/faviconV2?client=SOCIAL&type=FAVICON&fallback_opts=TYPE,SIZE,URL&size=128&url=https://www.baidu.com' },
  { id: 'n1', title: 'IT之家', url: 'https://www.ithome.com', categoryId: 'sub-news', createdAt: 1700000003000, order: 0, description: '数码科技资讯平台', pinned: true, pinnedOrder: 2, icon: 'https://t3.gstatic.cn/faviconV2?client=SOCIAL&type=FAVICON&fallback_opts=TYPE,SIZE,URL&size=128&url=https://www.ithome.com' },
  { id: '1', title: 'GitHub', url: 'https://github.com', categoryId: 'dev', createdAt: 1700000004000, order: 0, description: '代码托管平台', pinned: true, pinnedOrder: 3, icon: 'https://t3.gstatic.cn/faviconV2?client=SOCIAL&type=FAVICON&fallback_opts=TYPE,SIZE,URL&size=128&url=https://github.com' },
  { id: '2', title: 'React', url: 'https://react.dev', categoryId: 'dev', createdAt: 1700000005000, order: 1, description: '构建Web用户界面的库', pinned: false, icon: 'https://t3.gstatic.cn/faviconV2?client=SOCIAL&type=FAVICON&fallback_opts=TYPE,SIZE,URL&size=128&url=https://react.dev' },
  { id: '3', title: 'Tailwind CSS', url: 'https://tailwindcss.com', categoryId: 'design', createdAt: 1700000006000, order: 0, description: '原子化CSS框架', pinned: false, icon: 'https://t3.gstatic.cn/faviconV2?client=SOCIAL&type=FAVICON&fallback_opts=TYPE,SIZE,URL&size=128&url=https://tailwindcss.com' },
  { id: 'd1', title: 'Dribbble', url: 'https://dribbble.com', categoryId: 'design', createdAt: 1700000007000, order: 1, description: '全球设计作品展示社区', pinned: false, icon: 'https://t3.gstatic.cn/faviconV2?client=SOCIAL&type=FAVICON&fallback_opts=TYPE,SIZE,URL&size=128&url=https://dribbble.com' },
  { id: 'e1', title: 'Bilibili', url: 'https://www.bilibili.com', categoryId: 'ent', createdAt: 1700000008000, order: 0, description: '国内知名的弹幕视频网站', pinned: false, icon: 'https://t3.gstatic.cn/faviconV2?client=SOCIAL&type=FAVICON&fallback_opts=TYPE,SIZE,URL&size=128&url=https://www.bilibili.com' },
  { id: 'e2', title: 'Steam', url: 'https://store.steampowered.com', categoryId: 'ent', createdAt: 1700000009000, order: 1, description: '数字游戏发行平台', pinned: false, icon: 'https://t3.gstatic.cn/faviconV2?client=SOCIAL&type=FAVICON&fallback_opts=TYPE,SIZE,URL&size=128&url=https://store.steampowered.com' },
  { id: '4', title: 'ChatGPT', url: 'https://chat.openai.com', categoryId: 'ai', createdAt: 1700000010000, order: 0, description: 'OpenAI聊天机器人', pinned: true, pinnedOrder: 4, icon: 'https://t3.gstatic.cn/faviconV2?client=SOCIAL&type=FAVICON&fallback_opts=TYPE,SIZE,URL&size=128&url=https://chat.openai.com' },
  { id: '5', title: 'Gemini', url: 'https://gemini.google.com', categoryId: 'ai', createdAt: 1700000011000, order: 1, description: 'Google DeepMind AI', pinned: true, pinnedOrder: 5, icon: 'https://t3.gstatic.cn/faviconV2?client=SOCIAL&type=FAVICON&fallback_opts=TYPE,SIZE,URL&size=128&url=https://gemini.google.com' },
];
