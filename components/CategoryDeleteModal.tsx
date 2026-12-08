import React, { useEffect, useMemo, useState } from 'react';
import { X, Trash2 } from 'lucide-react';
import { Category } from '../types';

interface CategoryDeleteModalProps {
  isOpen: boolean;
  onClose: () => void;
  categoryName: string;
  categories: Category[];
  categoryId: string;
  onConfirm: (mode: 'migrate' | 'delete_all', targetCategoryId?: string) => void;
}

const CategoryDeleteModal: React.FC<CategoryDeleteModalProps> = ({
  isOpen,
  onClose,
  categoryName,
  categories,
  categoryId,
  onConfirm,
}) => {
  const [mode, setMode] = useState<'migrate' | 'delete_all'>('migrate');

  const availableCategories = useMemo(() => {
    const targetCat = categories.find((c) => c.id === categoryId);
    const isParent = Boolean(targetCat && !targetCat.parentId);
    return categories.filter((c) => {
      if (c.id === categoryId) return false;
      if (isParent && c.parentId === categoryId) return false;
      return true;
    });
  }, [categories, categoryId]);

  const computeDefaultTarget = (list: Category[]): string => {
    if (list.some((c) => c.id === 'common')) return 'common';
    return list[0]?.id || '';
  };

  const [targetCategoryId, setTargetCategoryId] = useState<string>(() =>
    computeDefaultTarget(availableCategories)
  );

  // 每次打开弹窗或目标分类变更时同步默认迁移分类，防止残留旧值
  useEffect(() => {
    if (!isOpen) return;
    if (availableCategories.length === 0) {
      setMode('delete_all');
      setTargetCategoryId('');
    } else {
      setMode('migrate');
      setTargetCategoryId(computeDefaultTarget(availableCategories));
    }
  }, [isOpen, categoryId, availableCategories]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  const groupedOptions = useMemo(() => {
    const parents = availableCategories.filter((c) => !c.parentId);
    // 将 common 排在最前，同时保留其下属二级分类选项
    parents.sort((a, b) => {
      if (a.id === 'common') return -1;
      if (b.id === 'common') return 1;
      return 0;
    });
    const parentIdSet = new Set(parents.map((p) => p.id));
    const orphans = availableCategories.filter(
      (c) => c.parentId && !parentIdSet.has(c.parentId)
    );
    return { parents, orphans };
  }, [availableCategories]);

  if (!isOpen) return null;

  const canMigrate = availableCategories.length > 0;

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
    >
      <div
        className="bg-white dark:bg-slate-800 rounded-2xl shadow-2xl w-full max-w-md overflow-hidden border border-slate-200 dark:border-slate-700"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex justify-between items-start p-6">
          <div className="flex gap-4">
            <div className="p-3 bg-red-50 dark:bg-red-900/20 rounded-xl text-red-500">
              <Trash2 size={24} />
            </div>
            <div>
              <h3 className="text-xl font-bold text-slate-900 dark:text-white">删除分类</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                即将删除 &ldquo;{categoryName}&rdquo;
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 hover:bg-slate-100 dark:hover:bg-slate-700 rounded-full transition-colors"
            aria-label="关闭"
          >
            <X className="w-5 h-5 text-slate-400" />
          </button>
        </div>

        <div className="px-6 py-2 space-y-4">
          {canMigrate && (
            <>
              <div
                onClick={() => setMode('migrate')}
                className={`p-4 rounded-xl border-2 transition-all cursor-pointer ${
                  mode === 'migrate'
                    ? 'border-blue-500 bg-blue-50/50 dark:bg-blue-900/20'
                    : 'border-slate-100 dark:border-slate-700 hover:border-slate-200 dark:hover:border-slate-600'
                }`}
              >
                <div className="flex items-center gap-3">
                  <div
                    className={`w-5 h-5 rounded-full border-2 flex items-center justify-center ${
                      mode === 'migrate'
                        ? 'border-blue-500'
                        : 'border-slate-300 dark:border-slate-600'
                    }`}
                  >
                    {mode === 'migrate' && (
                      <div className="w-2.5 h-2.5 rounded-full bg-blue-500" />
                    )}
                  </div>
                  <div>
                    <div className="font-semibold text-slate-900 dark:text-white">
                      迁移当前分类下的网站后删除
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      当前分类（含子分类）下的网站会移动到目标分类
                    </div>
                  </div>
                </div>
              </div>

              {mode === 'migrate' && (
                <div className="px-2">
                  <select
                    value={targetCategoryId}
                    onChange={(e) => setTargetCategoryId(e.target.value)}
                    className="w-full p-2.5 rounded-xl border-2 border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-sm focus:ring-2 focus:ring-blue-500 outline-none"
                  >
                    {groupedOptions.parents.map((parent) => (
                      <React.Fragment key={parent.id}>
                        <option value={parent.id}>{parent.name}</option>
                        {availableCategories
                          .filter((c) => c.parentId === parent.id)
                          .map((sub) => (
                            <option key={sub.id} value={sub.id}>
                              {parent.name} / {sub.name}
                            </option>
                          ))}
                      </React.Fragment>
                    ))}
                    {groupedOptions.orphans.map((cat) => (
                      <option key={cat.id} value={cat.id}>
                        {cat.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </>
          )}

          <div
            onClick={() => setMode('delete_all')}
            className={`p-4 rounded-xl border-2 transition-all cursor-pointer ${
              mode === 'delete_all'
                ? 'border-red-500 bg-red-50/50 dark:bg-red-900/20'
                : 'border-slate-100 dark:border-slate-700 hover:border-slate-200 dark:hover:border-slate-600'
            }`}
          >
            <div className="flex items-center gap-3">
              <div
                className={`w-5 h-5 rounded-full border-2 flex items-center justify-center ${
                  mode === 'delete_all'
                    ? 'border-red-500'
                    : 'border-slate-300 dark:border-slate-600'
                }`}
              >
                {mode === 'delete_all' && (
                  <div className="w-2.5 h-2.5 rounded-full bg-red-500" />
                )}
              </div>
              <div>
                <div className="font-semibold text-red-500">连同分类一起删除</div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  分类（含子分类）下的网站会一起删除
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="p-6 flex justify-end gap-3 mt-2">
          <button
            type="button"
            onClick={onClose}
            className="px-6 py-2.5 rounded-xl text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors font-medium"
          >
            取消
          </button>
          <button
            type="button"
            onClick={() =>
              onConfirm(mode, mode === 'migrate' ? targetCategoryId : undefined)
            }
            disabled={mode === 'migrate' && !targetCategoryId}
            className={`px-6 py-2.5 rounded-xl text-white font-medium transition-all shadow-lg disabled:opacity-50 ${
              mode === 'delete_all'
                ? 'bg-red-600 hover:bg-red-700 shadow-red-500/30'
                : 'bg-blue-600 hover:bg-blue-700 shadow-blue-500/30'
            }`}
          >
            确认删除
          </button>
        </div>
      </div>
    </div>
  );
};

export default CategoryDeleteModal;
