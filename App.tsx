import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckSquare, FolderSearch, GripVertical, Loader2, Lock, Pin, Plus, Save, Search, Trash2, Upload,
} from 'lucide-react';
import {
  DndContext, DragEndEvent, KeyboardSensor, PointerSensor, closestCorners, useSensor, useSensors,
} from '@dnd-kit/core';
import {
  SortableContext, arrayMove, rectSortingStrategy, sortableKeyboardCoordinates,
} from '@dnd-kit/sortable';
import {
  AIConfig, Category, DEFAULT_CATEGORIES, ExternalSearchSource, INITIAL_LINKS, LinkItem,
  SearchConfig, SearchMode, SiteSettings, SyncStatus, WebDavConfig,
} from './types';
import {
  DEFAULT_AI_CONFIG, DEFAULT_SITE_SETTINGS, STORAGE_KEYS, createDefaultSearchSources,
} from './shared/constants';
import { generateId, getSafeHostname, normalizeHttpUrl } from './shared/url';
import { verifyCategoryPassword } from './shared/passwordHash';
import {
  checkAuthStatus, fetchBatchCachedFavicons, fetchBootstrapData, fetchPublicWebsiteConfig,
  loginWithPassword, logoutSession, saveAIConfigRemote, saveAppData, saveSearchConfigRemote,
  saveWebsiteConfigRemote, verifyAdminPassword, verifyCategoryPasswordRemote,
} from './services/apiClient';
import Icon from './components/Icon';
import LinkModal from './components/LinkModal';
import { LinkCard, SortableLinkCard } from './components/LinkCard';
import Sidebar from './components/Sidebar';
import Header from './components/Header';
import {
  ConfirmModal, ContextMenu, PasswordModal, QRCodeModal, ToastContainer, ToastItem, ToastType,
} from './components/ui';

const CategoryManagerModal = lazy(() => import('./components/CategoryManagerModal'));
const BackupModal = lazy(() => import('./components/BackupModal'));
const ImportModal = lazy(() => import('./components/ImportModal'));
const SettingsModal = lazy(() => import('./components/SettingsModal'));
const SearchConfigModal = lazy(() => import('./components/SearchConfigModal'));

const readJsonLS = <T,>(key: string, fallback: T): T => {
  try {
    const raw = localStorage.getItem(key);
    return raw ? { ...fallback, ...JSON.parse(raw) } : fallback;
  } catch { return fallback; }
};

const ensureCommon = (cats: Category[]) =>
  cats.some((c) => c.id === 'common') ? cats : [{ id: 'common', name: '常用推荐', icon: 'Star' }, ...cats];

const orderVal = (l: LinkItem) => (typeof l.order === 'number' ? l.order : l.createdAt);
const isProtected = (c: Category) => Boolean(c.hasPassword || c.passwordHash || c.password);

const getGreeting = () => {
  const h = new Date().getHours();
  return h < 6 ? '夜深了' : h < 12 ? '早上好' : h < 14 ? '中午好' : h < 18 ? '下午好' : '晚上好';
};

