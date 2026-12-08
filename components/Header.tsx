import React, { useEffect, useRef, useState } from 'react';
import {
  Check, Cloud, ExternalLink, LogOut, Menu, Moon, Plus, Search, Settings, Sun, X,
} from 'lucide-react';
import { ExternalSearchSource, SearchMode, SiteSettings } from '../types';
import { FALLBACK_SEARCH_ICON_DATA_URL } from '../shared/constants';
import { buildFaviconUrl, getSafeHostname } from '../shared/url';

interface HeaderProps {
  searchMode: SearchMode;
  searchQuery: string;
  onSearchQueryChange: (q: string) => void;
  onSearchModeChange: (mode: SearchMode) => void;
  externalSearchSources: ExternalSearchSource[];
  selectedSearchSource: ExternalSearchSource | null;
  onSelectSearchSource: (source: ExternalSearchSource) => void;
  onExecuteExternalSearch: () => void;
  onOpenSearchConfig: () => void;
  cardStyle: SiteSettings['cardStyle'];
  onViewModeChange: (style: SiteSettings['cardStyle']) => void;
  darkMode: boolean;
  onToggleTheme: () => void;
  isAuthenticated: boolean;
  onOpenLogin: () => void;
  onLogout: () => void;
  onOpenAddLink: () => void;
  onOpenSidebar: () => void;
}

const sourceFavicon = (s: ExternalSearchSource) => {
  const host = getSafeHostname(s.url.replaceAll('{query}', 'test'));
  return host ? buildFaviconUrl(host) : FALLBACK_SEARCH_ICON_DATA_URL;
};

