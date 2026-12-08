import React, { useEffect, useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, Check, Edit2, FolderTree, Lock, Palette, Plus, Trash2, X } from 'lucide-react';
import { Category } from '../types';
import { generateId } from '../shared/url';
import Icon, { IconSelector } from './Icon';
import { Modal, PasswordModal } from './ui';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  categories: Category[];
  onUpdateCategories: (newCategories: Category[]) => void;
  onDeleteCategory: (id: string, mode: 'migrate' | 'delete_all', targetId?: string) => void;
  onVerifyPassword?: (password: string) => Promise<boolean>;
}

const normalizeTree = (list: Category[]): Category[] => {
  const ids = new Set(list.map((c) => c.id));
  const parents: Category[] = [];
  const children = new Map<string, Category[]>();
  for (const c of list) {
    if (c.parentId && ids.has(c.parentId)) {
      const arr = children.get(c.parentId) || [];
      arr.push(c);
      children.set(c.parentId, arr);
    } else {
      parents.push(c.parentId ? { ...c, parentId: undefined } : c);
    }
  }
  return parents.flatMap((p) => [p, ...(children.get(p.id) || [])]);
};

const isProtected = (c: Category) => Boolean(c.hasPassword || c.passwordHash || c.password);

const CategoryManagerModal: React.FC<Props> = ({
  isOpen, onClose, categories, onUpdateCategories, onDeleteCategory, onVerifyPassword,
}) => {
  const [edit, setEdit] = useState<{
    id: string; name: string; icon: string; parentId?: string;
    password: string; hadPwd: boolean; clearPwd: boolean;
  } | null>(null);
  const [draft, setDraft] = useState<{ name: string; icon: string; password: string; parentId?: string }>({
    name: '', icon: 'Folder', password: '', parentId: undefined,
  });
  const [iconTarget, setIconTarget] = useState<'edit' | 'new' | null>(null);
  const [pendingAuth, setPendingAuth] = useState<{ type: 'edit' | 'delete'; cat: Category } | null>(null);
  const [deleting, setDeleting] = useState<Category | null>(null);
  const [delMode, setDelMode] = useState<'migrate' | 'delete_all'>('migrate');
  const [delTargetId, setDelTargetId] = useState('');

  const list = useMemo(() => normalizeTree(categories), [categories]);
  const byId = useMemo(() => new Map(list.map((c) => [c.id, c])), [list]);
  const subCount = useMemo(() => {
    const m = new Map<string, number>();
    list.forEach((c) => c.parentId && m.set(c.parentId, (m.get(c.parentId) || 0) + 1));
    return m;
  }, [list]);
  const topCats = useMemo(() => list.filter((c) => !c.parentId), [list]);

  const migrateCandidates = useMemo(() => {
    if (!deleting) return [];
    const isParent = !deleting.parentId;
    return list.filter((c) => c.id !== deleting.id && !(isParent && c.parentId === deleting.id));
  }, [deleting, list]);

  useEffect(() => {
    if (!isOpen) { setEdit(null); setIconTarget(null); setPendingAuth(null); setDeleting(null); }
  }, [isOpen]);

  useEffect(() => {
    if (!deleting) return;
    if (migrateCandidates.length === 0) { setDelMode('delete_all'); setDelTargetId(''); }
    else {
      setDelMode('migrate');
      setDelTargetId(migrateCandidates.some((c) => c.id === 'common') ? 'common' : migrateCandidates[0].id);
    }
  }, [deleting, migrateCandidates]);

  const move = (idx: number, dir: 'up' | 'down') => {
    const cat = list[idx];
    const next = [...list];
    if (cat.parentId) {
      const target = dir === 'up' ? idx - 1 : idx + 1;
      if (target >= 0 && target < next.length && next[target].parentId === cat.parentId) {
        [next[idx], next[target]] = [next[target], next[idx]];
      }
    } else {
      const block = (i: number) => {
        const res = [list[i]];
        let j = i + 1;
        while (j < list.length && list[j].parentId === list[i].id) res.push(list[j++]);
        return res;
      };
      const cur = block(idx);
      if (dir === 'up') {
        let p = idx - 1;
        while (p >= 0 && list[p].parentId) p--;
        if (p >= 0) { const prev = block(p); next.splice(p, prev.length + cur.length, ...cur, ...prev); }
      } else {
        const n = idx + cur.length;
        if (n < list.length) { const nxt = block(n); next.splice(idx, cur.length + nxt.length, ...nxt, ...cur); }
      }
    }
    onUpdateCategories(next);
  };

  const canMove = (idx: number, dir: 'up' | 'down') => {
    const cat = list[idx];
    if (dir === 'up') return idx > 0 && (cat.parentId ? list[idx - 1].parentId === cat.parentId : list.slice(0, idx).some((c) => !c.parentId));
    return idx < list.length - 1 && (cat.parentId ? list[idx + 1].parentId === cat.parentId : list.slice(idx + 1).some((c) => !c.parentId));
  };

  const beginEdit = (cat: Category) =>
    setEdit({ id: cat.id, name: cat.name, icon: cat.icon, parentId: cat.parentId, password: '', hadPwd: isProtected(cat), clearPwd: false });

  const requestAction = (type: 'edit' | 'delete', cat: Category) => {
    if (!onVerifyPassword) return type === 'edit' ? beginEdit(cat) : setDeleting(cat);
    setPendingAuth({ type, cat });
  };

  const saveEdit = () => {
    if (!edit || !edit.name.trim()) return;
    const hasKids = (subCount.get(edit.id) || 0) > 0;
    const updated = list.map((c) => {
      if (c.id !== edit.id) return c;
      const next: Category = { ...c, name: edit.name.trim(), icon: edit.icon, parentId: hasKids ? undefined : edit.parentId };
      if (edit.clearPwd) { delete next.password; delete next.passwordHash; next.hasPassword = false; next.clearPassword = true; }
      else if (edit.password.trim()) { next.password = edit.password.trim(); delete next.passwordHash; next.hasPassword = true; delete next.clearPassword; }
      return next;
    });
    onUpdateCategories(normalizeTree(updated));
    setEdit(null);
  };

  const addCategory = () => {
    if (!draft.name.trim()) return;
    const pwd = draft.password.trim();
    onUpdateCategories(normalizeTree([
      ...list,
      { id: generateId(), name: draft.name.trim(), icon: draft.icon, parentId: draft.parentId, ...(pwd ? { password: pwd, hasPassword: true } : {}) },
    ]));
    setDraft({ name: '', icon: 'Folder', password: '', parentId: undefined });
  };

  const migrateParents = useMemo(() => {
    const parents = migrateCandidates.filter((c) => !c.parentId);
    parents.sort((a, b) => (a.id === 'common' ? -1 : b.id === 'common' ? 1 : 0));
    return parents;
  }, [migrateCandidates]);

  return (
    <>
      <Modal
        isOpen={isOpen}
        onClose={onClose}
        dismissible={!iconTarget && !pendingAuth && !deleting}
        title="分类管理"
        icon={<FolderTree size={18} className="text-blue-500" />}
        maxWidth="max-w-xl"
        footer={
          <div className="space-y-2">
            <div className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">添加新分类</div>
            <div className="flex items-center gap-2">
              <Icon name={draft.icon} size={16} className="text-slate-500 shrink-0" />
              <input type="text" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && addCategory()} placeholder="分类名称" className="field-input flex-1" />
              <button type="button" onClick={() => setIconTarget('new')} className="btn-secondary p-2" title="选择图标"><Palette size={15} /></button>
            </div>
            <div className="flex gap-2">
              <div className="relative flex-1">
                <Lock size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input type="password" value={draft.password} onChange={(e) => setDraft({ ...draft, password: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && addCategory()} placeholder="密码 (可选)" className="field-input pl-8" />
              </div>
              <select value={draft.parentId || ''} onChange={(e) => setDraft({ ...draft, parentId: e.target.value || undefined })} className="field-input flex-1">
                <option value="">一级分类</option>
                {topCats.map((c) => <option key={c.id} value={c.id}>归属: {c.name}</option>)}
              </select>
              <button type="button" onClick={addCategory} disabled={!draft.name.trim()} className="btn-primary px-3.5" title="添加"><Plus size={16} /></button>
            </div>
          </div>
        }
      >
        <div className="p-4 space-y-1.5">
          {list.map((cat, idx) => {
            const parent = cat.parentId ? byId.get(cat.parentId) : undefined;
            const hasKids = (subCount.get(cat.id) || 0) > 0;
            const isEd = edit?.id === cat.id;

            return (
              <div
                key={cat.id}
                className={`flex items-start gap-2 p-2.5 rounded-xl bg-slate-50/90 dark:bg-white/[0.04] border border-slate-200/60 dark:border-white/[0.06] ${
                  cat.parentId ? 'ml-7 border-l-2 border-l-blue-400/70' : ''
                }`}
              >
                <div className="flex flex-col gap-0.5 pt-0.5 shrink-0">
                  <button type="button" onClick={() => move(idx, 'up')} disabled={!canMove(idx, 'up')} className="p-0.5 text-slate-400 hover:text-blue-500 disabled:opacity-25"><ArrowUp size={13} /></button>
                  <button type="button" onClick={() => move(idx, 'down')} disabled={!canMove(idx, 'down')} className="p-0.5 text-slate-400 hover:text-blue-500 disabled:opacity-25"><ArrowDown size={13} /></button>
                </div>

                <div className="flex-1 min-w-0">
                  {isEd ? (
                    <div className="space-y-2">
                      <div className="flex items-center gap-2">
                        <Icon name={edit.icon} size={15} />
                        <input type="text" value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} className="field-input py-1.5 flex-1" autoFocus />
                        <button type="button" onClick={() => setIconTarget('edit')} className="btn-secondary p-1.5" title="选择图标"><Palette size={14} /></button>
                      </div>
                      <div className="flex items-center gap-2">
                        <Lock size={13} className="text-slate-400 shrink-0" />
                        <input
                          type="password"
                          value={edit.password}
                          disabled={edit.clearPwd}
                          onChange={(e) => setEdit({ ...edit, password: e.target.value })}
                          className="field-input py-1.5 flex-1 disabled:opacity-45"
                          placeholder={edit.hadPwd ? '留空保持原密码，或输入新密码' : '设置访问密码（可选）'}
                        />
                        {edit.hadPwd && (
                          <label className="flex items-center gap-1 text-xs text-slate-500 whitespace-nowrap cursor-pointer">
                            <input type="checkbox" checked={edit.clearPwd} onChange={(e) => setEdit({ ...edit, clearPwd: e.target.checked, password: e.target.checked ? '' : edit.password })} />
                            移除密码
                          </label>
                        )}
                      </div>
                      <select
                        value={edit.parentId || ''}
                        disabled={hasKids}
                        onChange={(e) => setEdit({ ...edit, parentId: e.target.value || undefined })}
                        className="field-input py-1.5 text-xs disabled:opacity-50"
                      >
                        <option value="">作为一级分类</option>
                        {topCats.filter((c) => c.id !== edit.id).map((c) => <option key={c.id} value={c.id}>归属: {c.name}</option>)}
                      </select>
                      {hasKids && <div className="text-[11px] text-amber-500">该分类含子分类，需先移出/删除子分类后才能降级</div>}
                    </div>
                  ) : (
                    <div className="flex items-center gap-2 py-1 min-w-0">
                      <Icon name={cat.icon} size={15} className="text-slate-500 shrink-0" />
                      <span className="text-sm font-medium text-slate-800 dark:text-slate-100 truncate">
                        {parent && <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-200/80 dark:bg-white/10 text-slate-500 mr-1.5">{parent.name}</span>}
                        {cat.name}
                      </span>
                      {isProtected(cat) && <Lock size={12} className="text-amber-500 shrink-0" />}
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-1 shrink-0 pt-0.5">
                  {isEd ? (
                    <>
                      <button type="button" onClick={saveEdit} className="btn-secondary p-1.5 text-emerald-600" title="保存"><Check size={14} /></button>
                      <button type="button" onClick={() => setEdit(null)} className="btn-ghost p-1.5" title="取消"><X size={14} /></button>
                    </>
                  ) : (
                    <>
                      <button type="button" onClick={() => requestAction('edit', cat)} className="btn-ghost p-1.5 hover:text-blue-500" title="编辑"><Edit2 size={14} /></button>
                      <button type="button" onClick={() => requestAction('delete', cat)} className="btn-ghost p-1.5 hover:text-rose-500" title="删除"><Trash2 size={14} /></button>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </Modal>

      <Modal isOpen={Boolean(iconTarget)} onClose={() => setIconTarget(null)} title="选择图标" maxWidth="max-w-2xl" zIndex="z-[60]">
        <div className="h-[65vh]">
          <IconSelector
            initialIcon={iconTarget === 'edit' ? edit?.icon : draft.icon}
            onSelectIcon={(name) => {
              if (iconTarget === 'edit' && edit) setEdit({ ...edit, icon: name });
              if (iconTarget === 'new') setDraft({ ...draft, icon: name });
              setIconTarget(null);
            }}
          />
        </div>
      </Modal>

      <PasswordModal
        isOpen={Boolean(pendingAuth)}
        onClose={() => setPendingAuth(null)}
        zIndex="z-[70]"
        variant={pendingAuth?.type === 'delete' ? 'red' : 'amber'}
        title="验证操作权限"
        subtitle={pendingAuth ? `您正在${pendingAuth.type === 'edit' ? '编辑' : '删除'}分类“${pendingAuth.cat.name}”，请输入管理密码确认` : ''}
        submitLabel={pendingAuth?.type === 'delete' ? '确认删除' : '确认编辑'}
        onSubmit={async (pwd) => {
          const ok = onVerifyPassword ? await onVerifyPassword(pwd) : true;
          if (ok && pendingAuth) {
            const { type, cat } = pendingAuth;
            setPendingAuth(null);
            type === 'edit' ? beginEdit(cat) : setDeleting(cat);
          }
          return { ok, error: '密码错误，请重试' };
        }}
      />

      <Modal
        isOpen={Boolean(deleting)}
        onClose={() => setDeleting(null)}
        title={`删除分类 “${deleting?.name || ''}”`}
        icon={<Trash2 size={18} className="text-rose-500" />}
        maxWidth="max-w-md"
        zIndex="z-[75]"
        footer={
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setDeleting(null)} className="btn-secondary px-4 py-2">取消</button>
            <button
              type="button"
              disabled={delMode === 'migrate' && !delTargetId}
              onClick={() => { if (deleting) { onDeleteCategory(deleting.id, delMode, delMode === 'migrate' ? delTargetId : undefined); setDeleting(null); } }}
              className={`${delMode === 'delete_all' ? 'btn-danger' : 'btn-primary'} px-4 py-2`}
            >
              确认删除
            </button>
          </div>
        }
      >
        <div className="p-5 space-y-3">
          {migrateCandidates.length > 0 && (
            <div className="space-y-2.5">
              <button
                type="button"
                onClick={() => setDelMode('migrate')}
                className={`w-full text-left p-3.5 rounded-xl border-2 transition-all ${
                  delMode === 'migrate' ? 'border-blue-500 bg-blue-500/10' : 'border-slate-200/80 dark:border-white/10'
                }`}
              >
                <div className="font-semibold text-sm text-slate-900 dark:text-white">迁移书签后删除</div>
                <div className="text-xs text-slate-500 mt-0.5">当前分类（含子分类）下的网站移动到目标目录</div>
              </button>
              {delMode === 'migrate' && (
                <select value={delTargetId} onChange={(e) => setDelTargetId(e.target.value)} className="field-input">
                  {migrateParents.map((p) => (
                    <React.Fragment key={p.id}>
                      <option value={p.id}>{p.name}</option>
                      {migrateCandidates.filter((c) => c.parentId === p.id).map((s) => (
                        <option key={s.id} value={s.id}>{p.name} / {s.name}</option>
                      ))}
                    </React.Fragment>
                  ))}
                </select>
              )}
            </div>
          )}
          <button
            type="button"
            onClick={() => setDelMode('delete_all')}
            className={`w-full text-left p-3.5 rounded-xl border-2 transition-all ${
              delMode === 'delete_all' ? 'border-rose-500 bg-rose-500/10' : 'border-slate-200/80 dark:border-white/10'
            }`}
          >
            <div className="font-semibold text-sm text-rose-500">连同书签一起删除</div>
            <div className="text-xs text-slate-500 mt-0.5">分类及下属网站将一并清除</div>
          </button>
        </div>
      </Modal>
    </>
  );
};

export default CategoryManagerModal;
