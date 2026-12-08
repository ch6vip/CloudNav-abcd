import React, { useEffect, useMemo, useState } from 'react';
import { X, ArrowUp, ArrowDown, Trash2, Edit2, Plus, Check, Lock, Palette } from 'lucide-react';
import { Category } from '../types';
import { generateId } from '../shared/url';
import Icon from './Icon';
import IconSelector from './IconSelector';
import CategoryActionAuthModal from './CategoryActionAuthModal';
import CategoryDeleteModal from './CategoryDeleteModal';

interface CategoryManagerModalProps {
  isOpen: boolean;
  onClose: () => void;
  categories: Category[];
  onUpdateCategories: (newCategories: Category[]) => void;
  onDeleteCategory: (id: string, mode: 'migrate' | 'delete_all', targetId?: string) => void;
  onVerifyPassword?: (password: string) => Promise<boolean>;
}

/**
 * 规范化分类列表：确保所有二级分类紧随其所属一级分类之后，
 * 使排序逻辑在任意数据来源下都保持一致。
 */
const normalizeCategoryOrdering = (list: Category[]): Category[] => {
  const idSet = new Set(list.map((c) => c.id));
  const parents: Category[] = [];
  const childrenByParent = new Map<string, Category[]>();

  for (const cat of list) {
    if (cat.parentId && idSet.has(cat.parentId)) {
      const subs = childrenByParent.get(cat.parentId) || [];
      subs.push(cat);
      childrenByParent.set(cat.parentId, subs);
    } else {
      parents.push(cat.parentId ? { ...cat, parentId: undefined } : cat);
    }
  }

  const ordered: Category[] = [];
  for (const parent of parents) {
    ordered.push(parent);
    const subs = childrenByParent.get(parent.id);
    if (subs) ordered.push(...subs);
  }
  return ordered;
};

const isCatProtected = (cat: Category): boolean =>
  Boolean(cat.hasPassword || cat.passwordHash || cat.password);