const Header: React.FC<HeaderProps> = React.memo(
  ({
    searchMode, searchQuery, onSearchQueryChange, onSearchModeChange,
    externalSearchSources, selectedSearchSource, onSelectSearchSource,
    onExecuteExternalSearch, onOpenSearchConfig, cardStyle, onViewModeChange,
    darkMode, onToggleTheme, isAuthenticated, onOpenLogin, onLogout, onOpenAddLink, onOpenSidebar,
  }) => {
    const [mobileSearch, setMobileSearch] = useState(false);
    const [popupOpen, setPopupOpen] = useState(false);
    const [hoveredSource, setHoveredSource] = useState<ExternalSearchSource | null>(null);
    const inputRef = useRef<HTMLInputElement>(null);
    const searchWrapRef = useRef<HTMLDivElement>(null);

    // 全局 Ctrl/Cmd + K 快速聚焦搜索框
    useEffect(() => {
      const onKey = (e: KeyboardEvent) => {
        if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
          e.preventDefault();
          setMobileSearch(true);
          requestAnimationFrame(() => inputRef.current?.focus());
        }
      };
      window.addEventListener('keydown', onKey);
      return () => window.removeEventListener('keydown', onKey);
    }, []);

    useEffect(() => {
      if (!popupOpen) return;
      const onDown = (e: MouseEvent) =>
        searchWrapRef.current && !searchWrapRef.current.contains(e.target as Node) && setPopupOpen(false);
      document.addEventListener('mousedown', onDown);
      return () => document.removeEventListener('mousedown', onDown);
    }, [popupOpen]);

    const activeSource = hoveredSource || selectedSearchSource;
    const enabledSources = externalSearchSources.filter((s) => s.enabled);

    return (
      <header className="h-16 px-4 lg:px-8 flex items-center justify-between gap-3 glass-surface border-x-0 border-t-0 sticky top-0 z-20 shrink-0">
        <div className="flex items-center gap-2.5 flex-1 min-w-0">
          <button type="button" onClick={onOpenSidebar} className="lg:hidden btn-ghost p-2 -ml-1.5 rounded-xl" aria-label="打开菜单">
            <Menu size={22} />
          </button>

          <button
            type="button"
            onClick={() => setMobileSearch((v) => !v)}
            className="sm:hidden btn-ghost p-2 rounded-xl"
            title="搜索"
            aria-label="切换搜索框"
          >
            <Search size={19} />
          </button>

          <div className={`${mobileSearch ? 'flex' : 'hidden'} md:flex items-center gap-1.5 shrink-0`}>
            <div className="seg-track">
              {(['internal', 'external'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => onSearchModeChange(m)}
                  className={`seg-item ${searchMode === m ? 'seg-active' : ''}`}
                  title={m === 'internal' ? '站内搜索' : '站外搜索'}
                >
                  {m === 'internal' ? '站内' : '站外'}
                </button>
              ))}
            </div>
            {searchMode === 'external' && (
              <button type="button" onClick={onOpenSearchConfig} className="btn-ghost p-1.5 rounded-full" title="管理搜索源" aria-label="管理搜索源">
                <Settings size={14} />
              </button>
            )}
          </div>

          {/* Spotlight 命令式搜索栏 */}
          <div ref={searchWrapRef} className={`relative w-full max-w-lg ${mobileSearch ? 'block' : 'hidden'} sm:block`}>
            <div className="relative flex items-center rounded-full bg-slate-100/90 dark:bg-white/[0.06] border border-slate-200/80 dark:border-white/[0.08] focus-within:bg-white dark:focus-within:bg-slate-800/90 focus-within:border-blue-500/60 focus-within:ring-4 focus-within:ring-blue-500/15 transition-all">
              <button
                type="button"
                onClick={() => searchMode === 'external' && setPopupOpen((v) => !v)}
                className="pl-3.5 pr-2 py-2 text-slate-400 hover:text-blue-500 flex items-center justify-center shrink-0"
                aria-label="切换搜索引擎"
                title={searchMode === 'external' ? '点击切换搜索引擎' : '站内搜索'}
              >
                {searchMode === 'internal' || !activeSource ? (
                  <Search size={16} />
                ) : (
                  <img
                    src={sourceFavicon(activeSource)}
                    alt={activeSource.name}
                    className="w-4 h-4 rounded-sm"
                    onError={(e) => { (e.currentTarget as HTMLImageElement).src = FALLBACK_SEARCH_ICON_DATA_URL; }}
                  />
                )}
              </button>

              <input
                ref={inputRef}
                type="text"
                value={searchQuery}
                onChange={(e) => onSearchQueryChange(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && searchMode === 'external' && onExecuteExternalSearch()}
                placeholder={
                  searchMode === 'internal'
                    ? '搜索站内书签...'
                    : selectedSearchSource ? `在 ${selectedSearchSource.name} 搜索...` : '搜索站外内容...'
                }
                className="w-full py-2 pr-16 bg-transparent text-sm text-slate-900 dark:text-slate-100 placeholder-slate-400 outline-none"
                style={{ fontSize: '15px' }}
                inputMode="search"
                enterKeyHint="search"
              />

              <div className="absolute right-2 flex items-center gap-1">
                {!searchQuery && (
                  <kbd className="hidden md:inline-flex items-center px-1.5 py-0.5 text-[10px] font-mono text-slate-400 bg-white/80 dark:bg-white/[0.07] border border-slate-200/80 dark:border-white/10 rounded-md">
                    ⌘K
                  </kbd>
                )}
                {searchMode === 'external' && searchQuery.trim() && (
                  <button type="button" onClick={onExecuteExternalSearch} className="btn-ghost p-1 rounded-full" title="执行站外搜索" aria-label="执行站外搜索">
                    <ExternalLink size={14} />
                  </button>
                )}
                {searchQuery.trim() && (
                  <button
                    type="button"
                    onClick={() => onSearchQueryChange('')}
                    className="w-5 h-5 rounded-full bg-slate-200/90 dark:bg-white/10 text-slate-500 hover:bg-rose-500 hover:text-white flex items-center justify-center transition-colors"
                    title="清空搜索"
                    aria-label="清空搜索"
                  >
                    <X size={11} strokeWidth={2.5} />
                  </button>
                )}
              </div>
            </div>

            {searchMode === 'external' && popupOpen && enabledSources.length > 0 && (
              <div className="absolute left-0 top-full mt-2 w-full glass-popover rounded-2xl p-2.5 z-50 animate-[scaleIn_120ms_ease-out]">
                <div className="flex items-center justify-between px-1.5 pb-2 mb-2 border-b border-slate-200/70 dark:border-white/[0.08]">
                  <span className="text-[11px] font-medium text-slate-400">选择搜索引擎</span>
                  <button
                    type="button"
                    onClick={() => { setPopupOpen(false); onOpenSearchConfig(); }}
                    className="text-[11px] text-blue-500 hover:underline flex items-center gap-1"
                  >
                    <Settings size={11} /> 管理
                  </button>
                </div>
                <div className="grid grid-cols-3 sm:grid-cols-5 gap-1.5">
                  {enabledSources.map((s) => {
                    const active = selectedSearchSource?.id === s.id;
                    return (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => { onSelectSearchSource(s); setPopupOpen(false); setHoveredSource(null); }}
                        onMouseEnter={() => setHoveredSource(s)}
                        onMouseLeave={() => setHoveredSource(null)}
                        className={`px-2 py-2 rounded-xl text-xs flex items-center justify-center gap-1.5 transition-all ${
                          active
                            ? 'bg-blue-500/15 text-blue-600 dark:text-blue-300 font-semibold ring-1 ring-blue-500/30'
                            : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.08]'
                        }`}
                      >
                        <img
                          src={sourceFavicon(s)}
                          alt={s.name}
                          loading="lazy"
                          className="w-3.5 h-3.5 shrink-0"
                          onError={(e) => { (e.currentTarget as HTMLImageElement).src = FALLBACK_SEARCH_ICON_DATA_URL; }}
                        />
                        <span className="truncate">{s.name}</span>
                        {active && <Check size={11} className="shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* 右侧控制组 */}
        <div className={`${mobileSearch ? 'hidden' : 'flex'} lg:flex items-center gap-2 shrink-0`}>
          <div className="seg-track">
            {([['simple', '简约'], ['detailed', '详情']] as const).map(([style, label]) => (
              <button
                key={style}
                type="button"
                onClick={() => onViewModeChange(style)}
                className={`seg-item ${cardStyle === style ? 'seg-active' : ''}`}
                title={`${label}版视图`}
              >
                {label}
              </button>
            ))}
          </div>

          <button type="button" onClick={onToggleTheme} className="btn-ghost p-2 rounded-full" aria-label="切换深浅色主题" title={darkMode ? '切换浅色模式' : '切换深色模式'}>
            {darkMode ? <Sun size={18} /> : <Moon size={18} />}
          </button>

          {!isAuthenticated ? (
            <button type="button" onClick={onOpenLogin} className="btn-secondary rounded-full px-3 py-1.5 text-xs">
              <Cloud size={14} /> <span className="hidden sm:inline">登录</span>
            </button>
          ) : (
            <button type="button" onClick={onLogout} className="btn-secondary rounded-full px-3 py-1.5 text-xs">
              <LogOut size={14} /> <span className="hidden sm:inline">退出</span>
            </button>
          )}

          <button type="button" onClick={onOpenAddLink} className="btn-primary rounded-full px-3.5 py-1.5 text-xs sm:text-sm">
            <Plus size={16} /> <span className="hidden sm:inline">添加</span>
          </button>
        </div>
      </header>
    );
  }
);

Header.displayName = 'Header';
export default Header;
