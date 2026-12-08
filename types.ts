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
  icon: string;
  password?: string;
  passwordHash?: string;
  hasPassword?: boolean;
  clearPassword?: boolean;
  parentId?: string;
}

export interface SiteSettings {
  title: string;
  navTitle: string;
  favicon: string;
  cardStyle: 'detailed' | 'simple';
  passwordExpiryDays: number; // 0 = 永不过期
}

export type SyncStatus = 'idle' | 'saving' | 'saved' | 'error' | 'offline';
export type AIProvider = 'gemini' | 'openai';
export type SearchMode = 'internal' | 'external';

export interface WebDavConfig {
  url: string;
  username: string;
  password: string;
  enabled: boolean;
}

export interface AIConfig {
  provider: AIProvider;
  apiKey: string;
  baseUrl: string;
  model: string;
}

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

const fav = (url: string) =>
  `https://t3.gstatic.cn/faviconV2?client=SOCIAL&type=FAVICON&fallback_opts=TYPE,SIZE,URL&size=128&url=${url}`;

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
  ['s1', 'Google', 'https://www.google.com', 'sub-search', '全球最大的搜索引擎', true, 0],
  ['s2', '百度', 'https://www.baidu.com', 'sub-search', '国内主流搜索引擎', true, 1],
  ['n1', 'IT之家', 'https://www.ithome.com', 'sub-news', '数码科技资讯平台', true, 2],
  ['1', 'GitHub', 'https://github.com', 'dev', '代码托管平台', true, 3],
  ['2', 'React', 'https://react.dev', 'dev', '构建Web用户界面的库', false],
  ['3', 'Tailwind CSS', 'https://tailwindcss.com', 'design', '原子化CSS框架', false],
  ['d1', 'Dribbble', 'https://dribbble.com', 'design', '全球设计作品展示社区', false],
  ['e1', 'Bilibili', 'https://www.bilibili.com', 'ent', '国内知名的弹幕视频网站', false],
  ['e2', 'Steam', 'https://store.steampowered.com', 'ent', '数字游戏发行平台', false],
  ['4', 'ChatGPT', 'https://chat.openai.com', 'ai', 'OpenAI聊天机器人', true, 4],
  ['5', 'Gemini', 'https://gemini.google.com', 'ai', 'Google DeepMind AI', true, 5],
].map(([id, title, url, categoryId, description, pinned, pinnedOrder], idx) => ({
  id: id as string,
  title: title as string,
  url: url as string,
  categoryId: categoryId as string,
  description: description as string,
  pinned: pinned as boolean,
  pinnedOrder: pinnedOrder as number | undefined,
  createdAt: 1700000001000 + idx * 1000,
  order: idx,
  icon: fav(url as string),
}));