const CategoryManagerModal: React.FC<CategoryManagerModalProps> = ({
  isOpen,
  onClose,
  categories,
  onUpdateCategories,
  onDeleteCategory,
  onVerifyPassword,
}) => {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editPassword, setEditPassword] = useState('');
  const [clearEditPassword, setClearEditPassword] = useState(false);
  const [editHasExistingPassword, setEditHasExistingPassword] = useState(false);
  const [editIcon, setEditIcon] = useState('');
  const [editParentId, setEditParentId] = useState<string | undefined>(undefined);

  const [newCatName, setNewCatName] = useState('');
  const [newCatPassword, setNewCatPassword] = useState('');
  const [newCatIcon, setNewCatIcon] = useState('Folder');
  const [newCatParentId, setNewCatParentId] = useState<string | undefined>(undefined);

  const [isIconSelectorOpen, setIsIconSelectorOpen] = useState(false);
  const [iconSelectorTarget, setIconSelectorTarget] = useState<'edit' | 'new' | null>(null);

  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [pendingAction, setPendingAction] = useState<{
    type: 'edit' | 'delete';
    categoryId: string;
    categoryName: string;
  } | null>(null);

  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [deletingCategory, setDeletingCategory] = useState<Category | null>(null);

  const normalizedCategories = useMemo(
    () => normalizeCategoryOrdering(categories),
    [categories]
  );

  const categoryById = useMemo(
    () => new Map(normalizedCategories.map((c) => [c.id, c])),
    [normalizedCategories]
  );

  const subCountByParent = useMemo(() => {
    const counts = new Map<string, number>();
    for (const c of normalizedCategories) {
      if (c.parentId) {
        counts.set(c.parentId, (counts.get(c.parentId) || 0) + 1);
      }
    }
    return counts;
  }, [normalizedCategories]);

  useEffect(() => {
    if (!isOpen) {
      setEditingId(null);
      setIsIconSelectorOpen(false);
      setIsAuthModalOpen(false);
      setPendingAction(null);
      setIsDeleteModalOpen(false);
      setDeletingCategory(null);
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isIconSelectorOpen && !isAuthModalOpen && !isDeleteModalOpen) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, isIconSelectorOpen, isAuthModalOpen, isDeleteModalOpen, onClose]);

  if (!isOpen) return null;

  const handleMove = (index: number, direction: 'up' | 'down') => {
    const list = normalizedCategories;
    const cat = list[index];
    const newCats = [...list];

    if (cat.parentId) {
      const targetIndex = direction === 'up' ? index - 1 : index + 1;
      if (
        targetIndex >= 0 &&
        targetIndex < newCats.length &&
        newCats[targetIndex].parentId === cat.parentId
      ) {
        [newCats[index], newCats[targetIndex]] = [newCats[targetIndex], newCats[index]];
      }
    } else {
      const getBlock = (items: Category[], idx: number) => {
        const p = items[idx];
        const block = [p];
        let i = idx + 1;
        while (i < items.length && items[i].parentId === p.id) {
          block.push(items[i]);
          i++;
        }
        return block;
      };

      const currentBlock = getBlock(list, index);
      if (direction === 'up') {
        let prevParentIdx = -1;
        for (let i = index - 1; i >= 0; i--) {
          if (!list[i].parentId) {
            prevParentIdx = i;
            break;
          }
        }
        if (prevParentIdx !== -1) {
          const prevBlock = getBlock(list, prevParentIdx);
          newCats.splice(
            prevParentIdx,
            prevBlock.length + currentBlock.length,
            ...currentBlock,
            ...prevBlock
          );
        }
      } else {
        let nextParentIdx = -1;
        for (let i = index + currentBlock.length; i < list.length; i++) {
          if (!list[i].parentId) {
            nextParentIdx = i;
            break;
          }
        }
        if (nextParentIdx !== -1) {
          const nextBlock = getBlock(list, nextParentIdx);
          newCats.splice(
            index,
            currentBlock.length + nextBlock.length,
            ...nextBlock,
            ...currentBlock
          );
        }
      }
    }
    onUpdateCategories(newCats);
  };

  const canMoveUp = (index: number) => {
    const list = normalizedCategories;
    const cat = list[index];
    if (index === 0) return false;
    if (cat.parentId) {
      return list[index - 1].parentId === cat.parentId;
    }
    return list.slice(0, index).some((c) => !c.parentId);
  };

  const canMoveDown = (index: number) => {
    const list = normalizedCategories;
    const cat = list[index];
    if (index === list.length - 1) return false;
    if (cat.parentId) {
      return list[index + 1].parentId === cat.parentId;
    }
    return list.slice(index + 1).some((c) => !c.parentId);
  };

  const handlePasswordVerification = async (password: string): Promise<boolean> => {
    if (!onVerifyPassword) return true;
    try {
      return await onVerifyPassword(password);
    } catch {
      return false;
    }
  };

  const startEdit = (cat: Category) => {
    setEditingId(cat.id);
    setEditName(cat.name);
    setEditPassword('');
    setClearEditPassword(false);
    setEditHasExistingPassword(isCatProtected(cat));
    setEditIcon(cat.icon);
    setEditParentId(cat.parentId);
  };

  const handleStartEdit = (cat: Category) => {
    if (!onVerifyPassword) {
      startEdit(cat);
      return;
    }
    setPendingAction({ type: 'edit', categoryId: cat.id, categoryName: cat.name });
    setIsAuthModalOpen(true);
  };

  const handleDeleteClick = (cat: Category) => {
    if (!onVerifyPassword) {
      setDeletingCategory(cat);
      setIsDeleteModalOpen(true);
      return;
    }
    setPendingAction({ type: 'delete', categoryId: cat.id, categoryName: cat.name });
    setIsAuthModalOpen(true);
  };

  const handleAuthSuccess = () => {
    if (!pendingAction) return;
    const cat = categoryById.get(pendingAction.categoryId);
    if (cat) {
      if (pendingAction.type === 'edit') {
        startEdit(cat);
      } else {
        setDeletingCategory(cat);
        setIsDeleteModalOpen(true);
      }
    }
    setIsAuthModalOpen(false);
    setPendingAction(null);
  };

  const handleConfirmDelete = (mode: 'migrate' | 'delete_all', targetCategoryId?: string) => {
    if (deletingCategory) {
      onDeleteCategory(deletingCategory.id, mode, targetCategoryId);
      setIsDeleteModalOpen(false);
      setDeletingCategory(null);
    }
  };

  const saveEdit = () => {
    if (!editingId || !editName.trim()) return;

    const hasChildren = (subCountByParent.get(editingId) || 0) > 0;
    const safeParentId = hasChildren ? undefined : editParentId;

    const updatedCats = normalizedCategories.map((c) => {
      if (c.id !== editingId) return c;
      const next: Category = {
        ...c,
        name: editName.trim(),
        icon: editIcon,
        parentId: safeParentId,
      };

      if (clearEditPassword) {
        delete next.password;
        delete next.passwordHash;
        next.hasPassword = false;
        next.clearPassword = true;
      } else if (editPassword.trim()) {
        next.password = editPassword.trim();
        delete next.passwordHash;
        next.hasPassword = true;
        delete next.clearPassword;
      }
      return next;
    });

    onUpdateCategories(normalizeCategoryOrdering(updatedCats));
    setEditingId(null);
  };

  const handleAdd = () => {
    if (!newCatName.trim()) return;
    const trimmedPwd = newCatPassword.trim();
    const newCat: Category = {
      id: generateId(),
      name: newCatName.trim(),
      icon: newCatIcon,
      ...(trimmedPwd ? { password: trimmedPwd, hasPassword: true } : {}),
      parentId: newCatParentId,
    };

    onUpdateCategories(normalizeCategoryOrdering([...normalizedCategories, newCat]));
    setNewCatName('');
    setNewCatPassword('');
    setNewCatIcon('Folder');
    setNewCatParentId(undefined);
  };

  const openIconSelector = (target: 'edit' | 'new') => {
    setIconSelectorTarget(target);
    setIsIconSelectorOpen(true);
  };

  const handleIconSelect = (iconName: string) => {
    if (iconSelectorTarget === 'edit') {
      setEditIcon(iconName);
    } else if (iconSelectorTarget === 'new') {
      setNewCatIcon(iconName);
    }
    setIsIconSelectorOpen(false);
    setIconSelectorTarget(null);
  };

  const topLevelCategories = normalizedCategories.filter((c) => !c.parentId);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
    >
      <div
        className="bg-white dark:bg-slate-800 rounded-2xl shadow-2xl w-full max-w-xl overflow-hidden border border-slate-200 dark:border-slate-700 flex flex-col max-h-[85vh]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex justify-between items-center p-4 border-b border-slate-200 dark:border-slate-700">
          <h3 className="text-lg font-semibold dark:text-white">分类管理</h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1 hover:bg-slate-100 dark:hover:bg-slate-700 rounded-full transition-colors"
            aria-label="关闭"
          >
            <X className="w-5 h-5 dark:text-slate-400" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-2">
          {normalizedCategories.map((cat, index) => {
            const hasChildren = (subCountByParent.get(cat.id) || 0) > 0;
            const parentCat = cat.parentId ? categoryById.get(cat.parentId) : undefined;
            const catProtected = isCatProtected(cat);

            return (
              <div
                key={cat.id}
                className={`flex flex-col p-3 bg-slate-50 dark:bg-slate-700/50 rounded-lg group gap-2 transition-all ${
                  cat.parentId ? 'ml-8 border-l-2 border-blue-200 dark:border-blue-900/50' : ''
                }`}
              >
                <div className="flex items-center gap-2">
                  <div className="flex flex-col gap-1 mr-1">
                    <button
                      type="button"
                      onClick={() => handleMove(index, 'up')}
                      disabled={!canMoveUp(index)}
                      className="p-0.5 text-slate-400 hover:text-blue-500 disabled:opacity-30"
                      title="上移"
                    >
                      <ArrowUp size={14} />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleMove(index, 'down')}
                      disabled={!canMoveDown(index)}
                      className="p-0.5 text-slate-400 hover:text-blue-500 disabled:opacity-30"
                      title="下移"
                    >
                      <ArrowDown size={14} />
                    </button>
                  </div>

                  <div className="flex-1 min-w-0">
                    {editingId === cat.id ? (
                      <div className="flex flex-col gap-2">
                        <div className="flex items-center gap-2">
                          <Icon name={editIcon} size={16} />
                          <input
                            type="text"
                            value={editName}
                            onChange={(e) => setEditName(e.target.value)}
                            className="flex-1 p-1.5 px-2 text-sm rounded border border-blue-500 dark:bg-slate-800 dark:text-white outline-none"
                            placeholder="分类名称"
                            autoFocus
                          />
                          <button
                            type="button"
                            className="p-1 text-slate-400 hover:text-blue-600 transition-colors"
                            onClick={() => openIconSelector('edit')}
                            title="选择图标"
                          >
                            <Palette size={16} />
                          </button>
                        </div>

                        <div className="flex items-center gap-2">
                          <Lock size={14} className="text-slate-400 shrink-0" />
                          <input
                            type="password"
                            value={editPassword}
                            disabled={clearEditPassword}
                            onChange={(e) => setEditPassword(e.target.value)}
                            className="flex-1 p-1.5 px-2 text-sm rounded border border-blue-500 dark:bg-slate-800 dark:text-white outline-none disabled:opacity-50"
                            placeholder={
                              editHasExistingPassword
                                ? '留空保持原密码，或输入新密码'
                                : '设置访问密码（可选）'
                            }
                          />
                          {editHasExistingPassword && (
                            <label className="flex items-center gap-1 text-xs text-slate-500 dark:text-slate-300 whitespace-nowrap cursor-pointer">
                              <input
                                type="checkbox"
                                checked={clearEditPassword}
                                onChange={(e) => {
                                  setClearEditPassword(e.target.checked);
                                  if (e.target.checked) setEditPassword('');
                                }}
                                className="rounded text-red-500"
                              />
                              移除密码
                            </label>
                          )}
                        </div>

                        <div className="flex items-center gap-2">
                          <span className="text-xs text-slate-400 shrink-0">所属一级分类:</span>
                          <select
                            value={editParentId || ''}
                            disabled={hasChildren}
                            onChange={(e) => setEditParentId(e.target.value || undefined)}
                            className="flex-1 p-1.5 text-xs rounded border border-blue-500 dark:bg-slate-800 dark:text-white outline-none disabled:opacity-50"
                          >
                            <option value="">(无 - 作为一级分类)</option>
                            {topLevelCategories
                              .filter((c) => c.id !== editingId)
                              .map((c) => (
                                <option key={c.id} value={c.id}>
                                  {c.name}
                                </option>
                              ))}
                          </select>
                        </div>
                        {hasChildren && (
                          <span className="text-[11px] text-amber-600 dark:text-amber-400">
                            该分类下有子分类，需先移出或删除子分类后才能降级为二级分类
                          </span>
                        )}
                      </div>
                    ) : (
                      <div className="flex items-center gap-2 min-w-0">
                        <Icon name={cat.icon} size={16} />
                        <span className="font-medium dark:text-slate-200 truncate">
                          {parentCat && (
                            <span className="text-[10px] bg-slate-200 dark:bg-slate-600 px-1 rounded mr-1 text-slate-500 dark:text-slate-300">
                              {parentCat.name} &gt;
                            </span>
                          )}
                          {cat.name}
                        </span>
                        {catProtected && <Lock size={12} className="text-amber-500 shrink-0" />}
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-1 self-start mt-1 shrink-0">
                    {editingId === cat.id ? (
                      <>
                        <button
                          type="button"
                          onClick={saveEdit}
                          className="text-green-600 hover:bg-green-50 dark:hover:bg-slate-600 p-1.5 rounded bg-white dark:bg-slate-800 shadow-sm border border-slate-200 dark:border-slate-600"
                          title="保存"
                        >
                          <Check size={16} />
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
                          className="text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-600 p-1.5 rounded bg-white dark:bg-slate-800 shadow-sm border border-slate-200 dark:border-slate-600"
                          title="取消"
                        >
                          <X size={16} />
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => handleStartEdit(cat)}
                          className="p-1.5 text-slate-400 hover:text-blue-500 hover:bg-slate-200 dark:hover:bg-slate-600 rounded"
                          title="编辑分类"
                        >
                          <Edit2 size={14} />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteClick(cat)}
                          className="p-1.5 text-slate-400 hover:text-red-500 hover:bg-slate-200 dark:hover:bg-slate-600 rounded"
                          title="删除分类"
                        >
                          <Trash2 size={14} />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        <div className="p-4 border-t border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50">
          <label className="text-xs font-semibold text-slate-500 uppercase mb-2 block">
            添加新分类
          </label>
          <div className="flex flex-col gap-2">
            <div className="flex items-center gap-2">
              <Icon name={newCatIcon} size={16} />
              <input
                type="text"
                value={newCatName}
                onChange={(e) => setNewCatName(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleAdd()}
                placeholder="分类名称"
                className="flex-1 p-2 rounded-lg border border-slate-300 dark:border-slate-600 dark:bg-slate-700 dark:text-white text-sm focus:ring-2 focus:ring-blue-500 outline-none"
              />
              <button
                type="button"
                className="p-1.5 text-slate-500 hover:text-blue-600 transition-colors"
                onClick={() => openIconSelector('new')}
                title="选择图标"
              >
                <Palette size={16} />
              </button>
            </div>

            <div className="flex gap-2">
              <div className="flex-1 relative">
                <Lock size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="password"
                  value={newCatPassword}
                  onChange={(e) => setNewCatPassword(e.target.value)}
                  placeholder="密码 (可选)"
                  className="w-full pl-8 p-2 rounded-lg border border-slate-300 dark:border-slate-600 dark:bg-slate-700 dark:text-white text-sm focus:ring-2 focus:ring-blue-500 outline-none"
                  onKeyDown={(e) => e.key === 'Enter' && handleAdd()}
                />
              </div>
              <div className="flex-1">
                <select
                  value={newCatParentId || ''}
                  onChange={(e) => setNewCatParentId(e.target.value || undefined)}
                  className="w-full p-2 rounded-lg border border-slate-300 dark:border-slate-600 dark:bg-slate-700 dark:text-white text-sm focus:ring-2 focus:ring-blue-500 outline-none"
                >
                  <option value="">(无 - 作为一级分类)</option>
                  {topLevelCategories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="button"
                onClick={handleAdd}
                disabled={!newCatName.trim()}
                className="bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white px-4 py-2 rounded-lg transition-colors flex items-center"
                title="添加分类"
              >
                <Plus size={18} />
              </button>
            </div>
          </div>

          {isIconSelectorOpen && (
            <div
              className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm"
              onClick={() => {
                setIsIconSelectorOpen(false);
                setIconSelectorTarget(null);
              }}
            >
              <div
                className="bg-white dark:bg-slate-800 rounded-lg shadow-xl w-full max-w-2xl max-h-[80vh] overflow-hidden flex flex-col"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex items-center justify-between p-4 border-b border-slate-200 dark:border-slate-700">
                  <h3 className="text-lg font-semibold text-slate-800 dark:text-slate-200">
                    选择图标
                  </h3>
                  <button
                    type="button"
                    onClick={() => {
                      setIsIconSelectorOpen(false);
                      setIconSelectorTarget(null);
                    }}
                    className="p-1 rounded-md text-slate-400 hover:text-slate-600 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors"
                  >
                    <X size={20} />
                  </button>
                </div>
                <div className="flex-1 overflow-auto">
                  <IconSelector
                    initialIcon={iconSelectorTarget === 'edit' ? editIcon : newCatIcon}
                    onSelectIcon={handleIconSelect}
                  />
                </div>
              </div>
            </div>
          )}

          {isAuthModalOpen && pendingAction && (
            <CategoryActionAuthModal
              isOpen={isAuthModalOpen}
              onClose={() => {
                setIsAuthModalOpen(false);
                setPendingAction(null);
              }}
              onVerify={handlePasswordVerification}
              onVerified={handleAuthSuccess}
              actionType={pendingAction.type}
              categoryName={pendingAction.categoryName}
            />
          )}

          {isDeleteModalOpen && deletingCategory && (
            <CategoryDeleteModal
              isOpen={isDeleteModalOpen}
              onClose={() => {
                setIsDeleteModalOpen(false);
                setDeletingCategory(null);
              }}
              categoryName={deletingCategory.name}
              categories={normalizedCategories}
              categoryId={deletingCategory.id}
              onConfirm={handleConfirmDelete}
            />
          )}
        </div>
      </div>
    </div>
  );
};

export default CategoryManagerModal;
