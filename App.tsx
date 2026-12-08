import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Search,
  Upload,
  Trash2,
  Loader2,
  Pin,
  Lock,
  GripVertical,
  Save,
  CheckSquare,
  FolderSearch,
} from 'lucide-react';
import {
  DndContext,
  DragEndEvent,
  closestCorners,
  PointerSensor,
  useSensor,
  useSensors,
  KeyboardSensor,
} from '@dnd-kit/core';
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  rectSortingStrategy,
} from '@dnd-kit/sortable';
import {
  AIConfig,
  Category,
  DEFAULT_CATEGORIES,
  ExternalSearchSource,
  INITIAL_LINKS,
  LinkItem,
  SearchConfig,
  SearchMode,
  SiteSettings,
  SyncStatus,
  WebDavConfig,
} from './types';
import {
  DEFAULT_AI_CONFIG,
  DEFAULT_SITE_SETTINGS,
  STORAGE_KEYS,
  createDefaultSearchSources,
} from './shared/constants';
import { generateId, getSafeHostname, normalizeHttpUrl } from './shared/url';
import { verifyCategoryPassword } from './shared/passwordHash';
import {
  checkAuthStatus,
  fetchBatchCachedFavicons,
  fetchBootstrapData,
  fetchPublicWebsiteConfig,
  loginWithPassword,
  logoutSession,
  saveAIConfigRemote,
  saveAppData,
  saveSearchConfigRemote,
  saveWebsiteConfigRemote,
  verifyAdminPassword,
  verifyCategoryPasswordRemote,
} from './services/apiClient';
import Icon from './components/Icon';
import AuthModal from './components/AuthModal';
import CategoryAuthModal from './components/CategoryAuthModal';
import LinkModal from './components/LinkModal';
import ContextMenu from './components/ContextMenu';
import { LinkCard, SortableLinkCard } from './components/LinkCard';
import Sidebar from './components/Sidebar';
import Header from './components/Header';
import ToastContainer, { ToastItem, ToastType } from './components/Toast';
import ConfirmModal from './components/ConfirmModal';

// 低频重型弹窗按需懒加载，显著降低首屏 JS 体积
const CategoryManagerModal = lazy(() => import('./components/CategoryManagerModal'));
const BackupModal = lazy(() => import('./components/BackupModal'));
const ImportModal = lazy(() => import('./components/ImportModal'));
const SettingsModal = lazy(() => import('./components/SettingsModal'));
const SearchConfigModal = lazy(() => import('./components/SearchConfigModal'));
const QRCodeModal = lazy(() => import('./components/QRCodeModal'));

const ensureCommonCategory = (rawCategories: Category[]): Category[] => {
  const list = Array.isArray(rawCategories) ? [...rawCategories] : [...DEFAULT_CATEGORIES];
  if (!list.some((c) => c.id === 'common')) {
    return [{ id: 'common', name: '常用推荐', icon: 'Star' }, ...list];
  }
  return list;
};

const getLinkOrderValue = (link: LinkItem): number =>
  typeof link.order === 'number' ? link.order : link.createdAt;

const isCategoryProtected = (cat: Category): boolean =>
  Boolean(cat.hasPassword || cat.passwordHash || cat.password);

