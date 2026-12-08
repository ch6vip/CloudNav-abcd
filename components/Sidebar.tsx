import React, { useState } from 'react';
import {
  ChevronDown, ChevronRight, CloudCog, Compass, GitFork,
  Loader2, Lock, Settings, Upload,
} from 'lucide-react';
import { Category, SyncStatus } from '../types';
import { APP_VERSION, GITHUB_REPO_URL } from '../shared/constants';
import Icon from './Icon';

interface SidebarProps {
  navTitle: string;
  totalLinks: number;
  pinnedCount: number;
  sidebarOpen: boolean;
  onCloseSidebar: () => void;
  topCategories: Category[];
  subCategoriesByParent: Map<string, Category[]>;
  countByCategory: Map<string, number>;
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
    navTitle, totalLinks, pinnedCount, sidebarOpen, onCloseSidebar,
    topCategories, subCategoriesByParent, countByCategory,
    selectedCategory, onSelectAll, onSelectCategory, isCategoryLocked,
    isAuthenticated, syncStatus, onOpenCatManager, onOpenImport, onOpenBackup, onOpenSettings,
  }) => {
    const [hovered, setHovered] = useState<{ id: string; top: number } | null>(null);
    const [expanded, setExpanded] = useState<Set<string>>(new Set());

    const toggleExpand = (id: string, e: React.MouseEvent) => {
      e.stopPropagation();
      setExpanded((prev) => {
        const next = new Set(prev);
        next.has(id) ? next.delete(id) : next.add(id);
        return next;
      });
    };

    const syncDot =
      syncStatus === 'saving' ? 'bg-blue-500 animate-pulse'
        : syncStatus === 'error' ? 'bg-rose-500'
        : isAuthenticated ? 'bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.7)]'
        : 'bg-amber-400';

    return (
      <>
        {sidebarOpen && (
          <div className="fixed inset-0 z-20 bg-slate-950/45 lg:hidden backdrop-blur-sm" onClick={onCloseSidebar} />
        )}

        <aside
          className={`fixed lg:static inset-y-0 left-0 z-50 w-64 glass-surface border-y-0 border-l-0 flex flex-col transform transition-transform duration-300 ease-out ${
            sidebarOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
          }`}
        >
          {/* 品牌头部 */}
          <div className="h-16 px-5 flex items-center gap-3 border-b border-slate-200/70 dark:border-white/[0.06] shrink-0">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-blue-500 via-indigo-500 to-violet-600 text-white flex items-center justify-center shadow-lg shadow-blue-500/25 shrink-0">
              <Compass size={19} />
            </div>
            <div className="min-w-0">
              <div className="text-base font-bold tracking-tight bg-gradient-to-r from-slate-900 to-slate-600 dark:from-white dark:to-slate-300 bg-clip-text text-transparent truncate">
                {navTitle || 'CloudNav'}
              </div>
              <div className="text-[11px] text-slate-400 dark:text-slate-500">
                {totalLinks} 书签 · {topCategories.length} 目录
              </div>
            </div>
          </div>

          {/* 分类列表 */}
          <nav className="flex-1 overflow-y-auto py-3.5 px-3 space-y-1" onScroll={() => setHovered(null)}>
            <button
              type="button"
              onClick={onSelectAll}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm transition-all ${
                selectedCategory === 'all'
                  ? 'bg-gradient-to-r from-blue-500/15 to-indigo-500/10 text-blue-600 dark:text-blue-300 font-semibold ring-1 ring-blue-500/20'
                  : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100/80 dark:hover:bg-white/[0.05]'
              }`}
            >
              <span className={`p-1.5 rounded-lg ${selectedCategory === 'all' ? 'bg-blue-500 text-white shadow-sm' : 'bg-slate-100 dark:bg-white/[0.06]'}`}>
                <Icon name="LayoutGrid" size={15} />
              </span>
              <span className="flex-1 text-left">置顶网站</span>
              {pinnedCount > 0 && (
                <span className="text-[11px] px-1.5 py-0.5 rounded-md bg-slate-200/70 dark:bg-white/[0.08] text-slate-500 dark:text-slate-400">
                  {pinnedCount}
                </span>
              )}
            </button>

            <div className="flex items-center justify-between pt-4 pb-1.5 px-3">
              <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">分类目录</span>
              <button type="button" onClick={onOpenCatManager} className="btn-ghost p-1 rounded-lg" title="管理分类" aria-label="管理分类">
                <Settings size={14} />
              </button>
            </div>

            {topCategories.map((cat) => {
              const locked = isCategoryLocked(cat.id);
              const subs = subCategoriesByParent.get(cat.id) || [];
              const hasActiveSub = subs.some((s) => s.id === selectedCategory);
              const active = selectedCategory === cat.id || hasActiveSub;
              const isOpenMobile = expanded.has(cat.id) || hasActiveSub;
              const count = (countByCategory.get(cat.id) || 0) + subs.reduce((s, c) => s + (countByCategory.get(c.id) || 0), 0);

              return (
                <div
                  key={cat.id}
                  className="relative"
                  onMouseEnter={(e) =>
                    subs.length && setHovered({ id: cat.id, top: Math.min(e.currentTarget.getBoundingClientRect().top, Math.max(16, window.innerHeight - 240)) })
                  }
                  onMouseLeave={() => setHovered(null)}
                >
                  <div className="flex items-center gap-0.5">
                    <button
                      type="button"
                      onClick={() => onSelectCategory(cat)}
                      className={`flex-1 flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm transition-all min-w-0 group ${
                        active
                          ? 'bg-gradient-to-r from-blue-500/15 to-indigo-500/10 text-blue-600 dark:text-blue-300 font-semibold ring-1 ring-blue-500/20'
                          : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100/80 dark:hover:bg-white/[0.05]'
                      }`}
                    >
                      <span className={`p-1.5 rounded-lg shrink-0 ${selectedCategory === cat.id ? 'bg-blue-500 text-white shadow-sm' : 'bg-slate-100 dark:bg-white/[0.06]'}`}>
                        {locked ? <Lock size={14} className={selectedCategory === cat.id ? 'text-white' : 'text-amber-500'} /> : <Icon name={cat.icon} size={14} />}
                      </span>
                      <span className="truncate flex-1 text-left">{cat.name}</span>
                      {!locked && count > 0 && (
                        <span className="text-[11px] text-slate-400 dark:text-slate-500 tabular-nums">{count}</span>
                      )}
                      {subs.length > 0 && <ChevronRight size={13} className="hidden lg:block text-slate-400 group-hover:text-blue-500 shrink-0" />}
                    </button>

                    {subs.length > 0 && (
                      <button type="button" onClick={(e) => toggleExpand(cat.id, e)} className="lg:hidden btn-ghost p-1.5 rounded-lg" aria-label={`展开 ${cat.name}`}>
                        {isOpenMobile ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                      </button>
                    )}
                  </div>

                  {/* 移动端/触屏手风琴子目录 */}
                  {subs.length > 0 && isOpenMobile && (
                    <div className="lg:hidden mt-1 ml-5 pl-3 border-l border-slate-200/80 dark:border-white/10 space-y-0.5">
                      {subs.map((s) => (
                        <button
                          key={s.id}
                          type="button"
                          onClick={() => onSelectCategory(s)}
                          className={`w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs transition-colors ${
                            selectedCategory === s.id
                              ? 'bg-blue-500/10 text-blue-600 dark:text-blue-300 font-medium'
                              : 'text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-white/[0.05]'
                          }`}
                        >
                          {isCategoryLocked(s.id) ? <Lock size={12} className="text-amber-500 shrink-0" /> : <Icon name={s.icon} size={12} className="shrink-0" />}
                          <span className="truncate flex-1 text-left">{s.name}</span>
                        </button>
                      ))}
                    </div>
                  )}

                  {/* 桌面端悬浮二级菜单 */}
                  {hovered?.id === cat.id && subs.length > 0 && (
                    <div
                      className="fixed left-64 w-48 glass-popover rounded-xl p-1.5 z-[60] hidden lg:block max-h-[60vh] overflow-y-auto animate-[scaleIn_120ms_ease-out]"
                      style={{ top: hovered.top }}
                    >
                      <div className="absolute -left-4 inset-y-0 w-4 bg-transparent" />
                      <div className="px-2.5 py-1.5 text-[11px] font-semibold text-slate-400 border-b border-slate-200/70 dark:border-white/[0.08] mb-1 truncate">
                        {cat.name}
                      </div>
                      {subs.map((s) => (
                        <button
                          key={s.id}
                          type="button"
                          onClick={() => { setHovered(null); onSelectCategory(s); }}
                          className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-sm transition-colors ${
                            selectedCategory === s.id
                              ? 'bg-blue-500/10 text-blue-600 dark:text-blue-300 font-medium'
                              : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100/90 dark:hover:bg-white/[0.08]'
                          }`}
                        >
                          {isCategoryLocked(s.id) ? <Lock size={13} className="text-amber-500 shrink-0" /> : <Icon name={s.icon} size={13} className="shrink-0" />}
                          <span className="truncate flex-1 text-left">{s.name}</span>
                          {!isCategoryLocked(s.id) && (countByCategory.get(s.id) || 0) > 0 && (
                            <span className="text-[11px] text-slate-400">{countByCategory.get(s.id)}</span>
                          )}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </nav>

          {/* 底部工具坞 */}
          <div className="p-3 border-t border-slate-200/70 dark:border-white/[0.06] bg-slate-50/50 dark:bg-white/[0.02] shrink-0 space-y-2.5">
            <div className="grid grid-cols-3 gap-1.5">
              {[
                { icon: Upload, label: '导入', title: '导入书签', onClick: onOpenImport },
                { icon: CloudCog, label: '备份', title: '备份与恢复', onClick: onOpenBackup },
                { icon: Settings, label: '设置', title: '设置', onClick: onOpenSettings },
              ].map((act) => (
                <button
                  key={act.label}
                  type="button"
                  onClick={act.onClick}
                  title={act.title}
                  className="flex flex-col items-center justify-center gap-1 py-2 rounded-xl text-[11px] font-medium text-slate-600 dark:text-slate-300 bg-white/80 dark:bg-white/[0.04] hover:bg-white dark:hover:bg-white/[0.09] border border-slate-200/70 dark:border-white/[0.06] transition-all"
                >
                  <act.icon size={14} />
                  <span>{act.label}</span>
                </button>
              ))}
            </div>

            <div className="flex items-center justify-between text-[11px] px-1.5 text-slate-400">
              <div className="flex items-center gap-1.5">
                {syncStatus === 'saving' ? (
                  <Loader2 size={12} className="animate-spin text-blue-500" />
                ) : (
                  <span className={`w-2 h-2 rounded-full ${syncDot}`} />
                )}
                <span className={isAuthenticated ? 'text-emerald-600 dark:text-emerald-400 font-medium' : 'text-amber-500'}>
                  {syncStatus === 'saving' ? '同步中' : isAuthenticated ? '已同步' : '离线'}
                </span>
              </div>
              <a
                href={GITHUB_REPO_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-1 hover:text-slate-700 dark:hover:text-slate-200 transition-colors"
                title="Fork this project on GitHub"
              >
                <GitFork size={12} />
                <span>CloudNav {APP_VERSION}</span>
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