function App() {
  const [links, setLinks] = useState<LinkItem[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [darkMode, setDarkMode] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const [searchMode, setSearchMode] = useState<SearchMode>('external');
  const [externalSources, setExternalSources] = useState<ExternalSearchSource[]>(createDefaultSearchSources);
  const [selectedSource, setSelectedSource] = useState<ExternalSearchSource | null>(null);

  const [unlockedIds, setUnlockedIds] = useState<Set<string>>(new Set());
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [requiresAuth, setRequiresAuth] = useState<boolean | null>(null);
  const [isCheckingAuth, setIsCheckingAuth] = useState(true);
  const [authNotice, setAuthNotice] = useState<string>();
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('idle');

  const [webDavConfig, setWebDavConfig] = useState<WebDavConfig>(() =>
    readJsonLS(STORAGE_KEYS.WEBDAV_CONFIG, { url: 'https://webdav.opendrive.com/', username: '', password: '', enabled: false })
  );
  const [aiConfig, setAiConfig] = useState<AIConfig>(() => readJsonLS(STORAGE_KEYS.AI_CONFIG, DEFAULT_AI_CONFIG));
  const [siteSettings, setSiteSettings] = useState<SiteSettings>(() => {
    const s = readJsonLS(STORAGE_KEYS.SITE_SETTINGS, DEFAULT_SITE_SETTINGS);
    return { ...s, passwordExpiryDays: s.passwordExpiryDays ?? 7 };
  });

  // 统一弹窗状态
  const [activeModal, setActiveModal] = useState<'auth' | 'link' | 'catManager' | 'backup' | 'import' | 'settings' | 'searchConfig' | null>(null);
  const [catAuthTarget, setCatAuthTarget] = useState<Category | null>(null);
  const [editingLink, setEditingLink] = useState<LinkItem | undefined>();
  const [prefillLink, setPrefillLink] = useState<Partial<LinkItem> | undefined>();
  const [qrTarget, setQrTarget] = useState<{ url: string; title: string } | null>(null);
  const [ctxMenu, setCtxMenu] = useState<{ pos: { x: number; y: number }; link: LinkItem } | null>(null);
  const [confirmDlg, setConfirmDlg] = useState<{ title: string; message: string; onConfirm: () => void } | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  // 排序与批量编辑状态
  const [sortScope, setSortScope] = useState<'pinned' | string | null>(null);
  const sortSnapshotRef = useRef<LinkItem[] | null>(null);
  const [batchEdit, setBatchEdit] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [batchMoveOpen, setBatchMoveOpen] = useState(false);
  const batchMoveRef = useRef<HTMLDivElement>(null);

  const notify = useCallback((message: string, type: ToastType = 'info') => {
    const id = generateId();
    setToasts((p) => [...p.slice(-3), { id, message, type }]);
    setTimeout(() => setToasts((p) => p.filter((t) => t.id !== id)), 3000);
  }, []);

  // O(1) 分类索引
  const catById = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);
  const topCategories = useMemo(() => categories.filter((c) => !c.parentId || !catById.has(c.parentId)), [categories, catById]);
  const subsByParent = useMemo(() => {
    const m = new Map<string, Category[]>();
    for (const c of categories) {
      if (c.parentId && catById.has(c.parentId)) {
        const arr = m.get(c.parentId) || [];
        arr.push(c);
        m.set(c.parentId, arr);
      }
    }
    return m;
  }, [categories, catById]);

  const countByCategory = useMemo(() => {
    const m = new Map<string, number>();
    for (const l of links) m.set(l.categoryId, (m.get(l.categoryId) || 0) + 1);
    return m;
  }, [links]);

  const getLockedAncestor = useCallback((cat: Category | undefined): Category | null => {
    let cur = cat;
    const seen = new Set<string>();
    while (cur && !seen.has(cur.id)) {
      seen.add(cur.id);
      if (isProtected(cur) && !unlockedIds.has(cur.id)) return cur;
      cur = cur.parentId ? catById.get(cur.parentId) : undefined;
    }
    return null;
  }, [catById, unlockedIds]);

  const isCategoryLocked = useCallback((id: string) => Boolean(getLockedAncestor(catById.get(id))), [catById, getLockedAncestor]);

  const loadFromLocal = useCallback(() => {
    try {
      const parsed = JSON.parse(localStorage.getItem(STORAGE_KEYS.DATA_CACHE) || 'null');
      if (parsed) {
        const cats = ensureCommon(parsed.categories || DEFAULT_CATEGORIES);
        const ids = new Set(cats.map((c) => c.id));
        setCategories(cats);
        setLinks((parsed.links || INITIAL_LINKS).map((l: LinkItem) => (ids.has(l.categoryId) ? l : { ...l, categoryId: 'common' })));
        return;
      }
    } catch { /* defaults */ }
    setLinks(INITIAL_LINKS);
    setCategories(DEFAULT_CATEGORIES);
  }, []);

  const hydrateFavicons = useCallback(async (items: LinkItem[]) => {
    const hosts = Array.from(new Set(items.map((l) => getSafeHostname(l.url)).filter((h): h is string => Boolean(h))));
    if (!hosts.length) return;
    const iconMap: Record<string, string> = {};
    for (let i = 0; i < hosts.length; i += 100) {
      const res = await fetchBatchCachedFavicons(hosts.slice(i, i + 100));
      if (res.ok && res.data?.icons) Object.assign(iconMap, res.data.icons);
    }
    if (!Object.keys(iconMap).length) return;
    setLinks((prev) => {
      let dirty = false;
      const next = prev.map((l) => {
        const icon = iconMap[getSafeHostname(l.url)?.toLowerCase() || ''];
        if (icon && icon !== l.icon && (!l.icon || l.icon.includes('gstatic.cn') || !icon.includes('gstatic.cn'))) {
          dirty = true;
          return { ...l, icon };
        }
        return l;
      });
      return dirty ? next : prev;
    });
  }, []);

  const syncToCloud = useCallback(async (nextLinks: LinkItem[], nextCats: Category[]) => {
    setSyncStatus('saving');
    const res = await saveAppData(nextLinks, nextCats);
    if (res.status === 401) {
      setIsAuthenticated(false); setSyncStatus('error');
      const msg = res.expired ? '您的登录会话已过期，请重新登录' : '登录状态无效，请重新登录';
      setAuthNotice(msg); setActiveModal('auth'); notify(msg, 'error');
      return;
    }
    if (!res.ok) { setSyncStatus('error'); notify(res.error || '同步失败，已暂存本地', 'error'); return; }
    if (res.data?.categories) {
      setCategories(res.data.categories);
      localStorage.setItem(STORAGE_KEYS.DATA_CACHE, JSON.stringify({ links: nextLinks, categories: res.data.categories }));
    }
    setSyncStatus('saved');
    setTimeout(() => setSyncStatus((s) => (s === 'saved' ? 'idle' : s)), 2000);
  }, [notify]);

  const updateData = useCallback((nextLinks: LinkItem[], nextCats: Category[]) => {
    setLinks(nextLinks);
    setCategories(nextCats);
    localStorage.setItem(STORAGE_KEYS.DATA_CACHE, JSON.stringify({ links: nextLinks, categories: nextCats }));
    if (isAuthenticated) void syncToCloud(nextLinks, nextCats);
  }, [isAuthenticated, syncToCloud]);

  const applyBootstrap = useCallback((data: {
    links: LinkItem[]; categories: Category[]; searchConfig: SearchConfig | null;
    websiteConfig: Partial<SiteSettings> | null; aiConfig: AIConfig | null;
  }, syncIfEmpty: boolean) => {
    if (data.websiteConfig) {
      setSiteSettings((prev) => {
        const next: SiteSettings = {
          ...prev,
          title: data.websiteConfig?.title || prev.title,
          navTitle: data.websiteConfig?.navTitle || prev.navTitle,
          favicon: data.websiteConfig?.favicon || prev.favicon,
          cardStyle: data.websiteConfig?.cardStyle || prev.cardStyle,
          passwordExpiryDays: data.websiteConfig?.passwordExpiryDays ?? prev.passwordExpiryDays,
        };
        localStorage.setItem(STORAGE_KEYS.SITE_SETTINGS, JSON.stringify(next));
        return next;
      });
    }
    if (data.searchConfig && (data.searchConfig.mode || data.searchConfig.externalSources || data.searchConfig.selectedSource)) {
      setSearchMode(data.searchConfig.mode || 'external');
      setExternalSources(data.searchConfig.externalSources?.length ? data.searchConfig.externalSources : createDefaultSearchSources());
      if (data.searchConfig.selectedSource) setSelectedSource(data.searchConfig.selectedSource);
    }
    if (data.aiConfig && Object.keys(data.aiConfig).length) {
      const merged = { ...DEFAULT_AI_CONFIG, ...data.aiConfig };
      setAiConfig(merged);
      localStorage.setItem(STORAGE_KEYS.AI_CONFIG, JSON.stringify(merged));
    }
    if (data.links.length || data.categories.length) {
      const cats = ensureCommon(data.categories);
      setLinks(data.links); setCategories(cats);
      localStorage.setItem(STORAGE_KEYS.DATA_CACHE, JSON.stringify({ links: data.links, categories: cats }));
      void hydrateFavicons(data.links);
    } else {
      loadFromLocal();
      if (syncIfEmpty) {
        const cached = readJsonLS(STORAGE_KEYS.DATA_CACHE, { links: INITIAL_LINKS, categories: DEFAULT_CATEGORIES });
        void saveAppData(cached.links, ensureCommon(cached.categories));
      }
    }
  }, [hydrateFavicons, loadFromLocal]);

  // 启动初始化
  useEffect(() => {
    [STORAGE_KEYS.LEGACY_AUTH_TOKEN, STORAGE_KEYS.LEGACY_LAST_LOGIN, 'authToken'].forEach((k) => localStorage.removeItem(k));
    if (localStorage.getItem(STORAGE_KEYS.THEME) === 'dark' || (!(STORAGE_KEYS.THEME in localStorage) && window.matchMedia('(prefers-color-scheme: dark)').matches)) {
      setDarkMode(true);
      document.documentElement.classList.add('dark');
    }
    const params = new URLSearchParams(window.location.search);
    if (params.get('add_url')) {
      setPrefillLink({ title: params.get('add_title') || '', url: params.get('add_url')!, categoryId: 'common' });
      setEditingLink(undefined);
      setActiveModal('link');
      window.history.replaceState({}, '', window.location.pathname);
    }

    let dead = false;
    (async () => {
      try {
        const authRes = await checkAuthStatus();
        if (dead) return;
        if (!authRes.ok || !authRes.data) { setRequiresAuth(false); setSyncStatus('offline'); loadFromLocal(); return; }
        const { requiresAuth: reqAuth, authenticated, expired } = authRes.data;
        setRequiresAuth(reqAuth); setIsAuthenticated(authenticated);
        if (reqAuth && !authenticated) {
          const pub = await fetchPublicWebsiteConfig();
          if (!dead && pub.ok && pub.data) {
            setSiteSettings((p) => ({ ...p, title: pub.data?.title || p.title, navTitle: pub.data?.navTitle || p.navTitle, favicon: pub.data?.favicon || p.favicon }));
          }
          if (expired) setAuthNotice('您的登录会话已过期，请重新输入密码');
          setActiveModal('auth');
          return;
        }
        const boot = await fetchBootstrapData();
        if (dead) return;
        if (boot.status === 401) { setIsAuthenticated(false); setActiveModal('auth'); return; }
        boot.ok && boot.data ? applyBootstrap(boot.data, false) : loadFromLocal();
      } finally {
        if (!dead) setIsCheckingAuth(false);
      }
    })();
    return () => { dead = true; };
  }, [applyBootstrap, loadFromLocal]);

  useEffect(() => {
    if (siteSettings.title) document.title = siteSettings.title;
    if (siteSettings.favicon) {
      document.querySelectorAll('link[rel="icon"]').forEach((el) => el.remove());
      document.head.appendChild(Object.assign(document.createElement('link'), { rel: 'icon', href: siteSettings.favicon }));
    }
  }, [siteSettings.title, siteSettings.favicon]);

  useEffect(() => {
    if (!batchMoveOpen) return;
    const onDown = (e: MouseEvent) => batchMoveRef.current && !batchMoveRef.current.contains(e.target as Node) && setBatchMoveOpen(false);
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [batchMoveOpen]);

  useEffect(() => {
    if (sortScope && sortScope !== 'pinned') {
      if (sortSnapshotRef.current) { setLinks(sortSnapshotRef.current); sortSnapshotRef.current = null; }
      setSortScope(null);
    }
    setBatchEdit(false); setSelectedIds(new Set()); setBatchMoveOpen(false);
  }, [selectedCategory]);

  const guardAuth = useCallback((fn: () => void) => {
    if (requiresAuth && !isAuthenticated) setActiveModal('auth');
    else fn();
  }, [isAuthenticated, requiresAuth]);

  const handleLogin = useCallback(async (pwd: string) => {
    const res = await loginWithPassword(pwd);
    if (!res.ok) return { ok: false, error: res.status === 401 ? '密码错误，请重试' : res.error || '无法连接服务器' };
    setIsAuthenticated(true); setActiveModal(null); setAuthNotice(undefined); setSyncStatus('saved');
    const boot = await fetchBootstrapData();
    boot.ok && boot.data ? applyBootstrap(boot.data, true) : loadFromLocal();
    notify('登录成功，数据已同步', 'success');
    return { ok: true };
  }, [applyBootstrap, loadFromLocal, notify]);

  const handleLogout = useCallback(async () => {
    await logoutSession();
    setIsAuthenticated(false); setUnlockedIds(new Set()); setSyncStatus('offline');
    if (requiresAuth) { setLinks([]); setCategories([]); setActiveModal('auth'); } else loadFromLocal();
    notify('已退出登录', 'info');
  }, [loadFromLocal, notify, requiresAuth]);

  const handleSaveLink = useCallback((data: Omit<LinkItem, 'id' | 'createdAt'>) => {
    const url = normalizeHttpUrl(data.url);
    if (!url) return notify('URL 格式无效', 'error');
    const maxPin = links.filter((l) => l.pinned && l.id !== editingLink?.id).reduce((m, l) => Math.max(m, l.pinnedOrder ?? -1), -1);

    if (editingLink) {
      updateData(
        links.map((l) => (l.id === editingLink.id ? { ...l, ...data, url, pinnedOrder: data.pinned ? (l.pinnedOrder ?? maxPin + 1) : undefined } : l)),
        categories
      );
      setEditingLink(undefined);
    } else {
      const maxOrd = links.filter((l) => !l.pinned && l.categoryId === data.categoryId).reduce((m, l) => Math.max(m, typeof l.order === 'number' ? l.order : 0), -1);
      updateData([...links, { ...data, url, id: generateId(), createdAt: Date.now(), order: maxOrd + 1, pinnedOrder: data.pinned ? maxPin + 1 : undefined }], categories);
      setPrefillLink(undefined);
    }
  }, [categories, editingLink, links, notify, updateData]);

  const requestDeleteLink = useCallback((id: string) => {
    const target = links.find((l) => l.id === id);
    setConfirmDlg({
      title: '删除链接',
      message: `确定删除“${target?.title || '此链接'}”吗？此操作不可撤销。`,
      onConfirm: () => { setConfirmDlg(null); updateData(links.filter((l) => l.id !== id), categories); notify('链接已删除', 'success'); },
    });
  }, [categories, links, notify, updateData]);

  const saveSearchConfig = useCallback(async (sources: ExternalSearchSource[], mode: SearchMode, picked?: ExternalSearchSource | null) => {
    const enabled = sources.filter((s) => s.enabled);
    let active = picked !== undefined ? picked : selectedSource;
    if (active && !enabled.some((s) => s.id === active?.id)) active = enabled[0] || null;
    setExternalSources(sources); setSearchMode(mode); setSelectedSource(active);
    if (isAuthenticated) await saveSearchConfigRemote({ mode, externalSources: sources, selectedSource: active });
  }, [isAuthenticated, selectedSource]);

  const handleExternalSearch = useCallback(() => {
    const q = searchQuery.trim();
    if (!q || searchMode !== 'external') return;
    const sources = externalSources.length ? externalSources : createDefaultSearchSources();
    if (!externalSources.length) void saveSearchConfig(sources, 'external');
    const src = (selectedSource?.enabled ? selectedSource : null) || sources.find((s) => s.enabled);
    if (src) window.open(src.url.replaceAll('{query}', encodeURIComponent(q)), '_blank', 'noopener,noreferrer');
  }, [externalSources, saveSearchConfig, searchMode, searchQuery, selectedSource]);

  // 过滤与派生列表
  const pinnedLinks = useMemo(
    () => links
      .filter((l) => l.pinned && !isCategoryLocked(l.categoryId))
      .sort((a, b) => (a.pinnedOrder ?? Infinity) - (b.pinnedOrder ?? Infinity) || a.createdAt - b.createdAt),
    [links, isCategoryLocked]
  );

  const internalQ = searchMode === 'internal' ? searchQuery.trim().toLowerCase() : '';
  const scopeIds = useMemo(() => {
    if (selectedCategory === 'all') return null;
    return new Set([selectedCategory, ...(subsByParent.get(selectedCategory) || []).map((s) => s.id)]);
  }, [selectedCategory, subsByParent]);

  const matchesQ = (l: LinkItem, q: string) =>
    l.title.toLowerCase().includes(q) || l.url.toLowerCase().includes(q) || Boolean(l.description?.toLowerCase().includes(q));

  const displayedLinks = useMemo(
    () => links
      .filter((l) => !isCategoryLocked(l.categoryId) && (!internalQ || matchesQ(l, internalQ)) && (!scopeIds || scopeIds.has(l.categoryId)))
      .sort((a, b) => orderVal(a) - orderVal(b)),
    [links, isCategoryLocked, internalQ, scopeIds]
  );

  const otherResults = useMemo(() => {
    if (!internalQ || !scopeIds) return [] as Array<[string, LinkItem[]]>;
    const map = new Map<string, LinkItem[]>();
    for (const l of links) {
      if (scopeIds.has(l.categoryId) || isCategoryLocked(l.categoryId) || !matchesQ(l, internalQ)) continue;
      const arr = map.get(l.categoryId) || [];
      arr.push(l);
      map.set(l.categoryId, arr);
    }
    return Array.from(map.entries()).map(([id, arr]) => [id, arr.sort((a, b) => orderVal(a) - orderVal(b))] as [string, LinkItem[]]);
  }, [links, internalQ, scopeIds, isCategoryLocked]);

  // 拖拽排序（草稿态 + 保存提交 / 取消回滚）
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  const enterSort = (scope: 'pinned' | string) => guardAuth(() => { sortSnapshotRef.current = links; setSortScope(scope); });
  const commitSort = () => { sortSnapshotRef.current = null; updateData(links, categories); setSortScope(null); notify('排序已保存', 'success'); };
  const cancelSort = () => { if (sortSnapshotRef.current) setLinks(sortSnapshotRef.current); sortSnapshotRef.current = null; setSortScope(null); };

  const onDragEnd = (e: DragEndEvent, pinned: boolean) => {
    if (!e.over || e.active.id === e.over.id) return;
    const list = pinned ? pinnedLinks : displayedLinks;
    const from = list.findIndex((l) => l.id === e.active.id);
    const to = list.findIndex((l) => l.id === e.over!.id);
    if (from === -1 || to === -1) return;
    const orderMap = new Map(arrayMove(list, from, to).map((item, idx) => [item.id, idx]));
    setLinks((prev) => prev.map((l) => (orderMap.has(l.id) ? { ...l, [pinned ? 'pinnedOrder' : 'order']: orderMap.get(l.id)! } : l)));
  };

  const toggleSelect = useCallback((id: string) => {
    setSelectedIds((p) => { const n = new Set(p); n.has(id) ? n.delete(id) : n.add(id); return n; });
  }, []);

  const handleCategoryClick = useCallback((cat: Category) => {
    const locked = getLockedAncestor(cat);
    setSidebarOpen(false);
    if (locked) setCatAuthTarget(locked);
    else setSelectedCategory(cat.id);
  }, [getLockedAncestor]);

  const handleDeleteCategory = useCallback((catId: string, mode: 'migrate' | 'delete_all' = 'migrate', targetId = 'common') => {
    guardAuth(() => {
      const del = new Set([catId, ...categories.filter((c) => c.parentId === catId).map((c) => c.id)]);
      const nextCats = categories.filter((c) => !del.has(c.id));
      const nextLinks = mode === 'migrate'
        ? links.map((l) => (del.has(l.categoryId) ? { ...l, categoryId: targetId } : l))
        : links.filter((l) => !del.has(l.categoryId));
      if (del.has(selectedCategory)) setSelectedCategory('all');
      updateData(nextLinks, nextCats);
      notify('分类已删除', 'success');
    });
  }, [categories, guardAuth, links, notify, selectedCategory, updateData]);

  const batchMoveTargets = useMemo(() => {
    const out: Array<{ id: string; label: string }> = [];
    for (const p of topCategories) {
      if (p.id !== selectedCategory) out.push({ id: p.id, label: p.name });
      for (const s of subsByParent.get(p.id) || []) {
        if (s.id !== selectedCategory) out.push({ id: s.id, label: `${p.name} / ${s.name}` });
      }
    }
    return out;
  }, [selectedCategory, subsByParent, topCategories]);

  const detailed = siteSettings.cardStyle === 'detailed';
  const gridCls = detailed
    ? 'grid gap-3.5 grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6'
    : 'grid gap-2.5 grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 xl:grid-cols-8';

  const curCat = selectedCategory !== 'all' ? catById.get(selectedCategory) : undefined;
  const primaryCat = curCat?.parentId ? catById.get(curCat.parentId) || curCat : curCat;
  const primarySubs = primaryCat ? subsByParent.get(primaryCat.id) || [] : [];
  const hasUnassignedHint = Boolean(curCat && !curCat.parentId && (subsByParent.get(curCat.id)?.length || 0) > 0);
  const dateLabel = useMemo(() => new Intl.DateTimeFormat('zh-CN', { month: 'long', day: 'numeric', weekday: 'long' }).format(new Date()), []);

  const renderGrid = (items: LinkItem[], sortable: boolean, isPinned: boolean, allowBatch = false) =>
    sortable ? (
      <DndContext sensors={sensors} collisionDetection={closestCorners} onDragEnd={(e) => onDragEnd(e, isPinned)}>
        <SortableContext items={items.map((l) => l.id)} strategy={rectSortingStrategy}>
          <div className={gridCls}>{items.map((l) => <SortableLinkCard key={l.id} link={l} isDetailedView={detailed} />)}</div>
        </SortableContext>
      </DndContext>
    ) : (
      <div className={gridCls}>
        {items.map((l) => (
          <LinkCard
            key={l.id}
            link={l}
            isDetailedView={detailed}
            isBatchEditMode={allowBatch && batchEdit}
            isSelected={allowBatch && selectedIds.has(l.id)}
            isUnassignedHighlight={allowBatch && hasUnassignedHint && l.categoryId === selectedCategory}
            onToggleSelect={toggleSelect}
            onContextMenu={(e, link) => { e.preventDefault(); e.stopPropagation(); if (!batchEdit) setCtxMenu({ pos: { x: e.clientX, y: e.clientY }, link }); }}
            onEdit={(link) => guardAuth(() => { setEditingLink(link); setActiveModal('link'); })}
          />
        ))}
      </div>
    );

  if (isCheckingAuth) {
    return (
      <div className="flex h-screen app-canvas items-center justify-center text-slate-400">
        <div className="flex flex-col items-center gap-3">
          <Loader2 className="animate-spin text-blue-500" size={30} />
          <span className="text-sm">正在验证访问状态...</span>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-screen overflow-hidden app-canvas text-slate-900 dark:text-slate-50">
      <ToastContainer toasts={toasts} onDismiss={(id) => setToasts((p) => p.filter((t) => t.id !== id))} />
      {confirmDlg && (
        <ConfirmModal isOpen title={confirmDlg.title} message={confirmDlg.message} confirmLabel="确认删除" danger onConfirm={confirmDlg.onConfirm} onCancel={() => setConfirmDlg(null)} />
      )}

      {requiresAuth && !isAuthenticated ? (
        <PasswordModal
          isOpen
          dismissible={false}
          title="身份验证"
          subtitle={authNotice || '请输入部署时设置的 PASSWORD 以同步数据'}
          placeholder="访问密码"
          submitLabel="解锁进入"
          onSubmit={handleLogin}
        />
      ) : (
        <>
          <PasswordModal
            isOpen={activeModal === 'auth'}
            onClose={() => setActiveModal(null)}
            dismissible={!requiresAuth}
            title="身份验证"
            subtitle={authNotice || '请输入部署时设置的 PASSWORD 以同步数据'}
            placeholder="访问密码"
            submitLabel="解锁进入"
            onSubmit={handleLogin}
          />

          <PasswordModal
            isOpen={Boolean(catAuthTarget)}
            onClose={() => setCatAuthTarget(null)}
            variant="amber"
            title={`解锁 “${catAuthTarget?.name || ''}”`}
            subtitle="该目录受密码保护，请输入密码访问"
            placeholder="目录密码"
            submitLabel="解锁"
            onSubmit={async (pwd) => {
              if (!catAuthTarget) return { ok: false };
              let ok = false;
              if (isAuthenticated) {
                const res = await verifyCategoryPasswordRemote(catAuthTarget.id, pwd);
                if (res.ok && typeof res.data?.valid === 'boolean') ok = res.data.valid;
              } else {
                const secret = catAuthTarget.passwordHash || catAuthTarget.password;
                ok = secret ? await verifyCategoryPassword(pwd, secret) : true;
              }
              if (ok) {
                setUnlockedIds((p) => new Set(p).add(catAuthTarget.id));
                setSelectedCategory(catAuthTarget.id);
                setCatAuthTarget(null);
              }
              return { ok, error: '密码错误' };
            }}
          />

          <Suspense fallback={null}>
            {activeModal === 'catManager' && (
              <CategoryManagerModal
                isOpen
                onClose={() => setActiveModal(null)}
                categories={categories}
                onUpdateCategories={(cats) => guardAuth(() => updateData(links, cats))}
                onDeleteCategory={handleDeleteCategory}
                onVerifyPassword={requiresAuth ? async (p) => (await verifyAdminPassword(p)).ok : undefined}
              />
            )}
            {activeModal === 'backup' && (
              <BackupModal
                isOpen
                onClose={() => setActiveModal(null)}
                links={links}
                categories={categories}
                onRestore={(rl, rc) => { updateData(rl, ensureCommon(rc)); setActiveModal(null); notify('备份数据已恢复', 'success'); }}
                webDavConfig={webDavConfig}
                onSaveWebDavConfig={(cfg) => { setWebDavConfig(cfg); localStorage.setItem(STORAGE_KEYS.WEBDAV_CONFIG, JSON.stringify(cfg)); }}
                searchConfig={{ mode: searchMode, externalSources, selectedSource }}
                onRestoreSearchConfig={(cfg) => void saveSearchConfig(cfg.externalSources || createDefaultSearchSources(), cfg.mode || 'external', cfg.selectedSource)}
                aiConfig={aiConfig}
                onRestoreAIConfig={(cfg) => { const m = { ...DEFAULT_AI_CONFIG, ...cfg }; setAiConfig(m); localStorage.setItem(STORAGE_KEYS.AI_CONFIG, JSON.stringify(m)); if (isAuthenticated) void saveAIConfigRemote(m); }}
                siteSettings={siteSettings}
                onRestoreSiteSettings={(s) => { const m = { ...DEFAULT_SITE_SETTINGS, ...s, passwordExpiryDays: s.passwordExpiryDays ?? 7 }; setSiteSettings(m); localStorage.setItem(STORAGE_KEYS.SITE_SETTINGS, JSON.stringify(m)); if (isAuthenticated) void saveWebsiteConfigRemote(m); }}
              />
            )}
            {activeModal === 'import' && (
              <ImportModal
                isOpen
                onClose={() => setActiveModal(null)}
                existingLinks={links}
                categories={categories}
                onImport={(nl, nc) => {
                  const mergedCats = ensureCommon([...categories]);
                  nc.forEach((c) => !mergedCats.some((x) => x.id === c.id || x.name === c.name) && mergedCats.push(c));
                  updateData([...links, ...nl], mergedCats);
                  setActiveModal(null);
                  notify(`成功导入 ${nl.length} 个新书签`, 'success');
                }}
                onImportSearchConfig={(cfg) => void saveSearchConfig(cfg.externalSources || createDefaultSearchSources(), cfg.mode || 'external', cfg.selectedSource)}
                onImportAIConfig={(cfg) => { const m = { ...DEFAULT_AI_CONFIG, ...cfg }; setAiConfig(m); localStorage.setItem(STORAGE_KEYS.AI_CONFIG, JSON.stringify(m)); if (isAuthenticated) void saveAIConfigRemote(m); }}
                onImportSiteSettings={(s) => { const m = { ...DEFAULT_SITE_SETTINGS, ...s, passwordExpiryDays: s.passwordExpiryDays ?? 7 }; setSiteSettings(m); localStorage.setItem(STORAGE_KEYS.SITE_SETTINGS, JSON.stringify(m)); if (isAuthenticated) void saveWebsiteConfigRemote(m); }}
              />
            )}
            {activeModal === 'settings' && (
              <SettingsModal
                isOpen
                onClose={() => setActiveModal(null)}
                config={aiConfig}
                siteSettings={siteSettings}
                onSave={async (cfg, settings) => {
                  setAiConfig(cfg); localStorage.setItem(STORAGE_KEYS.AI_CONFIG, JSON.stringify(cfg));
                  setSiteSettings(settings); localStorage.setItem(STORAGE_KEYS.SITE_SETTINGS, JSON.stringify(settings));
                  if (isAuthenticated) {
                    const [r1, r2] = await Promise.all([saveAIConfigRemote(cfg), saveWebsiteConfigRemote(settings)]);
                    if (!r1.ok || !r2.ok) return notify('部分设置同步失败，已存本地', 'error');
                  }
                  notify('设置已保存', 'success');
                }}
                links={links}
                onUpdateLinks={(nl) => updateData(nl, categories)}
                onNotify={notify}
              />
            )}
            {activeModal === 'searchConfig' && (
              <SearchConfigModal
                isOpen
                onClose={() => setActiveModal(null)}
                sources={externalSources}
                onSave={(sources) => void saveSearchConfig(sources, searchMode)}
              />
            )}
          </Suspense>

          <Sidebar
            navTitle={siteSettings.navTitle}
            totalLinks={links.length}
            pinnedCount={pinnedLinks.length}
            sidebarOpen={sidebarOpen}
            onCloseSidebar={() => setSidebarOpen(false)}
            topCategories={topCategories}
            subCategoriesByParent={subsByParent}
            countByCategory={countByCategory}
            selectedCategory={selectedCategory}
            onSelectAll={() => { setSelectedCategory('all'); setSidebarOpen(false); }}
            onSelectCategory={handleCategoryClick}
            isCategoryLocked={isCategoryLocked}
            isAuthenticated={isAuthenticated}
            syncStatus={syncStatus}
            onOpenCatManager={() => guardAuth(() => setActiveModal('catManager'))}
            onOpenImport={() => guardAuth(() => setActiveModal('import'))}
            onOpenBackup={() => guardAuth(() => setActiveModal('backup'))}
            onOpenSettings={() => setActiveModal('settings')}
          />

          <main className="flex-1 flex flex-col h-full overflow-hidden relative">
            <Header
              searchMode={searchMode}
              searchQuery={searchQuery}
              onSearchQueryChange={setSearchQuery}
              onSearchModeChange={(m) => void saveSearchConfig(m === 'external' && !externalSources.length ? createDefaultSearchSources() : externalSources, m)}
              externalSearchSources={externalSources}
              selectedSearchSource={selectedSource}
              onSelectSearchSource={(src) => {
                void saveSearchConfig(externalSources, searchMode, src);
                if (searchQuery.trim()) window.open(src.url.replaceAll('{query}', encodeURIComponent(searchQuery.trim())), '_blank', 'noopener,noreferrer');
              }}
              onExecuteExternalSearch={handleExternalSearch}
              onOpenSearchConfig={() => setActiveModal('searchConfig')}
              cardStyle={siteSettings.cardStyle}
              onViewModeChange={(cardStyle) => {
                setSiteSettings((p) => { const n = { ...p, cardStyle }; localStorage.setItem(STORAGE_KEYS.SITE_SETTINGS, JSON.stringify(n)); return n; });
              }}
              darkMode={darkMode}
              onToggleTheme={() => {
                const next = !darkMode;
                setDarkMode(next);
                document.documentElement.classList.toggle('dark', next);
                localStorage.setItem(STORAGE_KEYS.THEME, next ? 'dark' : 'light');
              }}
              isAuthenticated={isAuthenticated}
              onOpenLogin={() => setActiveModal('auth')}
              onLogout={() => void handleLogout()}
              onOpenAddLink={() => guardAuth(() => { setEditingLink(undefined); setActiveModal('link'); })}
              onOpenSidebar={() => setSidebarOpen(true)}
            />

            <div className="flex-1 overflow-y-auto px-4 py-6 lg:px-8 lg:py-7 space-y-7">
              {/* 首页置顶专区 + 极简欢迎顶栏 */}
              {selectedCategory === 'all' && !internalQ && (
                <section className="space-y-5">
                  <div className="flex items-end justify-between gap-4 flex-wrap">
                    <div>
                      <div className="text-xs font-medium text-blue-600 dark:text-blue-400">{dateLabel}</div>
                      <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white mt-0.5">
                        {getGreeting()}，欢迎回到 {siteSettings.navTitle || 'CloudNav'}
                      </h1>
                    </div>
                    <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <span className="px-2.5 py-1 rounded-full glass-surface">{links.length} 个书签</span>
                      <span className="px-2.5 py-1 rounded-full glass-surface">{categories.length} 个分类</span>
                    </div>
                  </div>

                  {pinnedLinks.length === 0 ? (
                    <div className="glass-surface rounded-2xl p-10 text-center space-y-3">
                      <Pin size={32} className="mx-auto text-blue-500/40" />
                      <div className="text-sm text-slate-500 dark:text-slate-400">暂无置顶网站，右键任意书签卡片可将其固定到此专区</div>
                      <button type="button" onClick={() => guardAuth(() => { setEditingLink(undefined); setActiveModal('link'); })} className="btn-primary px-4 py-2 text-xs">
                        <Plus size={14} /> 添加第一个书签
                      </button>
                    </div>
                  ) : (
                    <>
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <Pin size={15} className="text-blue-500 fill-blue-500" />
                          <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">置顶 / 常用</h2>
                          <span className="px-2 py-0.5 text-[11px] font-semibold bg-blue-500/10 text-blue-600 dark:text-blue-300 rounded-full">{pinnedLinks.length}</span>
                        </div>
                        {sortScope === 'pinned' ? (
                          <div className="flex gap-2">
                            <button type="button" onClick={commitSort} className="btn-pill bg-emerald-600 hover:bg-emerald-700 text-white"><Save size={13} /> 保存顺序</button>
                            <button type="button" onClick={cancelSort} className="btn-pill btn-secondary">取消</button>
                          </div>
                        ) : (
                          <button type="button" onClick={() => enterSort('pinned')} className="btn-pill btn-secondary"><GripVertical size={13} /> 排序</button>
                        )}
                      </div>
                      {renderGrid(pinnedLinks, sortScope === 'pinned', true)}
                    </>
                  )}
                </section>
              )}

              {/* 分类视图 / 站内搜索结果 */}
              {(selectedCategory !== 'all' || Boolean(internalQ)) && (
                <section className="space-y-5">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-center flex-wrap gap-2">
                      {selectedCategory === 'all' ? (
                        <h2 className="text-lg font-bold dark:text-white">站内搜索结果</h2>
                      ) : primaryCat ? (
                        <div className="flex items-center gap-2.5 flex-wrap">
                          <button
                            type="button"
                            onClick={() => handleCategoryClick(primaryCat)}
                            className={`inline-flex items-center gap-2 text-lg font-bold transition-colors ${
                              selectedCategory === primaryCat.id ? 'text-slate-900 dark:text-white' : 'text-slate-400 hover:text-blue-500'
                            }`}
                          >
                            <Icon name={primaryCat.icon} size={19} className="text-blue-500" />
                            <span>{primaryCat.name}</span>
                            {isCategoryLocked(primaryCat.id) && <Lock size={14} className="text-amber-500" />}
                          </button>
                          {primarySubs.length > 0 && (
                            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pl-2 border-l border-slate-300/80 dark:border-white/10">
                              {primarySubs.map((s) => (
                                <button
                                  key={s.id}
                                  type="button"
                                  onClick={() => handleCategoryClick(s)}
                                  className={`px-3 py-1 rounded-full text-xs font-medium whitespace-nowrap transition-all inline-flex items-center gap-1 ${
                                    selectedCategory === s.id
                                      ? 'bg-blue-500 text-white shadow-sm shadow-blue-500/30'
                                      : 'bg-white/70 dark:bg-white/[0.05] text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-white/[0.1]'
                                  }`}
                                >
                                  {s.name}
                                  {isCategoryLocked(s.id) && <Lock size={11} className={selectedCategory === s.id ? 'text-white' : 'text-amber-500'} />}
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                      ) : (
                        <h2 className="text-lg font-bold">未知分类</h2>
                      )}
                      <span className="px-2 py-0.5 text-[11px] font-semibold bg-blue-500/10 text-blue-600 dark:text-blue-300 rounded-full">{displayedLinks.length}</span>
                    </div>

                    {selectedCategory !== 'all' && !isCategoryLocked(selectedCategory) && (
                      sortScope === selectedCategory ? (
                        <div className="flex gap-2">
                          <button type="button" onClick={commitSort} className="btn-pill bg-emerald-600 hover:bg-emerald-700 text-white"><Save size={13} /> 保存顺序</button>
                          <button type="button" onClick={cancelSort} className="btn-pill btn-secondary">取消</button>
                        </div>
                      ) : (
                        <div className="flex gap-2 flex-wrap">
                          <button
                            type="button"
                            onClick={() => { setBatchEdit((v) => !v); setSelectedIds(new Set()); setBatchMoveOpen(false); }}
                            className={`btn-pill ${batchEdit ? 'bg-rose-600 text-white' : 'btn-secondary'}`}
                          >
                            {batchEdit ? `取消 (${selectedIds.size})` : '批量编辑'}
                          </button>
                          {batchEdit ? (
                            <>
                              <button
                                type="button"
                                onClick={() => guardAuth(() => {
                                  if (!selectedIds.size) return notify('请先选择要删除的链接');
                                  setConfirmDlg({
                                    title: '批量删除',
                                    message: `确定删除选中的 ${selectedIds.size} 个链接吗？`,
                                    onConfirm: () => { setConfirmDlg(null); updateData(links.filter((l) => !selectedIds.has(l.id)), categories); setSelectedIds(new Set()); setBatchEdit(false); notify('批量删除完成', 'success'); },
                                  });
                                })}
                                className="btn-pill bg-rose-600 hover:bg-rose-700 text-white"
                              >
                                <Trash2 size={13} /> 删除
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  const ids = displayedLinks.map((l) => l.id);
                                  setSelectedIds(ids.length && selectedIds.size === ids.length && ids.every((i) => selectedIds.has(i)) ? new Set() : new Set(ids));
                                }}
                                className="btn-pill bg-emerald-600 hover:bg-emerald-700 text-white"
                              >
                                <CheckSquare size={13} /> {displayedLinks.length > 0 && selectedIds.size === displayedLinks.length ? '取消全选' : '全选'}
                              </button>
                              <div className="relative" ref={batchMoveRef}>
                                <button type="button" onClick={() => setBatchMoveOpen((v) => !v)} className="btn-pill bg-blue-600 hover:bg-blue-700 text-white">
                                  <Upload size={13} /> 移动到
                                </button>
                                {batchMoveOpen && (
                                  <div className="absolute top-full right-0 mt-1.5 w-52 glass-popover rounded-xl p-1 z-30 max-h-80 overflow-y-auto">
                                    {batchMoveTargets.map((t) => (
                                      <button
                                        key={t.id}
                                        type="button"
                                        onClick={() => guardAuth(() => {
                                          if (!selectedIds.size) return notify('请先选择要移动的链接');
                                          updateData(links.map((l) => (selectedIds.has(l.id) ? { ...l, categoryId: t.id } : l)), categories);
                                          setSelectedIds(new Set()); setBatchEdit(false); setBatchMoveOpen(false); notify('批量移动完成', 'success');
                                        })}
                                        className="w-full text-left px-3 py-2 rounded-lg text-xs text-slate-700 dark:text-slate-200 hover:bg-blue-500/10 hover:text-blue-600 transition-colors"
                                      >
                                        {t.label}
                                      </button>
                                    ))}
                                  </div>
                                )}
                              </div>
                            </>
                          ) : (
                            <button type="button" onClick={() => enterSort(selectedCategory)} className="btn-pill btn-secondary"><GripVertical size={13} /> 排序</button>
                          )}
                        </div>
                      )
                    )}
                  </div>

                  {displayedLinks.length === 0 ? (
                    <div className="glass-surface rounded-2xl py-16 text-center space-y-3 text-slate-400">
                      {selectedCategory !== 'all' && isCategoryLocked(selectedCategory) ? (
                        <>
                          <Lock size={34} className="mx-auto text-amber-500" />
                          <p className="text-sm">该目录已锁定</p>
                          <button type="button" onClick={() => { const l = getLockedAncestor(curCat); if (l) setCatAuthTarget(l); }} className="btn bg-amber-500 hover:bg-amber-600 text-white px-4 py-2 text-xs">
                            输入密码解锁
                          </button>
                        </>
                      ) : (
                        <>
                          <Search size={34} className="mx-auto opacity-30" />
                          <p className="text-sm">没有找到相关内容</p>
                          {selectedCategory !== 'all' && (
                            <button type="button" onClick={() => guardAuth(() => { setEditingLink(undefined); setActiveModal('link'); })} className="btn-primary px-4 py-2 text-xs">
                              <Plus size={14} /> 添加书签
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  ) : (
                    renderGrid(displayedLinks, sortScope === selectedCategory, false, true)
                  )}
                </section>
              )}

              {/* 其他目录的站内搜索结果 */}
              {internalQ && selectedCategory !== 'all' && (
                <section className="pt-6 border-t border-slate-200/80 dark:border-white/[0.08] space-y-4">
                  <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-500">
                    <FolderSearch size={15} /> 其他目录搜索结果
                    <span className="px-2 py-0.5 rounded-full bg-violet-500/10 text-violet-600 dark:text-violet-300">
                      {otherResults.reduce((s, [, arr]) => s + arr.length, 0)}
                    </span>
                  </div>
                  {otherResults.length ? (
                    otherResults.map(([catId, items]) => {
                      const cat = catById.get(catId);
                      if (!cat) return null;
                      const parent = cat.parentId ? catById.get(cat.parentId) : undefined;
                      return (
                        <div key={catId} className="space-y-2.5">
                          <div className="flex items-center gap-2 text-sm font-semibold text-slate-700 dark:text-slate-300">
                            <span>{parent ? `${parent.name} / ${cat.name}` : cat.name}</span>
                            <span className="text-xs px-2 py-0.5 rounded-full bg-slate-200/70 dark:bg-white/[0.07] text-slate-500">{items.length}</span>
                          </div>
                          {renderGrid(items, false, false)}
                        </div>
                      );
                    })
                  ) : (
                    <div className="glass-surface rounded-2xl py-10 text-center text-sm text-slate-400">其他目录中没有找到相关内容</div>
                  )}
                </section>
              )}
            </div>
          </main>

          <LinkModal
            isOpen={activeModal === 'link'}
            onClose={() => { setActiveModal(null); setEditingLink(undefined); setPrefillLink(undefined); }}
            onSave={handleSaveLink}
            onDelete={editingLink ? requestDeleteLink : undefined}
            categories={categories}
            initialData={editingLink || prefillLink}
            isEditing={Boolean(editingLink)}
            aiConfig={aiConfig}
            defaultCategoryId={selectedCategory !== 'all' ? selectedCategory : undefined}
            isAuthenticated={isAuthenticated}
          />

          <ContextMenu
            isOpen={Boolean(ctxMenu)}
            position={ctxMenu?.pos || { x: 0, y: 0 }}
            isPinned={Boolean(ctxMenu?.link.pinned)}
            onClose={() => setCtxMenu(null)}
            onCopyLink={() => ctxMenu && navigator.clipboard.writeText(ctxMenu.link.url).then(() => notify('链接已复制', 'success')).catch(() => notify('复制失败', 'error'))}
            onShowQRCode={() => ctxMenu && setQrTarget({ url: ctxMenu.link.url, title: ctxMenu.link.title })}
            onEditLink={() => ctxMenu && guardAuth(() => { setEditingLink(ctxMenu.link); setActiveModal('link'); })}
            onDeleteLink={() => ctxMenu && guardAuth(() => requestDeleteLink(ctxMenu.link.id))}
            onTogglePin={() => ctxMenu && guardAuth(() => {
              const id = ctxMenu.link.id;
              const maxPin = links.filter((l) => l.pinned).reduce((m, l) => Math.max(m, l.pinnedOrder ?? -1), -1);
              updateData(links.map((l) => (l.id === id ? { ...l, pinned: !l.pinned, pinnedOrder: !l.pinned ? maxPin + 1 : undefined } : l)), categories);
            })}
          />

          <QRCodeModal isOpen={Boolean(qrTarget)} url={qrTarget?.url || ''} title={qrTarget?.title || ''} onClose={() => setQrTarget(null)} />
        </>
      )}
    </div>
  );
}

export default App;
