import React, { useState } from 'react';
import {
  Upload,
  CloudCog,
  Settings,
  Lock,
  Loader2,
  CheckCircle2,
  AlertCircle,
  GitFork,
  ChevronRight,
  ChevronDown,
} from 'lucide-react';
import { Category, SyncStatus } from '../types';
import { APP_VERSION, GITHUB_REPO_URL } from '../shared/constants';
import Icon from './Icon';

interface SidebarProps {
  navTitle: string;
  sidebarOpen: boolean;
  onCloseSidebar: () => void;
  topCategories: Category[];
  subCategoriesByParent: Map<string, Category[]>;
  selectedCategory: string;
  onSelectAll: () => void;
  onSelectCategory: (cat: Category) => void;
  isCategoryLocked: (catId: string) => boolean;
  isAuthenticated: boolean;
  syncStatus: SyncStatus;
  onOpenCatManager: () => void;
  onOpenImport: () => void;
  onOpenBackup: () => void;
  onOpenSettings: () => void;
}

const Sidebar: React.FC<SidebarProps> = React.memo(
  ({
    navTitle,
    sidebarOpen,
    onCloseSidebar,
    topCategories,
    subCategoriesByParent,
    selectedCategory,
    onSelectAll,
    onSelectCategory,
    isCategoryLocked,
    isAuthenticated,
    syncStatus,
    onOpenCatManager,
    onOpenImport,
    onOpenBackup,
    onOpenSettings,
  }) => {
    const [hoveredCategory, setHoveredCategory] = useState<string | null>(null);
    const [hoveredCategoryTop, setHoveredCategoryTop] = useState<number>(0);
    // 移动端/触屏手风琴展开状态，解决纯 hover 二级目录无法操作的问题
    const [expandedMobileIds, setExpandedMobileIds] = useState<Set<string>>(new Set());

    const toggleMobileExpand = (catId: string, e: React.MouseEvent) => {
      e.stopPropagation();
      setExpandedMobileIds((prev) => {
        const next = new Set(prev);
        if (next.has(catId)) next.delete(catId);
        else next.add(catId);
        return next;
      });
    };

    return (
      <>
        {sidebarOpen && (
          <div
            className="fixed inset-0 z-20 bg-black/50 lg:hidden backdrop-blur-sm"
            onClick={onCloseSidebar}
          />
        )}

        <aside
          className={`fixed lg:static inset-y-0 left-0 z-50 w-64 transform transition-transform duration-300 ease-in-out bg-white dark:bg-slate-800 border-r border-slate-200 dark:border-slate-700 flex flex-col ${
            sidebarOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
          }`}
        >
          <div className="h-16 flex items-center px-6 border-b border-slate-100 dark:border-slate-700 shrink-0">
            <span className="text-xl font-bold bg-gradient-to-r from-blue-500 to-purple-500 bg-clip-text text-transparent truncate">
              {navTitle || 'CloudNav'}
            </span>
          </div>

          <div
            className="flex-1 overflow-y-auto py-4 space-y-1 scrollbar-hide"
            onScroll={() => setHoveredCategory(null)}
          >
            <div className="px-4">
              <button
                type="button"
                onClick={onSelectAll}
                className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl transition-all ${
                  selectedCategory === 'all'
                    ? 'bg-blue-50 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400 font-medium'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-700'
                }`}
              >
                <div className="p-1">
                  <Icon name="LayoutGrid" size={18} />
                </div>
                <span>置顶网站</span>
              </button>
            </div>

            <div className="flex items-center justify-between pt-4 pb-2 px-8">
              <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
                分类目录
              </span>
              <button
                type="button"
                onClick={onOpenCatManager}
                className="p-1 text-slate-400 hover:text-blue-500 hover:bg-slate-100 dark:hover:bg-slate-700 rounded"
                title="管理分类"
                aria-label="管理分类"
              >
                <Settings size={14} />
              </button>
            </div>

            {topCategories.map((cat) => {
              const isLocked = isCategoryLocked(cat.id);
              const subCats = subCategoriesByParent.get(cat.id) || [];
              const hasActiveChild = subCats.some((sc) => sc.id === selectedCategory);
              const isActive = selectedCategory === cat.id || hasActiveChild;
              const isMobileExpanded = expandedMobileIds.has(cat.id) || hasActiveChild;

              return (
                <div
                  key={cat.id}
                  className="relative px-4"
                  onMouseEnter={(e) => {
                    setHoveredCategory(cat.id);
                    const rect = e.currentTarget.getBoundingClientRect();
                    setHoveredCategoryTop(
                      Math.min(rect.top, Math.max(16, window.innerHeight - 240))
                    );
                  }}
                  onMouseLeave={() => setHoveredCategory(null)}
                >
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => onSelectCategory(cat)}
                      className={`flex-1 flex items-center gap-3 px-4 py-2.5 rounded-xl transition-all group min-w-0 ${
                        isActive
                          ? 'bg-blue-50 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400 font-medium'
                          : 'text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-700'
                      }`}
                    >
                      <div
                        className={`p-1.5 rounded-lg transition-colors flex items-center justify-center shrink-0 ${
                          selectedCategory === cat.id
                            ? 'bg-blue-100 dark:bg-blue-800'
                            : 'bg-slate-100 dark:bg-slate-800'
                        }`}
                      >
                        {isLocked ? (
                          <Lock size={16} className="text-amber-500" />
                        ) : (
                          <Icon name={cat.icon} size={16} />
                        )}
                      </div>
                      <span className="truncate flex-1 text-left">{cat.name}</span>
                      {isActive && (
                        <div className="w-1.5 h-1.5 rounded-full bg-blue-500 shrink-0" />
                      )}
                      {subCats.length > 0 && (
                        <ChevronRight
                          size={14}
                          className="hidden lg:block text-slate-400 group-hover:text-blue-500 shrink-0"
                        />
                      )}
                    </button>

                    {subCats.length > 0 && (
                      <button
                        type="button"
                        onClick={(e) => toggleMobileExpand(cat.id, e)}
                        className="lg:hidden p-2 text-slate-400 hover:text-blue-500 rounded-lg"
                        aria-label={`展开 ${cat.name} 子分类`}
                      >
                        {isMobileExpanded ? (
                          <ChevronDown size={14} />
                        ) : (
                          <ChevronRight size={14} />
                        )}
                      </button>
                    )}
                  </div>

                  {/* 移动端/触屏手风琴二级分类 */}
                  {subCats.length > 0 && isMobileExpanded && (
                    <div className="lg:hidden mt-1 ml-6 pl-3 border-l border-slate-200 dark:border-slate-700 space-y-0.5">
                      {subCats.map((subCat) => {
                        const isSubLocked = isCategoryLocked(subCat.id);
                        return (
                          <button
                            key={subCat.id}
                            type="button"
                            onClick={() => onSelectCategory(subCat)}
                            className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm transition-colors text-left ${
                              selectedCategory === subCat.id
                                ? 'bg-blue-50 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400 font-medium'
                                : 'text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-700'
                            }`}
                          >
                            {isSubLocked ? (
                              <Lock size={13} className="text-amber-500 shrink-0" />
                            ) : (
                              <Icon name={subCat.icon} size={13} className="shrink-0" />
                            )}
                            <span className="truncate">{subCat.name}</span>
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {/* 桌面端二级分类悬浮菜单 */}
                  {hoveredCategory === cat.id && subCats.length > 0 && (
                    <div
                      className="fixed left-64 w-[180px] bg-white dark:bg-slate-800 rounded-xl shadow-xl border border-slate-200 dark:border-slate-700 py-2 z-[60] hidden lg:block max-h-[60vh] overflow-y-auto"
                      style={{ top: hoveredCategoryTop }}
                    >
                      <div className="absolute -left-4 top-0 bottom-0 w-4 bg-transparent" />
                      <div className="px-4 py-1 mb-1 border-b border-slate-100 dark:border-slate-700">
                        <span className="font-bold text-xs text-slate-400 uppercase tracking-wider truncate block">
                          {cat.name} / 二级分类
                        </span>
                      </div>
                      {subCats.map((subCat) => {
                        const isSubLocked = isCategoryLocked(subCat.id);
                        return (
                          <button
                            key={subCat.id}
                            type="button"
                            onClick={() => {
                              setHoveredCategory(null);
                              onSelectCategory(subCat);
                            }}
                            className={`w-full flex items-center gap-3 px-4 py-2 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors text-left ${
                              selectedCategory === subCat.id
                                ? 'text-blue-600 dark:text-blue-400 font-medium'
                                : 'text-slate-600 dark:text-slate-400'
                            }`}
                          >
                            {isSubLocked ? (
                              <Lock size={14} className="text-amber-500 shrink-0" />
                            ) : (
                              <Icon name={subCat.icon} size={14} className="shrink-0" />
                            )}
                            <span className="text-sm truncate">{subCat.name}</span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          <div className="p-4 border-t border-slate-100 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-800/50 shrink-0">
            <div className="grid grid-cols-3 gap-2 mb-2">
              <button
                type="button"
                onClick={onOpenImport}
                className="flex flex-col items-center justify-center gap-1 p-2 text-xs text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-700 rounded-lg border border-slate-200 dark:border-slate-600 transition-all"
                title="导入书签"
              >
                <Upload size={14} />
                <span>导入</span>
              </button>

              <button
                type="button"
                onClick={onOpenBackup}
                className="flex flex-col items-center justify-center gap-1 p-2 text-xs text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-700 rounded-lg border border-slate-200 dark:border-slate-600 transition-all"
                title="备份与恢复"
              >
                <CloudCog size={14} />
                <span>备份</span>
              </button>

              <button
                type="button"
                onClick={onOpenSettings}
                className="flex flex-col items-center justify-center gap-1 p-2 text-xs text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-700 rounded-lg border border-slate-200 dark:border-slate-600 transition-all"
                title="设置"
              >
                <Settings size={14} />
                <span>设置</span>
              </button>
            </div>

            <div className="flex items-center justify-between text-xs px-2 mt-2">
              <div className="flex items-center gap-1 text-slate-400">
                {syncStatus === 'saving' && (
                  <Loader2 className="animate-spin w-3 h-3 text-blue-500" />
                )}
                {syncStatus === 'saved' && (
                  <CheckCircle2 className="w-3 h-3 text-green-500" />
                )}
                {syncStatus === 'error' && (
                  <AlertCircle className="w-3 h-3 text-red-500" />
                )}
                {isAuthenticated ? (
                  <span className="text-green-600 dark:text-green-400">已同步</span>
                ) : (
                  <span className="text-amber-500">离线</span>
                )}
              </div>

              <a
                href={GITHUB_REPO_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 transition-colors"
                title="Fork this project on GitHub"
              >
                <GitFork size={14} />
                <span>Fork 项目 {APP_VERSION}</span>
              </a>
            </div>
          </div>
        </aside>
      </>
    );
  }
);

Sidebar.displayName = 'Sidebar';

export default Sidebar;
