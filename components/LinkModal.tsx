import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AlertCircle, Loader2, Pin, Sparkles, Trash2, Wand2 } from 'lucide-react';
import { AIConfig, Category, LinkItem } from '../types';
import { generateLinkDescription, suggestCategory } from '../services/geminiService';
import { cacheFaviconRemote, fetchCachedFavicon } from '../services/apiClient';
import {
  buildFaviconUrl, getSafeHostname, isFetchableHostname, isSafeIconUrl, normalizeHttpUrl,
} from '../shared/url';
import { Modal } from './ui';

interface LinkModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (link: Omit<LinkItem, 'id' | 'createdAt'>) => void;
  onDelete?: (id: string) => void;
  categories: Category[];
  initialData?: Partial<LinkItem>;
  isEditing?: boolean;
  aiConfig: AIConfig;
  defaultCategoryId?: string;
  isAuthenticated: boolean;
}

const LinkModal: React.FC<LinkModalProps> = ({
  isOpen, onClose, onSave, onDelete, categories, initialData, isEditing = false, aiConfig, defaultCategoryId, isAuthenticated,
}) => {
  const [title, setTitle] = useState('');
  const [url, setUrl] = useState('');
  const [description, setDescription] = useState('');
  const [categoryId, setCategoryId] = useState(categories[0]?.id || 'common');
  const [pinned, setPinned] = useState(false);
  const [icon, setIcon] = useState('');
  const [iconErr, setIconErr] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [fetchingIcon, setFetchingIcon] = useState(false);
  const [autoFetchIcon, setAutoFetchIcon] = useState(true);
  const [batchMode, setBatchMode] = useState(false);
  const [savedToast, setSavedToast] = useState(false);
  const [error, setError] = useState('');
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!isOpen) { setBatchMode(false); setSavedToast(false); setError(''); abortRef.current?.abort(); return; }
    setError(''); setIconErr(false);
    const fallbackCat =
      defaultCategoryId && categories.some((c) => c.id === defaultCategoryId)
        ? defaultCategoryId
        : categories[0]?.id || 'common';
    setTitle(initialData?.title || '');
    setUrl(initialData?.url || '');
    setDescription(initialData?.description || '');
    setCategoryId(initialData?.categoryId && categories.some((c) => c.id === initialData.categoryId) ? initialData.categoryId : fallbackCat);
    setPinned(Boolean(initialData?.pinned));
    setIcon(initialData?.icon || '');
  }, [isOpen, initialData, categories, defaultCategoryId]);

  useEffect(() => {
    if (!savedToast) return;
    const t = setTimeout(() => setSavedToast(false), 1200);
    return () => clearTimeout(t);
  }, [savedToast]);

  const fetchIcon = useCallback(async (targetUrl: string, silent: boolean) => {
    const host = getSafeHostname(targetUrl);
    if (!isFetchableHostname(host)) {
      if (!silent) setError('请输入有效的网址（如 https://example.com）后再获取图标');
      return;
    }
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setFetchingIcon(true);
    if (!silent) setError('');
    try {
      if (isAuthenticated) {
        const cached = await fetchCachedFavicon(host, ctrl.signal);
        if (ctrl.signal.aborted) return;
        if (cached.ok && cached.data?.cached && cached.data.icon) {
          setIcon(cached.data.icon); setIconErr(false); return;
        }
      }
      const iconUrl = buildFaviconUrl(host);
      if (ctrl.signal.aborted) return;
      setIcon(iconUrl); setIconErr(false);
      if (isAuthenticated) void cacheFaviconRemote(host, iconUrl);
    } catch {
      if (!ctrl.signal.aborted && !silent) setError('获取图标失败，可手动填写图标 URL');
    } finally {
      if (!ctrl.signal.aborted) setFetchingIcon(false);
    }
  }, [isAuthenticated]);

  useEffect(() => {
    if (!isOpen || !url || !autoFetchIcon || isEditing) return;
    if (!isFetchableHostname(getSafeHostname(url))) return;
    const t = setTimeout(() => void fetchIcon(url, true), 550);
    return () => clearTimeout(t);
  }, [isOpen, url, autoFetchIcon, isEditing, fetchIcon]);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const t = title.trim();
    const normalized = normalizeHttpUrl(url);
    const trimmedIcon = icon.trim();
    if (!t) return setError('请填写网站标题');
    if (!normalized) return setError('URL 格式无效，仅支持 http:// 或 https:// 网址');
    if (trimmedIcon && !isSafeIconUrl(trimmedIcon)) return setError('图标地址无效');

    onSave({ title: t, url: normalized, icon: trimmedIcon || undefined, description: description.trim() || undefined, categoryId, pinned });
    if (isAuthenticated && trimmedIcon && !trimmedIcon.includes('gstatic.cn')) {
      const host = getSafeHostname(normalized);
      if (host) void cacheFaviconRemote(host, trimmedIcon);
    }

    if (batchMode && !isEditing) {
      abortRef.current?.abort();
      setSavedToast(true); setTitle(''); setUrl(''); setIcon(''); setDescription(''); setPinned(false); setIconErr(false);
    } else {
      onClose();
    }
  };

  const handleAI = async () => {
    const t = title.trim();
    const normalized = normalizeHttpUrl(url);
    if (!t || !normalized) return setError('请先填写标题和有效的 URL');
    if (!aiConfig.apiKey) return setError('请先在「设置 -> AI 设置」中配置 API Key');
    setGenerating(true); setError('');
    try {
      const [descRes, catId] = await Promise.all([
        generateLinkDescription(t, normalized, aiConfig),
        suggestCategory(t, normalized, categories, aiConfig),
      ]);
      if (descRes.ok && descRes.text) setDescription(descRes.text);
      else if (descRes.error) setError(descRes.error);
      if (catId && categories.some((c) => c.id === catId)) setCategoryId(catId);
    } finally {
      setGenerating(false);
    }
  };

  const topParents = categories.filter((c) => !c.parentId);
  const topIds = new Set(topParents.map((p) => p.id));
  const orphans = categories.filter((c) => c.parentId && !topIds.has(c.parentId));

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      maxWidth="max-w-md"
      title={isEditing ? '编辑链接' : '添加新链接'}
      headerExtra={
        <>
          <button
            type="button"
            onClick={() => setPinned((p) => !p)}
            className={`btn-pill border ${
              pinned
                ? 'bg-blue-500/15 border-blue-400/50 text-blue-600 dark:text-blue-300'
                : 'bg-slate-100/80 dark:bg-white/[0.06] border-transparent text-slate-500'
            }`}
          >
            <Pin size={12} className={pinned ? 'fill-current' : ''} /> 置顶
          </button>
          {!isEditing && (
            <label className="btn-pill bg-slate-100/80 dark:bg-white/[0.06] text-slate-500 dark:text-slate-400 cursor-pointer">
              <input type="checkbox" checked={batchMode} onChange={(e) => setBatchMode(e.target.checked)} className="rounded text-blue-600 w-3 h-3" />
              批量添加
            </label>
          )}
          {isEditing && onDelete && initialData?.id && (
            <button
              type="button"
              onClick={() => { onDelete(initialData.id!); onClose(); }}
              className="btn-pill bg-rose-500/10 text-rose-600 dark:text-rose-400 hover:bg-rose-500/20"
            >
              <Trash2 size={12} /> 删除
            </button>
          )}
        </>
      }
    >
      <form onSubmit={handleSave} className="p-5 space-y-4">
        {error && (
          <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 text-xs flex items-center gap-2">
            <AlertCircle size={14} className="shrink-0" /> <span>{error}</span>
          </div>
        )}

        <div>
          <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">标题</label>
          <input type="text" required value={title} onChange={(e) => setTitle(e.target.value)} className="field-input" placeholder="网站名称" />
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">URL 链接</label>
          <input type="text" required value={url} onChange={(e) => setUrl(e.target.value)} className="field-input" placeholder="example.com 或 https://..." />
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">图标 URL</label>
          <div className="flex gap-2">
            {icon && !iconErr && (
              <div className="w-9 h-9 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-slate-800 shrink-0 flex items-center justify-center overflow-hidden">
                <img src={icon} alt="预览" className="w-6 h-6 object-contain" onError={() => setIconErr(true)} />
              </div>
            )}
            <input type="text" value={icon} onChange={(e) => { setIcon(e.target.value); setIconErr(false); }} className="field-input flex-1" placeholder="https://example.com/icon.png" />
            <button type="button" onClick={() => void fetchIcon(url, false)} disabled={!url || fetchingIcon} className="btn-primary px-3 shrink-0 text-xs">
              {fetchingIcon ? <Loader2 size={14} className="animate-spin" /> : <Wand2 size={14} />} 获取
            </button>
          </div>
          {!isEditing && (
            <label className="inline-flex items-center gap-1.5 mt-2 text-xs text-slate-500 dark:text-slate-400 cursor-pointer">
              <input type="checkbox" checked={autoFetchIcon} onChange={(e) => setAutoFetchIcon(e.target.checked)} className="rounded text-blue-600" />
              自动获取 URL 图标
            </label>
          )}
        </div>

        <div>
          <div className="flex items-center justify-between mb-1">
            <label className="text-xs font-medium text-slate-500 dark:text-slate-400">描述 (选填)</label>
            {title && url && (
              <button type="button" onClick={handleAI} disabled={generating} className="text-xs flex items-center gap-1 text-violet-600 dark:text-violet-400 hover:underline disabled:opacity-50">
                {generating ? <Loader2 size={12} className="animate-spin" /> : <Sparkles size={12} />} AI 自动填写
              </button>
            )}
          </div>
          <textarea value={description} onChange={(e) => setDescription(e.target.value)} className="field-input h-20 resize-none" placeholder="简短描述..." />
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">分类</label>
          <select value={categoryId} onChange={(e) => setCategoryId(e.target.value)} className="field-input">
            {topParents.map((p) => (
              <optgroup key={p.id} label={p.name}>
                <option value={p.id}>{p.name}</option>
                {categories.filter((c) => c.parentId === p.id).map((s) => (
                  <option key={s.id} value={s.id}>{p.name} / {s.name}</option>
                ))}
              </optgroup>
            ))}
            {orphans.length > 0 && (
              <optgroup label="其他">
                {orphans.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </optgroup>
            )}
          </select>
        </div>

        <div className="pt-1 relative">
          {savedToast && (
            <div className="absolute -top-9 left-1/2 -translate-x-1/2 px-3 py-1 bg-emerald-500 text-white text-xs rounded-full shadow-lg">
              添加成功
            </div>
          )}
          <button type="submit" className="btn-primary w-full py-2.5">保存</button>
        </div>
      </form>
    </Modal>
  );
};

export default LinkModal;