function App() {
  // --- Core Data State ---
  const [links, setLinks] = useState<LinkItem[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [darkMode, setDarkMode] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);

  // --- Search State ---
  const [searchMode, setSearchMode] = useState<SearchMode>('external');
  const [externalSearchSources, setExternalSearchSources] = useState<ExternalSearchSource[]>(
    () => createDefaultSearchSources()
  );
  const [selectedSearchSource, setSelectedSearchSource] =
    useState<ExternalSearchSource | null>(null);

  // --- Security & Session State (HttpOnly Cookie Auth) ---
  const [unlockedCategoryIds, setUnlockedCategoryIds] = useState<Set<string>>(new Set());
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [requiresAuth, setRequiresAuth] = useState<boolean | null>(null);
  const [isCheckingAuth, setIsCheckingAuth] = useState(true);
  const [authNotice, setAuthNotice] = useState<string | undefined>(undefined);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('idle');

  // --- Config State ---
  const [webDavConfig, setWebDavConfig] = useState<WebDavConfig>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.WEBDAV_CONFIG);
      if (saved) return JSON.parse(saved) as WebDavConfig;
    } catch {
      // ignore
    }
    return {
      url: 'https://webdav.opendrive.com/',
      username: '',
      password: '',
      enabled: false,
    };
  });

  const [aiConfig, setAiConfig] = useState<AIConfig>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.AI_CONFIG);
      if (saved) return { ...DEFAULT_AI_CONFIG, ...(JSON.parse(saved) as Partial<AIConfig>) };
    } catch {
      // ignore
    }
    return DEFAULT_AI_CONFIG;
  });

  const [siteSettings, setSiteSettings] = useState<SiteSettings>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.SITE_SETTINGS);
      if (saved) {
        const parsed = JSON.parse(saved) as Partial<SiteSettings>;
        return {
          ...DEFAULT_SITE_SETTINGS,
          ...parsed,
          passwordExpiryDays: parsed.passwordExpiryDays ?? 7,
        };
      }
    } catch {
      // ignore
    }
    return DEFAULT_SITE_SETTINGS;
  });

  // --- Modal State ---
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isAuthOpen, setIsAuthOpen] = useState(false);
  const [isCatManagerOpen, setIsCatManagerOpen] = useState(false);
  const [isBackupModalOpen, setIsBackupModalOpen] = useState(false);
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [isSettingsModalOpen, setIsSettingsModalOpen] = useState(false);
  const [isSearchConfigModalOpen, setIsSearchConfigModalOpen] = useState(false);
  const [catAuthModalData, setCatAuthModalData] = useState<Category | null>(null);
  const [editingLink, setEditingLink] = useState<LinkItem | undefined>(undefined);
  const [prefillLink, setPrefillLink] = useState<Partial<LinkItem> | undefined>(undefined);

  // --- Sort & Batch Edit State ---
  const [isSortingMode, setIsSortingMode] = useState<string | null>(null);
  const [isSortingPinned, setIsSortingPinned] = useState(false);
  const sortingSnapshotRef = useRef<LinkItem[] | null>(null);

  const [isBatchEditMode, setIsBatchEditMode] = useState(false);
  const [selectedLinks, setSelectedLinks] = useState<Set<string>>(new Set());
  const [isBatchMoveMenuOpen, setIsBatchMoveMenuOpen] = useState(false);
  const batchMoveRef = useRef<HTMLDivElement>(null);

  // --- Context Menu, QR, Toast, Confirm ---
  const [contextMenu, setContextMenu] = useState<{
    isOpen: boolean;
    position: { x: number; y: number };
    link: LinkItem | null;
  }>({
    isOpen: false,
    position: { x: 0, y: 0 },
    link: null,
  });

  const [qrCodeModal, setQrCodeModal] = useState({
    isOpen: false,
    url: '',
    title: '',
  });

  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [confirmDialog, setConfirmDialog] = useState<{
    isOpen: boolean;
    title: string;
    message: string;
    confirmLabel?: string;
    danger?: boolean;
    onConfirm: () => void;
  } | null>(null);

  // --- Toast Helper ---
  const notify = useCallback((message: string, type: ToastType = 'info') => {
    const id = generateId();
    setToasts((prev) => [...prev.slice(-3), { id, message, type }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3000);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  // --- Precomputed Category Lookups (O(1)) ---
  const categoryById = useMemo(
    () => new Map<string, Category>(categories.map((c) => [c.id, c])),
    [categories]
  );

  const topCategories = useMemo(
    () => categories.filter((c) => !c.parentId || !categoryById.has(c.parentId)),
    [categories, categoryById]
  );

  const subCategoriesByParent = useMemo(() => {
    const map = new Map<string, Category[]>();
    for (const c of categories) {
      if (c.parentId && categoryById.has(c.parentId)) {
        const list = map.get(c.parentId) || [];
        list.push(c);
        map.set(c.parentId, list);
      }
    }
    return map;
  }, [categories, categoryById]);

  const isCategoryLocked = useCallback(
    (catId: string): boolean => {
      let current = categoryById.get(catId);
      const visited = new Set<string>();
      while (current && !visited.has(current.id)) {
        visited.add(current.id);
        if (isCategoryProtected(current) && !unlockedCategoryIds.has(current.id)) {
          return true;
        }
        current = current.parentId ? categoryById.get(current.parentId) : undefined;
      }
      return false;
    },
    [categoryById, unlockedCategoryIds]
  );

  const getLockedAncestor = useCallback(
    (cat: Category | undefined): Category | null => {
      let current = cat;
      const visited = new Set<string>();
      while (current && !visited.has(current.id)) {
        visited.add(current.id);
        if (isCategoryProtected(current) && !unlockedCategoryIds.has(current.id)) {
          return current;
        }
        current = current.parentId ? categoryById.get(current.parentId) : undefined;
      }
      return null;
    },
    [categoryById, unlockedCategoryIds]
  );

  // --- Local & Cloud Sync Helpers ---
  const loadFromLocal = useCallback(() => {
    const stored = localStorage.getItem(STORAGE_KEYS.DATA_CACHE);
    if (stored) {
      try {
        const parsed = JSON.parse(stored) as {
          links?: LinkItem[];
          categories?: Category[];
        };
        const loadedCategories = ensureCommonCategory(parsed.categories || DEFAULT_CATEGORIES);
        const validIds = new Set(loadedCategories.map((c) => c.id));
        const loadedLinks = (parsed.links || INITIAL_LINKS).map((link) =>
          validIds.has(link.categoryId) ? link : { ...link, categoryId: 'common' }
        );
        setLinks(loadedLinks);
        setCategories(loadedCategories);
        return;
      } catch {
        // fallback to defaults
      }
    }
    setLinks(INITIAL_LINKS);
    setCategories(DEFAULT_CATEGORIES);
  }, []);

  const hydrateFaviconsBatch = useCallback(async (loadedLinks: LinkItem[]) => {
    const domains = Array.from(
      new Set(
        loadedLinks
          .map((l) => getSafeHostname(l.url))
          .filter((d): d is string => Boolean(d))
      )
    );
    if (domains.length === 0) return;

    // 分片（每次最多 100 个域名），单次请求批量拉取，彻底消除首页 N 次独立请求
    const iconMap: Record<string, string> = {};
    for (let i = 0; i < domains.length; i += 100) {
      const chunk = domains.slice(i, i + 100);
      const res = await fetchBatchCachedFavicons(chunk);
      if (res.ok && res.data?.icons) {
        Object.assign(iconMap, res.data.icons);
      }
    }

    if (Object.keys(iconMap).length === 0) return;

    setLinks((prev) => {
      let changed = false;
      const next = prev.map((link) => {
        const host = getSafeHostname(link.url)?.toLowerCase();
        if (!host) return link;
        const cachedIcon = iconMap[host];
        if (!cachedIcon) return link;
        if (
          !link.icon ||
          link.icon.includes('gstatic.cn') ||
          !cachedIcon.includes('gstatic.cn')
        ) {
          if (link.icon !== cachedIcon) {
            changed = true;
            return { ...link, icon: cachedIcon };
          }
        }
        return link;
      });
      return changed ? next : prev;
    });
  }, []);

  const handleSessionExpired = useCallback(
    (msg?: string) => {
      setIsAuthenticated(false);
      setSyncStatus('error');
      setAuthNotice(msg || '会话已过期，请重新登录');
      setIsAuthOpen(true);
      notify(msg || '会话已过期，请重新登录', 'error');
    },
    [notify]
  );

  const syncToCloud = useCallback(
    async (newLinks: LinkItem[], newCategories: Category[]) => {
      setSyncStatus('saving');
      const res = await saveAppData(newLinks, newCategories);

      if (res.status === 401) {
        handleSessionExpired(res.expired ? '您的登录会话已过期，请重新登录' : '登录状态无效，请重新登录');
        return false;
      }

      if (!res.ok) {
        setSyncStatus('error');
        notify(res.error || '同步到云端失败，已保存在本地缓存', 'error');
        return false;
      }

      if (res.data?.categories) {
        setCategories(res.data.categories);
        localStorage.setItem(
          STORAGE_KEYS.DATA_CACHE,
          JSON.stringify({ links: newLinks, categories: res.data.categories })
        );
      }

      setSyncStatus('saved');
      setTimeout(() => setSyncStatus((s) => (s === 'saved' ? 'idle' : s)), 2000);
      return true;
    },
    [handleSessionExpired, notify]
  );

  const updateData = useCallback(
    (newLinks: LinkItem[], newCategories: Category[]) => {
      setLinks(newLinks);
      setCategories(newCategories);
      localStorage.setItem(
        STORAGE_KEYS.DATA_CACHE,
        JSON.stringify({ links: newLinks, categories: newCategories })
      );
      if (isAuthenticated) {
        void syncToCloud(newLinks, newCategories);
      }
    },
    [isAuthenticated, syncToCloud]
  );

  const applyBootstrapPayload = useCallback(
    (
      payload: {
        links: LinkItem[];
        categories: Category[];
        searchConfig: SearchConfig | null;
        websiteConfig: Partial<SiteSettings> | null;
        aiConfig: AIConfig | null;
      },
      syncLocalIfEmpty: boolean
    ) => {
      if (payload.websiteConfig) {
        setSiteSettings((prev) => {
          const merged: SiteSettings = {
            ...prev,
            title: payload.websiteConfig?.title || prev.title,
            navTitle: payload.websiteConfig?.navTitle || prev.navTitle,
            favicon: payload.websiteConfig?.favicon || prev.favicon,
            cardStyle: payload.websiteConfig?.cardStyle || prev.cardStyle,
            passwordExpiryDays:
              payload.websiteConfig?.passwordExpiryDays !== undefined
                ? payload.websiteConfig.passwordExpiryDays
                : prev.passwordExpiryDays,
          };
          localStorage.setItem(STORAGE_KEYS.SITE_SETTINGS, JSON.stringify(merged));
          return merged;
        });
      }

      if (
        payload.searchConfig &&
        (payload.searchConfig.mode ||
          payload.searchConfig.externalSources ||
          payload.searchConfig.selectedSource)
      ) {
        setSearchMode(payload.searchConfig.mode || 'external');
        const sources =
          payload.searchConfig.externalSources &&
          payload.searchConfig.externalSources.length > 0
            ? payload.searchConfig.externalSources
            : createDefaultSearchSources();
        setExternalSearchSources(sources);
        if (payload.searchConfig.selectedSource) {
          setSelectedSearchSource(payload.searchConfig.selectedSource);
        }
      }

      if (payload.aiConfig && Object.keys(payload.aiConfig).length > 0) {
        const mergedAi: AIConfig = { ...DEFAULT_AI_CONFIG, ...payload.aiConfig };
        setAiConfig(mergedAi);
        localStorage.setItem(STORAGE_KEYS.AI_CONFIG, JSON.stringify(mergedAi));
      }

      if (payload.links.length > 0 || payload.categories.length > 0) {
        const safeCats = ensureCommonCategory(payload.categories);
        setLinks(payload.links);
        setCategories(safeCats);
        localStorage.setItem(
          STORAGE_KEYS.DATA_CACHE,
          JSON.stringify({ links: payload.links, categories: safeCats })
        );
        void hydrateFaviconsBatch(payload.links);
      } else {
        loadFromLocal();
        if (syncLocalIfEmpty) {
          const cachedRaw = localStorage.getItem(STORAGE_KEYS.DATA_CACHE);
          try {
            const cached = cachedRaw ? JSON.parse(cachedRaw) : null;
            const initialLinks = cached?.links || INITIAL_LINKS;
            const initialCats = ensureCommonCategory(cached?.categories || DEFAULT_CATEGORIES);
            void saveAppData(initialLinks, initialCats);
          } catch {
            // ignore
          }
        }
      }
    },
    [hydrateFaviconsBatch, loadFromLocal]
  );

  // --- Initial Boot Effect ---
  useEffect(() => {
    // 清理旧版本残留在 localStorage 的明文密码与本地登录时间戳
    localStorage.removeItem(STORAGE_KEYS.LEGACY_AUTH_TOKEN);
    localStorage.removeItem(STORAGE_KEYS.LEGACY_LAST_LOGIN);
    localStorage.removeItem('authToken');

    // 初始化深浅色主题
    if (
      localStorage.getItem(STORAGE_KEYS.THEME) === 'dark' ||
      (!(STORAGE_KEYS.THEME in localStorage) &&
        window.matchMedia('(prefers-color-scheme: dark)').matches)
    ) {
      setDarkMode(true);
      document.documentElement.classList.add('dark');
    }

    // 处理 Bookmarklet URL 参数
    const urlParams = new URLSearchParams(window.location.search);
    const addUrl = urlParams.get('add_url');
    if (addUrl) {
      const addTitle = urlParams.get('add_title') || '';
      window.history.replaceState({}, '', window.location.pathname);
      setPrefillLink({ title: addTitle, url: addUrl, categoryId: 'common' });
      setEditingLink(undefined);
      setIsModalOpen(true);
    }

    let cancelled = false;

    const bootstrap = async () => {
      try {
        const authRes = await checkAuthStatus();
        if (cancelled) return;

        if (!authRes.ok || !authRes.data) {
          // 离线或无服务端 API（如纯 vite dev）时回退到本地数据
          setRequiresAuth(false);
          setIsAuthenticated(false);
          setSyncStatus('offline');
          loadFromLocal();
          return;
        }

        const { requiresAuth: serverRequiresAuth, authenticated, expired } = authRes.data;
        setRequiresAuth(serverRequiresAuth);
        setIsAuthenticated(authenticated);

        if (serverRequiresAuth && !authenticated) {
          // 未登录时仅加载公开的网站标题与图标，禁止拉取业务数据
          const publicSite = await fetchPublicWebsiteConfig();
          if (!cancelled && publicSite.ok && publicSite.data) {
            setSiteSettings((prev) => ({
              ...prev,
              title: publicSite.data?.title || prev.title,
              navTitle: publicSite.data?.navTitle || prev.navTitle,
              favicon: publicSite.data?.favicon || prev.favicon,
            }));
          }
          if (expired) {
            setAuthNotice('您的登录会话已过期，请重新输入密码');
          }
          setIsAuthOpen(true);
          return;
        }

        // 单次聚合请求拉取全部数据（app_data + search + website + ai）
        const bootRes = await fetchBootstrapData();
        if (cancelled) return;

        if (bootRes.status === 401) {
          setIsAuthenticated(false);
          setIsAuthOpen(true);
          return;
        }

        if (bootRes.ok && bootRes.data) {
          applyBootstrapPayload(bootRes.data, false);
        } else {
          loadFromLocal();
        }
      } finally {
        if (!cancelled) {
          setIsCheckingAuth(false);
        }
      }
    };

    void bootstrap();
    return () => {
      cancelled = true;
    };
  }, [applyBootstrapPayload, loadFromLocal]);

  // 更新页面标题和 Favicon
  useEffect(() => {
    if (siteSettings.title) {
      document.title = siteSettings.title;
    }
    if (siteSettings.favicon) {
      document.querySelectorAll('link[rel="icon"]').forEach((el) => el.remove());
      const favicon = document.createElement('link');
      favicon.rel = 'icon';
      favicon.href = siteSettings.favicon;
      document.head.appendChild(favicon);
    }
  }, [siteSettings.title, siteSettings.favicon]);

  // 点击外部关闭批量移动菜单
  useEffect(() => {
    if (!isBatchMoveMenuOpen) return;
    const onMouseDown = (e: MouseEvent) => {
      if (batchMoveRef.current && !batchMoveRef.current.contains(e.target as Node)) {
        setIsBatchMoveMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onMouseDown);
    return () => document.removeEventListener('mousedown', onMouseDown);
  }, [isBatchMoveMenuOpen]);

  // 切换分类时自动退出排序/批量模式，避免状态错位
  useEffect(() => {
    if (isSortingMode !== null) {
      if (sortingSnapshotRef.current) {
        setLinks(sortingSnapshotRef.current);
        sortingSnapshotRef.current = null;
      }
      setIsSortingMode(null);
    }
    setIsBatchEditMode(false);
    setSelectedLinks(new Set());
    setIsBatchMoveMenuOpen(false);
  }, [selectedCategory]);

  // --- Auth Actions ---
  const handleLogin = useCallback(
    async (password: string): Promise<{ ok: boolean; error?: string }> => {
      const res = await loginWithPassword(password);
      if (!res.ok) {
        return {
          ok: false,
          error: res.status === 401 ? '密码错误，请重试' : res.error || '无法连接服务器',
        };
      }

      setIsAuthenticated(true);
      setIsAuthOpen(false);
      setAuthNotice(undefined);
      setSyncStatus('saved');

      const bootRes = await fetchBootstrapData();
      if (bootRes.ok && bootRes.data) {
        applyBootstrapPayload(bootRes.data, true);
      } else {
        loadFromLocal();
      }

      notify('登录成功，数据已同步', 'success');
      return { ok: true };
    },
    [applyBootstrapPayload, loadFromLocal, notify]
  );

  const handleLogout = useCallback(async () => {
    await logoutSession();
    localStorage.removeItem(STORAGE_KEYS.LEGACY_AUTH_TOKEN);
    localStorage.removeItem(STORAGE_KEYS.LEGACY_LAST_LOGIN);
    setIsAuthenticated(false);
    setUnlockedCategoryIds(new Set());
    setSyncStatus('offline');
    if (requiresAuth) {
      setLinks([]);
      setCategories([]);
      setIsAuthOpen(true);
    } else {
      loadFromLocal();
    }
    notify('已退出登录', 'info');
  }, [loadFromLocal, notify, requiresAuth]);

  const handleVerifyAdminPassword = useCallback(async (password: string): Promise<boolean> => {
    const res = await verifyAdminPassword(password);
    return res.ok;
  }, []);

  const handleVerifyCategory = useCallback(
    async (category: Category, password: string): Promise<boolean> => {
      if (isAuthenticated) {
        const res = await verifyCategoryPasswordRemote(category.id, password);
        if (res.ok && typeof res.data?.valid === 'boolean') {
          return res.data.valid;
        }
      }
      const localSecret = category.passwordHash || category.password;
      if (!localSecret) return true;
      return verifyCategoryPassword(password, localSecret);
    },
    [isAuthenticated]
  );

  const requireAuthenticatedAction = useCallback(
    (action: () => void) => {
      if (requiresAuth && !isAuthenticated) {
        setIsAuthOpen(true);
        return;
      }
      action();
    },
    [isAuthenticated, requiresAuth]
  );

  // --- Theme & View Mode ---
  const toggleTheme = useCallback(() => {
    setDarkMode((prev) => {
      const next = !prev;
      document.documentElement.classList.toggle('dark', next);
      localStorage.setItem(STORAGE_KEYS.THEME, next ? 'dark' : 'light');
      return next;
    });
  }, []);

  const handleViewModeChange = useCallback((cardStyle: SiteSettings['cardStyle']) => {
    setSiteSettings((prev) => {
      const next = { ...prev, cardStyle };
      localStorage.setItem(STORAGE_KEYS.SITE_SETTINGS, JSON.stringify(next));
      return next;
    });
  }, []);

  // --- Link CRUD ---
  const handleAddLink = useCallback(
    (data: Omit<LinkItem, 'id' | 'createdAt'>) => {
      const normalizedUrl = normalizeHttpUrl(data.url);
      if (!normalizedUrl) {
        notify('URL 格式无效', 'error');
        return;
      }

      const categoryLinks = links.filter(
        (l) => !l.pinned && (data.categoryId === 'all' || l.categoryId === data.categoryId)
      );
      const maxOrder =
        categoryLinks.length > 0
          ? Math.max(...categoryLinks.map((l) => (typeof l.order === 'number' ? l.order : 0)))
          : -1;
      const maxPinnedOrder = links
        .filter((l) => l.pinned)
        .reduce((max, l) => Math.max(max, l.pinnedOrder ?? -1), -1);

      const newLink: LinkItem = {
        ...data,
        url: normalizedUrl,
        id: generateId(),
        createdAt: Date.now(),
        order: maxOrder + 1,
        pinnedOrder: data.pinned ? maxPinnedOrder + 1 : undefined,
      };

      updateData([...links, newLink], categories);
      setPrefillLink(undefined);
    },
    [categories, links, notify, updateData]
  );

  const handleEditLink = useCallback(
    (data: Omit<LinkItem, 'id' | 'createdAt'>) => {
      if (!editingLink) return;
      const normalizedUrl = normalizeHttpUrl(data.url);
      if (!normalizedUrl) {
        notify('URL 格式无效', 'error');
        return;
      }
      const maxPinnedOrder = links
        .filter((l) => l.pinned && l.id !== editingLink.id)
        .reduce((max, l) => Math.max(max, l.pinnedOrder ?? -1), -1);

      const updated = links.map((l) => {
        if (l.id !== editingLink.id) return l;
        return {
          ...l,
          ...data,
          url: normalizedUrl,
          pinnedOrder: data.pinned
            ? (l.pinnedOrder ?? maxPinnedOrder + 1)
            : undefined,
        };
      });
      updateData(updated, categories);
      setEditingLink(undefined);
    },
    [categories, editingLink, links, notify, updateData]
  );

  const requestDeleteLink = useCallback(
    (id: string) => {
      const target = links.find((l) => l.id === id);
      setConfirmDialog({
        isOpen: true,
        title: '删除链接',
        message: `确定要删除“${target?.title || '此链接'}”吗？此操作不可撤销。`,
        confirmLabel: '确认删除',
        danger: true,
        onConfirm: () => {
          setConfirmDialog(null);
          updateData(
            links.filter((l) => l.id !== id),
            categories
          );
          notify('链接已删除', 'success');
        },
      });
    },
    [categories, links, notify, updateData]
  );

  // --- Context Menu Actions ---
  const handleContextMenu = useCallback(
    (event: React.MouseEvent, link: LinkItem) => {
      event.preventDefault();
      event.stopPropagation();
      if (isBatchEditMode) return;
      setContextMenu({
        isOpen: true,
        position: { x: event.clientX, y: event.clientY },
        link,
      });
    },
    [isBatchEditMode]
  );

  const closeContextMenu = useCallback(() => {
    setContextMenu((prev) => ({ ...prev, isOpen: false, link: null }));
  }, []);

  const copyLinkToClipboard = useCallback(() => {
    if (!contextMenu.link) return;
    navigator.clipboard
      .writeText(contextMenu.link.url)
      .then(() => notify('链接已复制到剪贴板', 'success'))
      .catch(() => notify('复制失败', 'error'));
  }, [contextMenu.link, notify]);

  const showQRCode = useCallback(() => {
    if (!contextMenu.link) return;
    setQrCodeModal({
      isOpen: true,
      url: contextMenu.link.url,
      title: contextMenu.link.title,
    });
  }, [contextMenu.link]);

  const editLinkFromContextMenu = useCallback(() => {
    if (!contextMenu.link) return;
    requireAuthenticatedAction(() => {
      setEditingLink(contextMenu.link!);
      setIsModalOpen(true);
    });
  }, [contextMenu.link, requireAuthenticatedAction]);

  const deleteLinkFromContextMenu = useCallback(() => {
    if (!contextMenu.link) return;
    const id = contextMenu.link.id;
    requireAuthenticatedAction(() => requestDeleteLink(id));
  }, [contextMenu.link, requestDeleteLink, requireAuthenticatedAction]);

  const togglePinFromContextMenu = useCallback(() => {
    if (!contextMenu.link) return;
    const targetId = contextMenu.link.id;
    requireAuthenticatedAction(() => {
      const maxPinnedOrder = links
        .filter((l) => l.pinned)
        .reduce((max, l) => Math.max(max, l.pinnedOrder ?? -1), -1);

      const updated = links.map((l) => {
        if (l.id !== targetId) return l;
        const nextPinned = !l.pinned;
        return {
          ...l,
          pinned: nextPinned,
          pinnedOrder: nextPinned ? maxPinnedOrder + 1 : undefined,
        };
      });
      updateData(updated, categories);
    });
  }, [categories, contextMenu.link, links, requireAuthenticatedAction, updateData]);

  // --- Filtering & Derived Lists ---
  const pinnedLinks = useMemo(() => {
    return links
      .filter((l) => l.pinned && !isCategoryLocked(l.categoryId))
      .sort((a, b) => {
        if (a.pinnedOrder !== undefined && b.pinnedOrder !== undefined) {
          return a.pinnedOrder - b.pinnedOrder;
        }
        if (a.pinnedOrder !== undefined) return -1;
        if (b.pinnedOrder !== undefined) return 1;
        return a.createdAt - b.createdAt;
      });
  }, [links, isCategoryLocked]);

  // 仅在站内搜索模式下用 searchQuery 过滤书签，避免站外搜索时误隐藏当前页面内容
  const activeInternalQuery = useMemo(
    () => (searchMode === 'internal' ? searchQuery.trim().toLowerCase() : ''),
    [searchMode, searchQuery]
  );

  const activeCategoryScopeIds = useMemo(() => {
    if (selectedCategory === 'all') return null;
    const subCats = subCategoriesByParent.get(selectedCategory) || [];
    return new Set([selectedCategory, ...subCats.map((sc) => sc.id)]);
  }, [selectedCategory, subCategoriesByParent]);

  const displayedLinks = useMemo(() => {
    let result = links.filter((l) => !isCategoryLocked(l.categoryId));

    if (activeInternalQuery) {
      result = result.filter(
        (l) =>
          l.title.toLowerCase().includes(activeInternalQuery) ||
          l.url.toLowerCase().includes(activeInternalQuery) ||
          (l.description && l.description.toLowerCase().includes(activeInternalQuery))
      );
    }

    if (activeCategoryScopeIds) {
      result = result.filter((l) => activeCategoryScopeIds.has(l.categoryId));
    }

    return [...result].sort((a, b) => getLinkOrderValue(a) - getLinkOrderValue(b));
  }, [links, isCategoryLocked, activeInternalQuery, activeCategoryScopeIds]);

  const otherCategoryResults = useMemo<Record<string, LinkItem[]>>(() => {
    if (!activeInternalQuery || !activeCategoryScopeIds) {
      return {};
    }

    const grouped: Record<string, LinkItem[]> = {};
    for (const link of links) {
      // 同时排除当前一级分类及其下属二级分类，避免结果重复出现
      if (activeCategoryScopeIds.has(link.categoryId)) continue;
      if (isCategoryLocked(link.categoryId)) continue;

      const matches =
        link.title.toLowerCase().includes(activeInternalQuery) ||
        link.url.toLowerCase().includes(activeInternalQuery) ||
        Boolean(link.description && link.description.toLowerCase().includes(activeInternalQuery));

      if (!matches) continue;
      if (!grouped[link.categoryId]) grouped[link.categoryId] = [];
      grouped[link.categoryId].push(link);
    }

    Object.values(grouped).forEach((list) => {
      list.sort((a, b) => getLinkOrderValue(a) - getLinkOrderValue(b));
    });

    return grouped;
  }, [links, activeInternalQuery, activeCategoryScopeIds, isCategoryLocked]);

  // --- Drag & Drop Sorting (Draft + Commit / Cancel Rollback) ---
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  const startSorting = (categoryId: string) => {
    requireAuthenticatedAction(() => {
      sortingSnapshotRef.current = links;
      setIsSortingMode(categoryId);
    });
  };

  const saveSorting = () => {
    sortingSnapshotRef.current = null;
    updateData(links, categories);
    setIsSortingMode(null);
    notify('排序已保存', 'success');
  };

  const cancelSorting = () => {
    if (sortingSnapshotRef.current) {
      setLinks(sortingSnapshotRef.current);
      sortingSnapshotRef.current = null;
    }
    setIsSortingMode(null);
  };

  const startPinnedSorting = () => {
    requireAuthenticatedAction(() => {
      sortingSnapshotRef.current = links;
      setIsSortingPinned(true);
    });
  };

  const savePinnedSorting = () => {
    sortingSnapshotRef.current = null;
    updateData(links, categories);
    setIsSortingPinned(false);
    notify('置顶排序已保存', 'success');
  };

  const cancelPinnedSorting = () => {
    if (sortingSnapshotRef.current) {
      setLinks(sortingSnapshotRef.current);
      sortingSnapshotRef.current = null;
    }
    setIsSortingPinned(false);
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;

    const currentVisible = displayedLinks;
    const activeIndex = currentVisible.findIndex((l) => l.id === active.id);
    const overIndex = currentVisible.findIndex((l) => l.id === over.id);
    if (activeIndex === -1 || overIndex === -1) return;

    const reordered = arrayMove(currentVisible, activeIndex, overIndex);
    const newOrderById = new Map<string, number>();
    reordered.forEach((item, idx) => newOrderById.set(item.id, idx));

    // 排序模式中仅更新草稿态，点击「保存顺序」才提交云端，点击「取消」可完整回滚
    setLinks((prev) =>
      prev.map((l) =>
        newOrderById.has(l.id) ? { ...l, order: newOrderById.get(l.id)! } : l
      )
    );
  };

  const handlePinnedDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;

    const activeIndex = pinnedLinks.findIndex((l) => l.id === active.id);
    const overIndex = pinnedLinks.findIndex((l) => l.id === over.id);
    if (activeIndex === -1 || overIndex === -1) return;

    const reorderedPinned = arrayMove(pinnedLinks, activeIndex, overIndex);
    const pinnedOrderMap = new Map<string, number>();
    reorderedPinned.forEach((item, idx) => pinnedOrderMap.set(item.id, idx));

    // 仅更新置顶链接的 pinnedOrder，完全不干扰非置顶链接顺序
    setLinks((prev) =>
      prev.map((l) =>
        pinnedOrderMap.has(l.id) ? { ...l, pinnedOrder: pinnedOrderMap.get(l.id)! } : l
      )
    );
  };

  // --- Batch Edit Actions ---
  const toggleBatchEditMode = () => {
    setIsBatchEditMode((prev) => !prev);
    setSelectedLinks(new Set());
    setIsBatchMoveMenuOpen(false);
  };

  const toggleLinkSelection = useCallback((linkId: string) => {
    setSelectedLinks((prev) => {
      const next = new Set(prev);
      if (next.has(linkId)) next.delete(linkId);
      else next.add(linkId);
      return next;
    });
  }, []);

  const handleBatchDelete = () => {
    requireAuthenticatedAction(() => {
      if (selectedLinks.size === 0) {
        notify('请先选择要删除的链接', 'info');
        return;
      }
      setConfirmDialog({
        isOpen: true,
        title: '批量删除链接',
        message: `确定要删除选中的 ${selectedLinks.size} 个链接吗？此操作不可撤销。`,
        confirmLabel: '确认删除',
        danger: true,
        onConfirm: () => {
          setConfirmDialog(null);
          const remaining = links.filter((l) => !selectedLinks.has(l.id));
          updateData(remaining, categories);
          setSelectedLinks(new Set());
          setIsBatchEditMode(false);
          notify('批量删除完成', 'success');
        },
      });
    });
  };

  const handleBatchMove = (targetCategoryId: string) => {
    requireAuthenticatedAction(() => {
      if (selectedLinks.size === 0) {
        notify('请先选择要移动的链接', 'info');
        return;
      }
      const nextLinks = links.map((l) =>
        selectedLinks.has(l.id) ? { ...l, categoryId: targetCategoryId } : l
      );
      updateData(nextLinks, categories);
      setSelectedLinks(new Set());
      setIsBatchEditMode(false);
      setIsBatchMoveMenuOpen(false);
      notify('批量移动完成', 'success');
    });
  };

  const handleSelectAll = () => {
    const visibleIds = displayedLinks.map((l) => l.id);
    if (
      visibleIds.length > 0 &&
      selectedLinks.size === visibleIds.length &&
      visibleIds.every((id) => selectedLinks.has(id))
    ) {
      setSelectedLinks(new Set());
    } else {
      setSelectedLinks(new Set(visibleIds));
    }
  };

  // --- Category Actions ---
  const handleCategoryClick = useCallback(
    (cat: Category) => {
      const lockedAncestor = getLockedAncestor(cat);
      if (lockedAncestor) {
        setCatAuthModalData(lockedAncestor);
        setSidebarOpen(false);
        return;
      }
      setSelectedCategory(cat.id);
      setSidebarOpen(false);
    },
    [getLockedAncestor]
  );

  const handleUnlockCategory = useCallback((catId: string) => {
    setUnlockedCategoryIds((prev) => new Set(prev).add(catId));
    setSelectedCategory(catId);
  }, []);

  const handleUpdateCategories = useCallback(
    (newCats: Category[]) => {
      requireAuthenticatedAction(() => updateData(links, newCats));
    },
    [links, requireAuthenticatedAction, updateData]
  );

  const handleDeleteCategory = useCallback(
    (catId: string, mode: 'migrate' | 'delete_all' = 'migrate', targetId: string = 'common') => {
      requireAuthenticatedAction(() => {
        const idsToDelete = new Set<string>([catId]);
        for (const c of categories) {
          if (c.parentId === catId) idsToDelete.add(c.id);
        }

        const newCats = categories.filter((c) => !idsToDelete.has(c.id));
        const newLinks =
          mode === 'migrate'
            ? links.map((l) =>
                idsToDelete.has(l.categoryId) ? { ...l, categoryId: targetId } : l
              )
            : links.filter((l) => !idsToDelete.has(l.categoryId));

        if (idsToDelete.has(selectedCategory)) {
          setSelectedCategory('all');
        }
        updateData(newLinks, newCats);
        notify('分类已删除', 'success');
      });
    },
    [categories, links, notify, requireAuthenticatedAction, selectedCategory, updateData]
  );

  // --- Config & Backup Actions ---
  const handleSaveSettings = useCallback(
    async (newAiConfig: AIConfig, newSiteSettings: SiteSettings) => {
      setAiConfig(newAiConfig);
      localStorage.setItem(STORAGE_KEYS.AI_CONFIG, JSON.stringify(newAiConfig));
      setSiteSettings(newSiteSettings);
      localStorage.setItem(STORAGE_KEYS.SITE_SETTINGS, JSON.stringify(newSiteSettings));

      if (isAuthenticated) {
        const [aiRes, siteRes] = await Promise.all([
          saveAIConfigRemote(newAiConfig),
          saveWebsiteConfigRemote(newSiteSettings),
        ]);
        if (!aiRes.ok || !siteRes.ok) {
          notify('部分设置同步云端失败，已保存在本地', 'error');
          return;
        }
      }
      notify('设置已保存', 'success');
    },
    [isAuthenticated, notify]
  );

  const handleRestoreAIConfig = useCallback(
    async (config: AIConfig) => {
      const merged = { ...DEFAULT_AI_CONFIG, ...config };
      setAiConfig(merged);
      localStorage.setItem(STORAGE_KEYS.AI_CONFIG, JSON.stringify(merged));
      if (isAuthenticated) {
        await saveAIConfigRemote(merged);
      }
    },
    [isAuthenticated]
  );

  const handleRestoreSiteSettings = useCallback(
    async (settings: SiteSettings) => {
      const merged: SiteSettings = {
        ...DEFAULT_SITE_SETTINGS,
        ...settings,
        passwordExpiryDays: settings.passwordExpiryDays ?? 7,
      };
      setSiteSettings(merged);
      localStorage.setItem(STORAGE_KEYS.SITE_SETTINGS, JSON.stringify(merged));
      if (isAuthenticated) {
        await saveWebsiteConfigRemote(merged);
      }
    },
    [isAuthenticated]
  );

  const handleSaveSearchConfig = useCallback(
    async (
      sources: ExternalSearchSource[],
      mode: SearchMode,
      nextSelectedSource?: ExternalSearchSource | null
    ) => {
      const enabledList = sources.filter((s) => s.enabled);
      let resolvedSelected =
        nextSelectedSource !== undefined ? nextSelectedSource : selectedSearchSource;
      if (resolvedSelected && !enabledList.some((s) => s.id === resolvedSelected?.id)) {
        resolvedSelected = enabledList[0] || null;
      }

      const searchConfig: SearchConfig = {
        mode,
        externalSources: sources,
        selectedSource: resolvedSelected,
      };

      setExternalSearchSources(sources);
      setSearchMode(mode);
      setSelectedSearchSource(resolvedSelected);

      if (isAuthenticated) {
        await saveSearchConfigRemote(searchConfig);
      }
    },
    [isAuthenticated, selectedSearchSource]
  );

  const handleSearchModeChange = useCallback(
    (mode: SearchMode) => {
      const sources =
        mode === 'external' && externalSearchSources.length === 0
          ? createDefaultSearchSources()
          : externalSearchSources;
      void handleSaveSearchConfig(sources, mode);
    },
    [externalSearchSources, handleSaveSearchConfig]
  );

  const handleSelectSearchSource = useCallback(
    (source: ExternalSearchSource) => {
      void handleSaveSearchConfig(externalSearchSources, searchMode, source);
      if (searchQuery.trim()) {
        const searchUrl = source.url.replaceAll('{query}', encodeURIComponent(searchQuery.trim()));
        window.open(searchUrl, '_blank', 'noopener,noreferrer');
      }
    },
    [externalSearchSources, handleSaveSearchConfig, searchMode, searchQuery]
  );

  const handleExternalSearch = useCallback(() => {
    const q = searchQuery.trim();
    if (!q || searchMode !== 'external') return;

    const sources =
      externalSearchSources.length > 0 ? externalSearchSources : createDefaultSearchSources();
    if (externalSearchSources.length === 0) {
      void handleSaveSearchConfig(sources, 'external');
    }

    const source =
      (selectedSearchSource && selectedSearchSource.enabled ? selectedSearchSource : null) ||
      sources.find((s) => s.enabled);

    if (source) {
      const searchUrl = source.url.replaceAll('{query}', encodeURIComponent(q));
      window.open(searchUrl, '_blank', 'noopener,noreferrer');
    }
  }, [
    externalSearchSources,
    handleSaveSearchConfig,
    searchMode,
    searchQuery,
    selectedSearchSource,
  ]);

  const handleImportConfirm = useCallback(
    (newLinks: LinkItem[], newCategories: Category[]) => {
      const mergedCategories = ensureCommonCategory(categories);
      for (const nc of newCategories) {
        if (!mergedCategories.some((c) => c.id === nc.id || c.name === nc.name)) {
          mergedCategories.push(nc);
        }
      }
      const mergedLinks = [...links, ...newLinks];
      updateData(mergedLinks, mergedCategories);
      setIsImportModalOpen(false);
      notify(`成功导入 ${newLinks.length} 个新书签`, 'success');
    },
    [categories, links, notify, updateData]
  );

  const handleSaveWebDavConfig = useCallback((config: WebDavConfig) => {
    setWebDavConfig(config);
    localStorage.setItem(STORAGE_KEYS.WEBDAV_CONFIG, JSON.stringify(config));
  }, []);

  const handleRestoreBackup = useCallback(
    (restoredLinks: LinkItem[], restoredCategories: Category[]) => {
      updateData(restoredLinks, ensureCommonCategory(restoredCategories));
      setIsBackupModalOpen(false);
      notify('备份数据已恢复', 'success');
    },
    [notify, updateData]
  );

  const handleOpenEditLink = useCallback(
    (link: LinkItem) => {
      requireAuthenticatedAction(() => {
        setEditingLink(link);
        setIsModalOpen(true);
      });
    },
    [requireAuthenticatedAction]
  );

  const isDetailedView = siteSettings.cardStyle === 'detailed';
  const gridClass = isDetailedView
    ? 'grid gap-3 grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6'
    : 'grid gap-3 grid-cols-2 md:grid-cols-4 lg:grid-cols-6 xl:grid-cols-8';

  const currentSelectedCategoryObj =
    selectedCategory !== 'all' ? categoryById.get(selectedCategory) : undefined;
  const currentPrimaryCategory = currentSelectedCategoryObj?.parentId
    ? categoryById.get(currentSelectedCategoryObj.parentId) || currentSelectedCategoryObj
    : currentSelectedCategoryObj;
  const currentPrimarySubCats = currentPrimaryCategory
    ? subCategoriesByParent.get(currentPrimaryCategory.id) || []
    : [];
  const isParentWithSubCats = Boolean(
    selectedCategory !== 'all' &&
      currentSelectedCategoryObj &&
      !currentSelectedCategoryObj.parentId &&
      (subCategoriesByParent.get(selectedCategory)?.length || 0) > 0
  );

  const otherResultsTotal = useMemo(
    () => Object.values(otherCategoryResults).reduce((sum, list) => sum + list.length, 0),
    [otherCategoryResults]
  );

  const batchMoveTargets = useMemo(() => {
    const flattened: Array<{ id: string; displayName: string }> = [];
    for (const parent of topCategories) {
      if (parent.id !== selectedCategory) {
        flattened.push({ id: parent.id, displayName: parent.name });
      }
      const children = subCategoriesByParent.get(parent.id) || [];
      for (const child of children) {
        if (child.id !== selectedCategory) {
          flattened.push({ id: child.id, displayName: `${parent.name} / ${child.name}` });
        }
      }
    }
    return flattened;
  }, [selectedCategory, subCategoriesByParent, topCategories]);

  // --- Initial Loading Screen (Prevents Unauthenticated Flash) ---
  if (isCheckingAuth) {
    return (
      <div className="flex h-screen items-center justify-center bg-slate-50 dark:bg-slate-900 text-slate-500 dark:text-slate-400">
        <div className="flex flex-col items-center gap-3">
          <Loader2 className="animate-spin text-blue-500" size={32} />
          <span className="text-sm">正在验证访问状态...</span>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-screen overflow-hidden text-slate-900 dark:text-slate-50">
      <ToastContainer toasts={toasts} onDismiss={dismissToast} />

      {confirmDialog && (
        <ConfirmModal
          isOpen={confirmDialog.isOpen}
          title={confirmDialog.title}
          message={confirmDialog.message}
          confirmLabel={confirmDialog.confirmLabel}
          danger={confirmDialog.danger}
          onConfirm={confirmDialog.onConfirm}
          onCancel={() => setConfirmDialog(null)}
        />
      )}

      {/* 强制身份验证遮罩（配置了全局 PASSWORD 且未登录时，完全不挂载主内容） */}
      {requiresAuth && !isAuthenticated ? (
        <div className="fixed inset-0 z-50 bg-white dark:bg-slate-900 flex items-center justify-center">
          <AuthModal isOpen={true} onLogin={handleLogin} notice={authNotice} />
        </div>
      ) : (
        <>
          <AuthModal
            isOpen={isAuthOpen}
            onLogin={handleLogin}
            onClose={() => setIsAuthOpen(false)}
            dismissible={!requiresAuth}
            notice={authNotice}
          />

          <CategoryAuthModal
            isOpen={Boolean(catAuthModalData)}
            category={catAuthModalData}
            onClose={() => setCatAuthModalData(null)}
            onVerifyCategory={handleVerifyCategory}
            onUnlock={handleUnlockCategory}
          />

          <Suspense fallback={null}>
            {isCatManagerOpen && (
              <CategoryManagerModal
                isOpen={isCatManagerOpen}
                onClose={() => setIsCatManagerOpen(false)}
                categories={categories}
                onUpdateCategories={handleUpdateCategories}
                onDeleteCategory={handleDeleteCategory}
                onVerifyPassword={requiresAuth ? handleVerifyAdminPassword : undefined}
              />
            )}

            {isBackupModalOpen && (
              <BackupModal
                isOpen={isBackupModalOpen}
                onClose={() => setIsBackupModalOpen(false)}
                links={links}
                categories={categories}
                onRestore={handleRestoreBackup}
                webDavConfig={webDavConfig}
                onSaveWebDavConfig={handleSaveWebDavConfig}
                searchConfig={{
                  mode: searchMode,
                  externalSources: externalSearchSources,
                  selectedSource: selectedSearchSource,
                }}
                onRestoreSearchConfig={(cfg) =>
                  void handleSaveSearchConfig(
                    cfg.externalSources || createDefaultSearchSources(),
                    cfg.mode || 'external',
                    cfg.selectedSource
                  )
                }
                aiConfig={aiConfig}
                onRestoreAIConfig={(cfg) => void handleRestoreAIConfig(cfg)}
                siteSettings={siteSettings}
                onRestoreSiteSettings={(settings) => void handleRestoreSiteSettings(settings)}
              />
            )}

            {isImportModalOpen && (
              <ImportModal
                isOpen={isImportModalOpen}
                onClose={() => setIsImportModalOpen(false)}
                existingLinks={links}
                categories={categories}
                onImport={handleImportConfirm}
                onImportSearchConfig={(cfg) =>
                  void handleSaveSearchConfig(
                    cfg.externalSources || createDefaultSearchSources(),
                    cfg.mode || 'external',
                    cfg.selectedSource
                  )
                }
                onImportAIConfig={(cfg) => void handleRestoreAIConfig(cfg)}
                onImportSiteSettings={(settings) => void handleRestoreSiteSettings(settings)}
              />
            )}

            {isSettingsModalOpen && (
              <SettingsModal
                isOpen={isSettingsModalOpen}
                onClose={() => setIsSettingsModalOpen(false)}
                config={aiConfig}
                siteSettings={siteSettings}
                onSave={(cfg, settings) => void handleSaveSettings(cfg, settings)}
                links={links}
                onUpdateLinks={(newLinks) => updateData(newLinks, categories)}
                onNotify={notify}
              />
            )}

            {isSearchConfigModalOpen && (
              <SearchConfigModal
                isOpen={isSearchConfigModalOpen}
                onClose={() => setIsSearchConfigModalOpen(false)}
                sources={externalSearchSources}
                onSave={(sources) => void handleSaveSearchConfig(sources, searchMode)}
              />
            )}

            {qrCodeModal.isOpen && (
              <QRCodeModal
                isOpen={qrCodeModal.isOpen}
                url={qrCodeModal.url}
                title={qrCodeModal.title}
                onClose={() => setQrCodeModal({ isOpen: false, url: '', title: '' })}
              />
            )}
          </Suspense>

          <Sidebar
            navTitle={siteSettings.navTitle}
            sidebarOpen={sidebarOpen}
            onCloseSidebar={() => setSidebarOpen(false)}
            topCategories={topCategories}
            subCategoriesByParent={subCategoriesByParent}
            selectedCategory={selectedCategory}
            onSelectAll={() => {
              setSelectedCategory('all');
              setSidebarOpen(false);
            }}
            onSelectCategory={handleCategoryClick}
            isCategoryLocked={isCategoryLocked}
            isAuthenticated={isAuthenticated}
            syncStatus={syncStatus}
            onOpenCatManager={() =>
              requireAuthenticatedAction(() => setIsCatManagerOpen(true))
            }
            onOpenImport={() =>
              requireAuthenticatedAction(() => setIsImportModalOpen(true))
            }
            onOpenBackup={() =>
              requireAuthenticatedAction(() => setIsBackupModalOpen(true))
            }
            onOpenSettings={() => setIsSettingsModalOpen(true)}
          />

          <main className="flex-1 flex flex-col h-full bg-slate-50 dark:bg-slate-900 overflow-hidden relative">
            <Header
              searchMode={searchMode}
              searchQuery={searchQuery}
              onSearchQueryChange={setSearchQuery}
              onSearchModeChange={handleSearchModeChange}
              externalSearchSources={externalSearchSources}
              selectedSearchSource={selectedSearchSource}
              onSelectSearchSource={handleSelectSearchSource}
              onExecuteExternalSearch={handleExternalSearch}
              onOpenSearchConfig={() => setIsSearchConfigModalOpen(true)}
              cardStyle={siteSettings.cardStyle}
              onViewModeChange={handleViewModeChange}
              darkMode={darkMode}
              onToggleTheme={toggleTheme}
              isAuthenticated={isAuthenticated}
              onOpenLogin={() => setIsAuthOpen(true)}
              onLogout={() => void handleLogout()}
              onOpenAddLink={() =>
                requireAuthenticatedAction(() => {
                  setEditingLink(undefined);
                  setIsModalOpen(true);
                })
              }
              onOpenSidebar={() => setSidebarOpen(true)}
            />

            <div className="flex-1 overflow-y-auto p-4 lg:p-8 space-y-8">
              {/* 1. 置顶专区 */}
              {selectedCategory === 'all' && !activeInternalQuery && (
                <section>
                  {pinnedLinks.length === 0 ? (
                    <div className="mb-6 p-6 rounded-2xl bg-gradient-to-r from-blue-500 to-indigo-600 text-white shadow-lg flex items-center justify-between">
                      <div>
                        <h1 className="text-xl font-bold">欢迎使用 {siteSettings.navTitle || 'CloudNav'}</h1>
                        <p className="text-sm opacity-90 mt-1">
                          共 {links.length} 个链接 · {categories.length} 个分类（右键任意链接可设为置顶）
                        </p>
                      </div>
                      <Icon name="Compass" size={48} className="opacity-25 shrink-0" />
                    </div>
                  ) : (
                    <>
                      <div className="flex items-center justify-between mb-4">
                        <div className="flex items-center gap-2">
                          <Pin size={16} className="text-blue-500 fill-blue-500" />
                          <h2 className="text-sm font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                            置顶 / 常用
                          </h2>
                          <span className="ml-2 px-2 py-0.5 text-xs font-medium bg-blue-100 dark:bg-blue-900/30 text-blue-600 dark:text-blue-300 rounded-full">
                            {pinnedLinks.length}
                          </span>
                        </div>

                        {isSortingPinned ? (
                          <div className="flex gap-2">
                            <button
                              type="button"
                              onClick={savePinnedSorting}
                              className="flex items-center gap-1 px-3 py-1.5 bg-green-600 hover:bg-green-700 text-white text-xs font-medium rounded-full transition-colors"
                            >
                              <Save size={14} />
                              <span>保存顺序</span>
                            </button>
                            <button
                              type="button"
                              onClick={cancelPinnedSorting}
                              className="px-3 py-1.5 bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300 text-xs font-medium rounded-full hover:bg-slate-300 dark:hover:bg-slate-600 transition-all"
                            >
                              取消
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={startPinnedSorting}
                            className="flex items-center gap-1 px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium rounded-full transition-colors"
                          >
                            <GripVertical size={14} />
                            <span>排序</span>
                          </button>
                        )}
                      </div>

                      {isSortingPinned ? (
                        <DndContext
                          sensors={sensors}
                          collisionDetection={closestCorners}
                          onDragEnd={handlePinnedDragEnd}
                        >
                          <SortableContext
                            items={pinnedLinks.map((l) => l.id)}
                            strategy={rectSortingStrategy}
                          >
                            <div className={gridClass}>
                              {pinnedLinks.map((link) => (
                                <SortableLinkCard
                                  key={link.id}
                                  link={link}
                                  isDetailedView={isDetailedView}
                                />
                              ))}
                            </div>
                          </SortableContext>
                        </DndContext>
                      ) : (
                        <div className={gridClass}>
                          {pinnedLinks.map((link) => (
                            <LinkCard
                              key={link.id}
                              link={link}
                              isDetailedView={isDetailedView}
                              isBatchEditMode={false}
                              isSelected={false}
                              isUnassignedHighlight={false}
                              onToggleSelect={toggleLinkSelection}
                              onContextMenu={handleContextMenu}
                              onEdit={handleOpenEditLink}
                            />
                          ))}
                        </div>
                      )}
                    </>
                  )}
                </section>
              )}

              {/* 2. 主书签网格（分类视图或站内搜索结果） */}
              {(selectedCategory !== 'all' || Boolean(activeInternalQuery)) && (
                <section>
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
                    <div className="flex items-center flex-wrap gap-y-2">
                      <h2 className="text-lg font-bold text-slate-800 dark:text-slate-100 flex items-center gap-2 mr-4">
                        {selectedCategory === 'all' ? (
                          '站内搜索结果'
                        ) : currentPrimaryCategory ? (
                          <div className="flex items-center gap-3 flex-wrap">
                            <div className="flex items-center gap-2">
                              <Icon
                                name={currentPrimaryCategory.icon}
                                size={20}
                                className="text-blue-500"
                              />
                              <button
                                type="button"
                                onClick={() => handleCategoryClick(currentPrimaryCategory)}
                                className={`hover:text-blue-600 transition-colors ${
                                  selectedCategory === currentPrimaryCategory.id
                                    ? 'text-slate-900 dark:text-white'
                                    : 'text-slate-500 dark:text-slate-400 font-medium'
                                }`}
                              >
                                {currentPrimaryCategory.name}
                              </button>
                              {isCategoryLocked(currentPrimaryCategory.id) && (
                                <Lock size={14} className="text-amber-500" />
                              )}
                            </div>

                            {currentPrimarySubCats.length > 0 && (
                              <>
                                <div className="h-4 w-[1px] bg-slate-300 dark:bg-slate-600 mx-1" />
                                <div className="flex items-center gap-4 overflow-x-auto no-scrollbar py-1">
                                  {currentPrimarySubCats.map((sub) => (
                                    <button
                                      key={sub.id}
                                      type="button"
                                      onClick={() => handleCategoryClick(sub)}
                                      className={`text-sm whitespace-nowrap transition-all relative py-1 ${
                                        selectedCategory === sub.id
                                          ? 'text-blue-600 dark:text-blue-400 font-bold'
                                          : 'text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 font-medium'
                                      }`}
                                    >
                                      <div className="flex items-center gap-1">
                                        {sub.name}
                                        {isCategoryLocked(sub.id) && (
                                          <Lock size={12} className="text-amber-500" />
                                        )}
                                      </div>
                                      {selectedCategory === sub.id && (
                                        <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-blue-500 rounded-full" />
                                      )}
                                    </button>
                                  ))}
                                </div>
                              </>
                            )}
                          </div>
                        ) : (
                          '未知分类'
                        )}
                      </h2>

                      <span className="px-2 py-0.5 text-xs font-semibold bg-blue-100 dark:bg-blue-900/30 text-blue-600 dark:text-blue-300 rounded-full">
                        {displayedLinks.length}
                      </span>
                    </div>

                    {selectedCategory !== 'all' &&
                      !isCategoryLocked(selectedCategory) &&
                      (isSortingMode === selectedCategory ? (
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={saveSorting}
                            className="flex items-center gap-1 px-3 py-1.5 bg-green-600 hover:bg-green-700 text-white text-xs font-medium rounded-full transition-colors"
                          >
                            <Save size={14} />
                            <span>保存顺序</span>
                          </button>
                          <button
                            type="button"
                            onClick={cancelSorting}
                            className="px-3 py-1.5 bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300 text-xs font-medium rounded-full hover:bg-slate-300 dark:hover:bg-slate-600 transition-all"
                          >
                            取消
                          </button>
                        </div>
                      ) : (
                        <div className="flex gap-2 flex-wrap">
                          <button
                            type="button"
                            onClick={toggleBatchEditMode}
                            className={`flex items-center gap-1 px-3 py-1.5 text-white text-xs font-medium rounded-full transition-colors ${
                              isBatchEditMode
                                ? 'bg-red-600 hover:bg-red-700'
                                : 'bg-blue-600 hover:bg-blue-700'
                            }`}
                          >
                            {isBatchEditMode ? '取消' : '批量编辑'}
                          </button>

                          {isBatchEditMode ? (
                            <>
                              <button
                                type="button"
                                onClick={handleBatchDelete}
                                className="flex items-center gap-1 px-3 py-1.5 bg-red-600 hover:bg-red-700 text-white text-xs font-medium rounded-full transition-colors"
                              >
                                <Trash2 size={14} />
                                <span>批量删除</span>
                              </button>
                              <button
                                type="button"
                                onClick={handleSelectAll}
                                className="flex items-center gap-1 px-3 py-1.5 bg-green-600 hover:bg-green-700 text-white text-xs font-medium rounded-full transition-colors"
                              >
                                <CheckSquare size={14} />
                                <span>
                                  {displayedLinks.length > 0 &&
                                  selectedLinks.size === displayedLinks.length
                                    ? '取消全选'
                                    : '全选'}
                                </span>
                              </button>
                              <div className="relative" ref={batchMoveRef}>
                                <button
                                  type="button"
                                  onClick={() => setIsBatchMoveMenuOpen((v) => !v)}
                                  className="flex items-center gap-1 px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium rounded-full transition-colors"
                                >
                                  <Upload size={14} />
                                  <span>批量移动</span>
                                </button>
                                {isBatchMoveMenuOpen && (
                                  <div className="absolute top-full right-0 mt-1 w-56 bg-white dark:bg-slate-800 rounded-lg shadow-lg border border-slate-200 dark:border-slate-700 z-20 max-h-[360px] overflow-y-auto no-scrollbar">
                                    {batchMoveTargets.map((cat) => (
                                      <button
                                        key={cat.id}
                                        type="button"
                                        onClick={() => handleBatchMove(cat.id)}
                                        className="w-full text-left px-4 py-2.5 text-xs text-slate-700 dark:text-slate-300 hover:bg-blue-50 dark:hover:bg-blue-900/30 border-b border-slate-100 dark:border-slate-700 last:border-0 transition-colors"
                                      >
                                        {cat.displayName}
                                      </button>
                                    ))}
                                  </div>
                                )}
                              </div>
                            </>
                          ) : (
                            <button
                              type="button"
                              onClick={() => startSorting(selectedCategory)}
                              className="flex items-center gap-1 px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium rounded-full transition-colors"
                            >
                              <GripVertical size={14} />
                              <span>排序</span>
                            </button>
                          )}
                        </div>
                      ))}
                  </div>

                  {displayedLinks.length === 0 ? (
                    <div className="flex flex-col items-center justify-center py-20 text-slate-400 border-2 border-dashed border-slate-200 dark:border-slate-700 rounded-xl">
                      {selectedCategory !== 'all' && isCategoryLocked(selectedCategory) ? (
                        <>
                          <Lock size={40} className="text-amber-400 mb-4" />
                          <p>该目录已锁定</p>
                          <button
                            type="button"
                            onClick={() => {
                              const locked = getLockedAncestor(currentSelectedCategoryObj);
                              if (locked) setCatAuthModalData(locked);
                            }}
                            className="mt-4 px-4 py-2 bg-amber-500 hover:bg-amber-600 text-white rounded-lg transition-colors"
                          >
                            输入密码解锁
                          </button>
                        </>
                      ) : (
                        <>
                          <Search size={40} className="opacity-30 mb-4" />
                          <p>没有找到相关内容</p>
                          {selectedCategory !== 'all' && (
                            <button
                              type="button"
                              onClick={() =>
                                requireAuthenticatedAction(() => {
                                  setEditingLink(undefined);
                                  setIsModalOpen(true);
                                })
                              }
                              className="mt-4 text-blue-500 hover:underline"
                            >
                              添加一个?
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  ) : isSortingMode === selectedCategory ? (
                    <DndContext
                      sensors={sensors}
                      collisionDetection={closestCorners}
                      onDragEnd={handleDragEnd}
                    >
                      <SortableContext
                        items={displayedLinks.map((l) => l.id)}
                        strategy={rectSortingStrategy}
                      >
                        <div className={gridClass}>
                          {displayedLinks.map((link) => (
                            <SortableLinkCard
                              key={link.id}
                              link={link}
                              isDetailedView={isDetailedView}
                            />
                          ))}
                        </div>
                      </SortableContext>
                    </DndContext>
                  ) : (
                    <div className={gridClass}>
                      {displayedLinks.map((link) => (
                        <LinkCard
                          key={link.id}
                          link={link}
                          isDetailedView={isDetailedView}
                          isBatchEditMode={isBatchEditMode}
                          isSelected={selectedLinks.has(link.id)}
                          isUnassignedHighlight={
                            isParentWithSubCats && link.categoryId === selectedCategory
                          }
                          onToggleSelect={toggleLinkSelection}
                          onContextMenu={handleContextMenu}
                          onEdit={handleOpenEditLink}
                        />
                      ))}
                    </div>
                  )}
                </section>
              )}

              {/* 3. 其他目录的站内搜索结果 */}
              {activeInternalQuery && selectedCategory !== 'all' && (
                <section className="mt-8 pt-8 border-t-2 border-slate-200 dark:border-slate-700">
                  <h2 className="text-sm font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-2 mb-4">
                    <FolderSearch size={16} />
                    其他目录搜索结果
                    <span className="ml-2 px-2 py-0.5 text-xs font-medium bg-purple-100 dark:bg-purple-900/30 text-purple-600 dark:text-purple-300 rounded-full">
                      {otherResultsTotal}
                    </span>
                  </h2>

                  {otherResultsTotal > 0 ? (
                    Object.entries(otherCategoryResults).map(([catId, catLinks]) => {
                      const category = categoryById.get(catId);
                      if (!category) return null;
                      const parent = category.parentId
                        ? categoryById.get(category.parentId)
                        : undefined;

                      return (
                        <div key={catId} className="mb-6 last:mb-0">
                          <div className="flex items-center gap-2 mb-3">
                            <h3 className="text-sm font-semibold text-slate-700 dark:text-slate-300">
                              {parent ? `${parent.name} / ${category.name}` : category.name}
                            </h3>
                            <span className="px-2 py-0.5 text-xs font-medium bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-400 rounded-full">
                              {catLinks.length}
                            </span>
                          </div>
                          <div className={gridClass}>
                            {catLinks.map((link) => (
                              <LinkCard
                                key={link.id}
                                link={link}
                                isDetailedView={isDetailedView}
                                isBatchEditMode={false}
                                isSelected={false}
                                isUnassignedHighlight={false}
                                onToggleSelect={toggleLinkSelection}
                                onContextMenu={handleContextMenu}
                                onEdit={handleOpenEditLink}
                              />
                            ))}
                          </div>
                        </div>
                      );
                    })
                  ) : (
                    <div className="flex flex-col items-center justify-center py-12 text-slate-400 border-2 border-dashed border-slate-200 dark:border-slate-700 rounded-xl">
                      <Search size={36} className="opacity-30 mb-3" />
                      <p className="text-sm">其他目录中没有找到相关内容</p>
                    </div>
                  )}
                </section>
              )}
            </div>
          </main>

          <LinkModal
            isOpen={isModalOpen}
            onClose={() => {
              setIsModalOpen(false);
              setEditingLink(undefined);
              setPrefillLink(undefined);
            }}
            onSave={editingLink ? handleEditLink : handleAddLink}
            onDelete={editingLink ? requestDeleteLink : undefined}
            categories={categories}
            initialData={editingLink || prefillLink}
            isEditing={Boolean(editingLink)}
            aiConfig={aiConfig}
            defaultCategoryId={selectedCategory !== 'all' ? selectedCategory : undefined}
            isAuthenticated={isAuthenticated}
          />

          <ContextMenu
            isOpen={contextMenu.isOpen}
            position={contextMenu.position}
            isPinned={Boolean(contextMenu.link?.pinned)}
            onClose={closeContextMenu}
            onCopyLink={copyLinkToClipboard}
            onShowQRCode={showQRCode}
            onEditLink={editLinkFromContextMenu}
            onDeleteLink={deleteLinkFromContextMenu}
            onTogglePin={togglePinFromContextMenu}
          />
        </>
      )}
    </div>
  );
}

export default App;
