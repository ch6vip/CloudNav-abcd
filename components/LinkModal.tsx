import React, { useCallback, useEffect, useRef, useState } from 'react';
import { X, Sparkles, Loader2, Pin, Wand2, Trash2, AlertCircle } from 'lucide-react';
import { LinkItem, Category, AIConfig } from '../types';
import { generateLinkDescription, suggestCategory } from '../services/geminiService';
import { cacheFaviconRemote, fetchCachedFavicon } from '../services/apiClient';
import {
  buildFaviconUrl,
  getSafeHostname,
  isFetchableHostname,
  isSafeIconUrl,
  normalizeHttpUrl,
} from '../shared/url';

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
  isOpen,
  onClose,
  onSave,
  onDelete,
  categories,
  initialData,
  isEditing = false,
  aiConfig,
  defaultCategoryId,
  isAuthenticated,
}) => {
  const [title, setTitle] = useState('');
  const [url, setUrl] = useState('');
  const [description, setDescription] = useState('');
  const [categoryId, setCategoryId] = useState(categories[0]?.id || 'common');
  const [pinned, setPinned] = useState(false);
  const [icon, setIcon] = useState('');
  const [iconPreviewError, setIconPreviewError] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [isFetchingIcon, setIsFetchingIcon] = useState(false);
  const [autoFetchIcon, setAutoFetchIcon] = useState(true);
  const [batchMode, setBatchMode] = useState(false);
  const [showSuccessMessage, setShowSuccessMessage] = useState(false);
  const [formError, setFormError] = useState('');

  const iconFetchAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!isOpen) {
      setBatchMode(false);
      setShowSuccessMessage(false);
      setFormError('');
      iconFetchAbortRef.current?.abort();
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  useEffect(() => {
    if (!showSuccessMessage) return;
    const timer = setTimeout(() => setShowSuccessMessage(false), 1200);
    return () => clearTimeout(timer);
  }, [showSuccessMessage]);

  useEffect(() => {
    if (!isOpen) return;
    setFormError('');
    setIconPreviewError(false);
    if (initialData) {
      setTitle(initialData.title || '');
      setUrl(initialData.url || '');
      setDescription(initialData.description || '');
      const validCat =
        initialData.categoryId && categories.some((c) => c.id === initialData.categoryId)
          ? initialData.categoryId
          : defaultCategoryId && categories.some((c) => c.id === defaultCategoryId)
            ? defaultCategoryId
            : categories[0]?.id || 'common';
      setCategoryId(validCat);
      setPinned(Boolean(initialData.pinned));
      setIcon(initialData.icon || '');
    } else {
      setTitle('');
      setUrl('');
      setDescription('');
      const fallbackCat =
        defaultCategoryId && categories.some((c) => c.id === defaultCategoryId)
          ? defaultCategoryId
          : categories[0]?.id || 'common';
      setCategoryId(fallbackCat);
      setPinned(false);
      setIcon('');
    }
  }, [isOpen, initialData, categories, defaultCategoryId]);

  const fetchIconForUrl = useCallback(
    async (targetUrl: string, silent: boolean) => {
      const hostname = getSafeHostname(targetUrl);
      if (!isFetchableHostname(hostname)) {
        if (!silent) {
          setFormError('请输入有效的网址（例如 https://example.com）后再获取图标');
        }
        return;
      }

      iconFetchAbortRef.current?.abort();
      const controller = new AbortController();
      iconFetchAbortRef.current = controller;

      setIsFetchingIcon(true);
      if (!silent) setFormError('');

      try {
        if (isAuthenticated) {
          const cached = await fetchCachedFavicon(hostname, controller.signal);
          if (controller.signal.aborted) return;
          if (cached.ok && cached.data?.cached && cached.data.icon) {
            setIcon(cached.data.icon);
            setIconPreviewError(false);
            return;
          }
        }

        const iconUrl = buildFaviconUrl(hostname);
        if (controller.signal.aborted) return;
        setIcon(iconUrl);
        setIconPreviewError(false);

        if (isAuthenticated) {
          void cacheFaviconRemote(hostname, iconUrl);
        }
      } catch {
        if (!controller.signal.aborted && !silent) {
          setFormError('获取图标失败，请稍后重试或手动填写图标 URL');
        }
      } finally {
        if (!controller.signal.aborted) {
          setIsFetchingIcon(false);
        }
      }
    },
    [isAuthenticated]
  );

  // 自动获取图标：仅对完整合法域名静默防抖触发，绝不在输入过程中弹框报错
  useEffect(() => {
    if (!isOpen || !url || !autoFetchIcon || isEditing) return;
    const hostname = getSafeHostname(url);
    if (!isFetchableHostname(hostname)) return;

    const timer = setTimeout(() => {
      void fetchIconForUrl(url, true);
    }, 550);

    return () => clearTimeout(timer);
  }, [isOpen, url, autoFetchIcon, isEditing, fetchIconForUrl]);

  const handleDelete = () => {
    if (!isEditing || !initialData?.id || !onDelete) return;
    onDelete(initialData.id);
    onClose();
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');

    const trimmedTitle = title.trim();
    const normalizedUrl = normalizeHttpUrl(url);

    if (!trimmedTitle) {
      setFormError('请填写网站标题');
      return;
    }
    if (!normalizedUrl) {
      setFormError('URL 格式无效，仅支持 http:// 或 https:// 网址');
      return;
    }

    const trimmedIcon = icon.trim();
    if (trimmedIcon && !isSafeIconUrl(trimmedIcon)) {
      setFormError('图标地址无效，仅支持 http://、https:// 或图片 Data URL');
      return;
    }

    onSave({
      title: trimmedTitle,
      url: normalizedUrl,
      icon: trimmedIcon || undefined,
      description: description.trim() || undefined,
      categoryId,
      pinned,
    });

    // 自定义非 gstatic 图标缓存到 KV（使用已鉴权会话）
    if (isAuthenticated && trimmedIcon && !trimmedIcon.includes('gstatic.cn')) {
      const hostname = getSafeHostname(normalizedUrl);
      if (hostname) {
        void cacheFaviconRemote(hostname, trimmedIcon);
      }
    }

    if (batchMode && !isEditing) {
      iconFetchAbortRef.current?.abort();
      setShowSuccessMessage(true);
      setTitle('');
      setUrl('');
      setIcon('');
      setDescription('');
      setPinned(false);
      setIconPreviewError(false);
    } else {
      onClose();
    }
  };

  const handleAIAssist = async () => {
    const trimmedTitle = title.trim();
    const normalizedUrl = normalizeHttpUrl(url);
    if (!trimmedTitle || !normalizedUrl) {
      setFormError('请先填写标题和有效的 URL');
      return;
    }
    if (!aiConfig.apiKey) {
      setFormError('请先点击侧边栏左下角「设置」->「AI 设置」配置 API Key');
      return;
    }

    setIsGenerating(true);
    setFormError('');

    try {
      const [descRes, suggestedCatId] = await Promise.all([
        generateLinkDescription(trimmedTitle, normalizedUrl, aiConfig),
        suggestCategory(trimmedTitle, normalizedUrl, categories, aiConfig),
      ]);

      if (descRes.ok && descRes.text) {
        setDescription(descRes.text);
      } else if (descRes.error) {
        setFormError(descRes.error);
      }

      if (suggestedCatId && categories.some((c) => c.id === suggestedCatId)) {
        setCategoryId(suggestedCatId);
      }
    } finally {
      setIsGenerating(false);
    }
  };

  if (!isOpen) return null;

  const topParents = categories.filter((c) => !c.parentId);
  const topParentIds = new Set(topParents.map((p) => p.id));
  const orphanCategories = categories.filter(
    (c) => c.parentId && !topParentIds.has(c.parentId)
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
    >
      <div
        className="bg-white dark:bg-slate-800 rounded-2xl shadow-2xl w-full max-w-md overflow-hidden border border-slate-200 dark:border-slate-700"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex justify-between items-center p-4 border-b border-slate-200 dark:border-slate-700">
          <div className="flex items-center gap-2 flex-wrap">
            <h3 className="text-lg font-semibold dark:text-white">
              {isEditing ? '编辑链接' : '添加新链接'}
            </h3>
            <button
              type="button"
              onClick={() => setPinned(!pinned)}
              className={`flex items-center gap-1 px-2 py-1 rounded-md border transition-all ${
                pinned
                  ? 'bg-blue-100 border-blue-200 text-blue-600 dark:bg-blue-900/40 dark:border-blue-800 dark:text-blue-300'
                  : 'bg-slate-50 border-slate-200 text-slate-500 dark:bg-slate-700 dark:border-slate-600 dark:text-slate-400'
              }`}
              title={pinned ? '取消置顶' : '置顶'}
            >
              <Pin size={14} className={pinned ? 'fill-current' : ''} />
              <span className="text-xs font-medium">置顶</span>
            </button>

            {!isEditing && (
              <div className="flex items-center gap-1 px-2 py-1 rounded-md border bg-slate-50 border-slate-200 dark:bg-slate-700 dark:border-slate-600">
                <input
                  type="checkbox"
                  id="batchMode"
                  checked={batchMode}
                  onChange={(e) => setBatchMode(e.target.checked)}
                  className="h-3 w-3 text-blue-600 focus:ring-blue-500 border-slate-300 rounded"
                />
                <label
                  htmlFor="batchMode"
                  className="text-xs font-medium text-slate-500 dark:text-slate-400 cursor-pointer"
                >
                  批量添加不关窗口
                </label>
              </div>
            )}

            {isEditing && onDelete && (
              <button
                type="button"
                onClick={handleDelete}
                className="flex items-center gap-1 px-2 py-1 rounded-md border transition-all bg-red-50 border-red-200 text-red-600 hover:bg-red-100 dark:bg-red-900/20 dark:border-red-800/30 dark:text-red-400 dark:hover:bg-red-900/30"
                title="删除链接"
              >
                <Trash2 size={14} />
                <span className="text-xs font-medium">删除</span>
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 hover:bg-slate-100 dark:hover:bg-slate-700 rounded-full transition-colors"
            aria-label="关闭"
          >
            <X className="w-5 h-5 dark:text-slate-400" />
          </button>
        </div>

        <form onSubmit={handleSave} className="p-4 space-y-4">
          {formError && (
            <div className="p-2.5 rounded-lg bg-red-50 dark:bg-red-900/20 text-red-600 dark:text-red-400 text-xs flex items-center gap-2">
              <AlertCircle size={14} className="shrink-0" />
              <span>{formError}</span>
            </div>
          )}

          <div>
            <label className="block text-sm font-medium mb-1 dark:text-slate-300">标题</label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full p-2 rounded-lg border border-slate-300 dark:border-slate-600 dark:bg-slate-700 dark:text-white focus:ring-2 focus:ring-blue-500 outline-none transition-all"
              placeholder="网站名称"
            />
          </div>

          <div>
            <label className="block text-sm font-medium mb-1 dark:text-slate-300">URL 链接</label>
            <input
              type="text"
              required
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              className="w-full p-2 rounded-lg border border-slate-300 dark:border-slate-600 dark:bg-slate-700 dark:text-white focus:ring-2 focus:ring-blue-500 outline-none transition-all"
              placeholder="example.com 或 https://..."
            />
          </div>

          <div>
            <label className="block text-sm font-medium mb-1 dark:text-slate-300">图标 URL</label>
            <div className="flex gap-2">
              {icon && !iconPreviewError && (
                <div className="w-10 h-10 rounded-lg border border-slate-300 dark:border-slate-600 overflow-hidden flex-shrink-0 bg-white dark:bg-slate-700 flex items-center justify-center">
                  <img
                    src={icon}
                    alt="图标预览"
                    className="w-full h-full object-contain"
                    onError={() => setIconPreviewError(true)}
                  />
                </div>
              )}
              <input
                type="text"
                value={icon}
                onChange={(e) => {
                  setIcon(e.target.value);
                  setIconPreviewError(false);
                }}
                className="flex-1 p-2 rounded-lg border border-slate-300 dark:border-slate-600 dark:bg-slate-700 dark:text-white focus:ring-2 focus:ring-blue-500 outline-none transition-all"
                placeholder="https://example.com/icon.png"
              />
              <button
                type="button"
                onClick={() => void fetchIconForUrl(url, false)}
                disabled={!url || isFetchingIcon}
                className="px-3 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:bg-slate-400 flex items-center gap-1 transition-colors shrink-0 text-sm"
              >
                {isFetchingIcon ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Wand2 className="w-4 h-4" />
                )}
                获取图标
              </button>
            </div>
            {!isEditing && (
              <div className="flex items-center gap-2 mt-2">
                <input
                  type="checkbox"
                  id="autoFetchIcon"
                  checked={autoFetchIcon}
                  onChange={(e) => setAutoFetchIcon(e.target.checked)}
                  className="h-4 w-4 text-blue-600 focus:ring-blue-500 border-slate-300 rounded"
                />
                <label
                  htmlFor="autoFetchIcon"
                  className="text-sm text-slate-700 dark:text-slate-300 cursor-pointer"
                >
                  自动获取 URL 链接的图标
                </label>
              </div>
            )}
          </div>

          <div>
            <div className="flex justify-between items-center mb-1">
              <label className="block text-sm font-medium dark:text-slate-300">描述 (选填)</label>
              {title && url && (
                <button
                  type="button"
                  onClick={handleAIAssist}
                  disabled={isGenerating}
                  className="text-xs flex items-center gap-1 text-purple-600 dark:text-purple-400 hover:text-purple-700 dark:hover:text-purple-300 transition-colors disabled:opacity-50"
                >
                  {isGenerating ? (
                    <Loader2 className="w-3 h-3 animate-spin" />
                  ) : (
                    <Sparkles className="w-3 h-3" />
                  )}
                  AI 自动填写
                </button>
              )}
            </div>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full p-2 rounded-lg border border-slate-300 dark:border-slate-600 dark:bg-slate-700 dark:text-white focus:ring-2 focus:ring-blue-500 outline-none transition-all h-20 resize-none"
              placeholder="简短描述..."
            />
          </div>

          <div>
            <label className="block text-sm font-medium mb-1 dark:text-slate-300">分类</label>
            <select
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
              className="w-full p-2 rounded-lg border border-slate-300 dark:border-slate-600 dark:bg-slate-700 dark:text-white focus:ring-2 focus:ring-blue-500 outline-none transition-all"
            >
              {topParents.map((parent) => (
                <optgroup key={parent.id} label={parent.name}>
                  <option value={parent.id}>{parent.name}</option>
                  {categories
                    .filter((c) => c.parentId === parent.id)
                    .map((sub) => (
                      <option key={sub.id} value={sub.id}>
                        {parent.name} / {sub.name}
                      </option>
                    ))}
                </optgroup>
              ))}
              {orphanCategories.length > 0 && (
                <optgroup label="其他">
                  {orphanCategories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
          </div>

          <div className="pt-2 relative">
            {showSuccessMessage && (
              <div className="absolute -top-10 left-1/2 -translate-x-1/2 z-10 px-4 py-1.5 bg-green-500 text-white text-sm rounded-lg shadow-lg">
                添加成功
              </div>
            )}
            <button
              type="submit"
              className="w-full bg-blue-600 hover:bg-blue-700 text-white font-medium py-2 px-4 rounded-lg transition-colors shadow-lg shadow-blue-500/30"
            >
              保存
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default LinkModal;
