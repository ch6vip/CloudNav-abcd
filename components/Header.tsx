import React, { useEffect, useRef, useState } from 'react';
import {
  Search,
  Plus,
  Moon,
  Sun,
  Menu,
  Cloud,
  Settings,
  LogOut,
  ExternalLink,
  X,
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

const getSourceIconUrl = (source: ExternalSearchSource): string => {
  const host = getSafeHostname(source.url.replaceAll('{query}', 'test'));
  if (!host) return FALLBACK_SEARCH_ICON_DATA_URL;
  return buildFaviconUrl(host);
};

const Header: React.FC<HeaderProps> = React.memo(
  ({
    searchMode,
    searchQuery,
    onSearchQueryChange,
    onSearchModeChange,
    externalSearchSources,
    selectedSearchSource,
    onSelectSearchSource,
    onExecuteExternalSearch,
    onOpenSearchConfig,
    cardStyle,
    onViewModeChange,
    darkMode,
    onToggleTheme,
    isAuthenticated,
    onOpenLogin,
    onLogout,
    onOpenAddLink,
    onOpenSidebar,
  }) => {
    const [isMobileSearchOpen, setIsMobileSearchOpen] = useState(false);
    const [showSearchSourcePopup, setShowSearchSourcePopup] = useState(false);
    const [hoveredSearchSource, setHoveredSearchSource] =
      useState<ExternalSearchSource | null>(null);
    const [isIconHovered, setIsIconHovered] = useState(false);
    const [isPopupHovered, setIsPopupHovered] = useState(false);
    const hideTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

    useEffect(() => {
      if (isIconHovered || isPopupHovered) {
        if (hideTimeoutRef.current) {
          clearTimeout(hideTimeoutRef.current);
          hideTimeoutRef.current = null;
        }
        setShowSearchSourcePopup(true);
      } else {
        if (hideTimeoutRef.current) clearTimeout(hideTimeoutRef.current);
        hideTimeoutRef.current = setTimeout(() => {
          setShowSearchSourcePopup(false);
          setHoveredSearchSource(null);
        }, 120);
      }
      return () => {
        if (hideTimeoutRef.current) clearTimeout(hideTimeoutRef.current);
      };
    }, [isIconHovered, isPopupHovered]);

    const activeSource = hoveredSearchSource || selectedSearchSource;
    const enabledSources = externalSearchSources.filter((s) => s.enabled);

    return (
      <header className="h-16 px-4 lg:px-8 flex items-center justify-between bg-white/80 dark:bg-slate-800/80 backdrop-blur-md border-b border-slate-200 dark:border-slate-700 sticky top-0 z-10 shrink-0">
        <div className="flex items-center gap-3 flex-1 min-w-0">
          <button
            type="button"
            onClick={onOpenSidebar}
            className="lg:hidden p-2 -ml-2 text-slate-600 dark:text-slate-300"
            aria-label="打开菜单"
          >
            <Menu size={24} />
          </button>

          <div className="flex items-center gap-3 flex-1 min-w-0">
            <button
              type="button"
              onClick={() => setIsMobileSearchOpen((v) => !v)}
              className="sm:hidden p-2 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 rounded-full transition-colors"
              title="搜索"
              aria-label="切换搜索框"
            >
              <Search size={20} />
            </button>

            <div
              className={`${
                isMobileSearchOpen ? 'flex' : 'hidden'
              } md:flex items-center gap-1.5 flex-shrink-0`}
            >
              <div className="flex items-center bg-slate-100 dark:bg-slate-700 rounded-full p-1">
                <button
                  type="button"
                  onClick={() => onSearchModeChange('internal')}
                  className={`px-2.5 sm:px-3 py-1 text-xs font-medium rounded-full transition-all flex items-center justify-center min-h-[24px] ${
                    searchMode === 'internal'
                      ? 'bg-white dark:bg-slate-600 text-blue-600 dark:text-blue-400 shadow-sm'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-800 dark:hover:text-slate-100'
                  }`}
                  title="站内搜索"
                >
                  站内
                </button>
                <button
                  type="button"
                  onClick={() => onSearchModeChange('external')}
                  className={`px-2.5 sm:px-3 py-1 text-xs font-medium rounded-full transition-all flex items-center justify-center min-h-[24px] ${
                    searchMode === 'external'
                      ? 'bg-white dark:bg-slate-600 text-blue-600 dark:text-blue-400 shadow-sm'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-800 dark:hover:text-slate-100'
                  }`}
                  title="站外搜索"
                >
                  站外
                </button>
              </div>

              {searchMode === 'external' && (
                <button
                  type="button"
                  onClick={onOpenSearchConfig}
                  className="p-1.5 text-slate-400 hover:text-blue-500 hover:bg-slate-100 dark:hover:bg-slate-700 rounded-full transition-colors"
                  title="管理搜索源"
                  aria-label="管理搜索源"
                >
                  <Settings size={14} />
                </button>
              )}
            </div>

            <div
              className={`relative w-full max-w-lg ${
                isMobileSearchOpen ? 'block' : 'hidden'
              } sm:block`}
            >
              {searchMode === 'external' && showSearchSourcePopup && enabledSources.length > 0 && (
                <div
                  className="absolute left-0 top-full mt-2 w-full bg-white dark:bg-slate-800 rounded-lg shadow-lg border border-slate-200 dark:border-slate-700 p-3 z-50"
                  onMouseEnter={() => setIsPopupHovered(true)}
                  onMouseLeave={() => setIsPopupHovered(false)}
                >
                  <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
                    {enabledSources.map((source) => (
                      <button
                        key={source.id}
                        type="button"
                        onClick={() => {
                          onSelectSearchSource(source);
                          setShowSearchSourcePopup(false);
                          setHoveredSearchSource(null);
                        }}
                        onMouseEnter={() => setHoveredSearchSource(source)}
                        onMouseLeave={() => setHoveredSearchSource(null)}
                        className={`px-2 py-2 text-sm rounded-md hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 flex items-center gap-1.5 justify-center ${
                          selectedSearchSource?.id === source.id
                            ? 'bg-blue-50 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400 font-medium'
                            : ''
                        }`}
                      >
                        <img
                          src={getSourceIconUrl(source)}
                          alt={source.name}
                          loading="lazy"
                          className="w-4 h-4 shrink-0"
                          onError={(e) => {
                            (e.currentTarget as HTMLImageElement).src =
                              FALLBACK_SEARCH_ICON_DATA_URL;
                          }}
                        />
                        <span className="truncate">{source.name}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <button
                type="button"
                className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 cursor-pointer flex items-center justify-center"
                onMouseEnter={() => searchMode === 'external' && setIsIconHovered(true)}
                onMouseLeave={() => setIsIconHovered(false)}
                onClick={() => {
                  if (searchMode === 'external') {
                    setShowSearchSourcePopup((v) => !v);
                  }
                }}
                aria-label="切换搜索引擎"
              >
                {searchMode === 'internal' ? (
                  <Search size={16} />
                ) : activeSource ? (
                  <img
                    src={getSourceIconUrl(activeSource)}
                    alt={activeSource.name}
                    className="w-4 h-4"
                    onError={(e) => {
                      (e.currentTarget as HTMLImageElement).src = FALLBACK_SEARCH_ICON_DATA_URL;
                    }}
                  />
                ) : (
                  <Search size={16} />
                )}
              </button>

              <input
                type="text"
                placeholder={
                  searchMode === 'internal'
                    ? '搜索站内书签...'
                    : selectedSearchSource
                      ? `在 ${selectedSearchSource.name} 搜索...`
                      : '搜索站外内容...'
                }
                value={searchQuery}
                onChange={(e) => onSearchQueryChange(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && searchMode === 'external') {
                    onExecuteExternalSearch();
                  }
                }}
                className="w-full pl-9 pr-16 py-2 rounded-full bg-slate-100 dark:bg-slate-700/50 border-none text-sm focus:ring-2 focus:ring-blue-500 dark:text-white placeholder-slate-400 outline-none transition-all"
                style={{ fontSize: '16px' }}
                inputMode="search"
                enterKeyHint="search"
              />

              {searchMode === 'external' && searchQuery.trim() && (
                <button
                  type="button"
                  onClick={onExecuteExternalSearch}
                  className="absolute right-9 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-blue-500"
                  title="执行站外搜索"
                  aria-label="执行站外搜索"
                >
                  <ExternalLink size={14} />
                </button>
              )}

              {searchQuery.trim() && (
                <button
                  type="button"
                  onClick={() => onSearchQueryChange('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 w-6 h-6 flex items-center justify-center rounded-full bg-slate-200 dark:bg-slate-600 text-slate-500 dark:text-slate-300 hover:bg-red-100 dark:hover:bg-red-900/30 hover:text-red-500 dark:hover:text-red-400 transition-all"
                  title="清空搜索"
                  aria-label="清空搜索"
                >
                  <X size={12} strokeWidth={2.5} />
                </button>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <div
            className={`${
              isMobileSearchOpen ? 'hidden' : 'flex'
            } lg:flex items-center bg-slate-100 dark:bg-slate-700 rounded-full p-1`}
          >
            <button
              type="button"
              onClick={() => onViewModeChange('simple')}
              className={`px-3 py-1 text-xs font-medium rounded-full transition-all ${
                cardStyle === 'simple'
                  ? 'bg-white dark:bg-slate-600 text-blue-600 dark:text-blue-400 shadow-sm'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-800 dark:hover:text-slate-100'
              }`}
              title="简约版视图"
            >
              简约
            </button>
            <button
              type="button"
              onClick={() => onViewModeChange('detailed')}
              className={`px-3 py-1 text-xs font-medium rounded-full transition-all ${
                cardStyle === 'detailed'
                  ? 'bg-white dark:bg-slate-600 text-blue-600 dark:text-blue-400 shadow-sm'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-800 dark:hover:text-slate-100'
              }`}
              title="详情版视图"
            >
              详情
            </button>
          </div>

          <button
            type="button"
            onClick={onToggleTheme}
            className={`${
              isMobileSearchOpen ? 'hidden' : 'flex'
            } lg:flex p-2 rounded-full text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700`}
            aria-label="切换深浅色主题"
            title={darkMode ? '切换浅色模式' : '切换深色模式'}
          >
            {darkMode ? <Sun size={18} /> : <Moon size={18} />}
          </button>

          <div className={`${isMobileSearchOpen ? 'hidden' : 'flex'}`}>
            {!isAuthenticated ? (
              <button
                type="button"
                onClick={onOpenLogin}
                className="flex items-center gap-2 bg-slate-200 dark:bg-slate-700 hover:bg-slate-300 dark:hover:bg-slate-600 px-3 py-1.5 rounded-full text-xs font-medium transition-colors"
              >
                <Cloud size={14} /> <span className="hidden sm:inline">登录</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={onLogout}
                className="flex items-center gap-2 bg-slate-200 dark:bg-slate-700 hover:bg-slate-300 dark:hover:bg-slate-600 px-3 py-1.5 rounded-full text-xs font-medium transition-colors"
              >
                <LogOut size={14} /> <span className="hidden sm:inline">退出</span>
              </button>
            )}
          </div>

          <div className={`${isMobileSearchOpen ? 'hidden' : 'flex'}`}>
            <button
              type="button"
              onClick={onOpenAddLink}
              className="flex items-center gap-2 bg-blue-600 hover:bg-blue-700 text-white px-3 py-2 rounded-full text-sm font-medium shadow-lg shadow-blue-500/30 transition-colors"
            >
              <Plus size={16} /> <span className="hidden sm:inline">添加</span>
            </button>
          </div>
        </div>
      </header>
    );
  }
);

Header.displayName = 'Header';

export default Header;
