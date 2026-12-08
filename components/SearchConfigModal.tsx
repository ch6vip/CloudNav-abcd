import React, { useEffect, useState } from 'react';
import {
  X,
  Plus,
  Trash2,
  Edit2,
  Check,
  Globe,
  Search,
  ExternalLink,
  RotateCcw,
  AlertCircle,
} from 'lucide-react';
import { ExternalSearchSource } from '../types';
import { createDefaultSearchSources } from '../shared/constants';
import { generateId, isValidSearchTemplateUrl } from '../shared/url';

interface SearchConfigModalProps {
  isOpen: boolean;
  onClose: () => void;
  sources: ExternalSearchSource[];
  onSave: (sources: ExternalSearchSource[]) => void;
}

const SearchConfigModal: React.FC<SearchConfigModalProps> = ({
  isOpen,
  onClose,
  sources,
  onSave,
}) => {
  const [localSources, setLocalSources] = useState<ExternalSearchSource[]>(sources);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editUrl, setEditUrl] = useState('');
  const [newName, setNewName] = useState('');
  const [newUrl, setNewUrl] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (isOpen) {
      setLocalSources(sources);
      setEditingId(null);
      setErrorMsg('');
    }
  }, [sources, isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  const handleAddSource = () => {
    const trimmedName = newName.trim();
    const trimmedUrl = newUrl.trim();
    if (!trimmedName || !trimmedUrl) {
      setErrorMsg('请填写名称和搜索 URL');
      return;
    }
    if (!isValidSearchTemplateUrl(trimmedUrl)) {
      setErrorMsg('搜索 URL 必须以 http:// 或 https:// 开头，且包含 {query} 占位符');
      return;
    }

    setErrorMsg('');
    const source: ExternalSearchSource = {
      id: generateId(),
      name: trimmedName,
      url: trimmedUrl,
      icon: 'Globe',
      enabled: true,
      createdAt: Date.now(),
    };
    setLocalSources((prev) => [...prev, source]);
    setNewName('');
    setNewUrl('');
  };

  const handleStartEdit = (source: ExternalSearchSource) => {
    setErrorMsg('');
    setEditingId(source.id);
    setEditName(source.name);
    setEditUrl(source.url);
  };

  const handleSaveEdit = () => {
    if (!editingId) return;
    const trimmedName = editName.trim();
    const trimmedUrl = editUrl.trim();
    if (!trimmedName || !isValidSearchTemplateUrl(trimmedUrl)) {
      setErrorMsg('搜索 URL 必须为有效的 http(s):// 链接且包含 {query} 占位符');
      return;
    }
    setErrorMsg('');
    setLocalSources((prev) =>
      prev.map((s) =>
        s.id === editingId ? { ...s, name: trimmedName, url: trimmedUrl } : s
      )
    );
    setEditingId(null);
  };

  const handleDeleteSource = (id: string) => {
    setLocalSources((prev) => prev.filter((source) => source.id !== id));
    if (editingId === id) setEditingId(null);
  };

  const handleToggleEnabled = (id: string) => {
    setLocalSources((prev) =>
      prev.map((source) =>
        source.id === id ? { ...source, enabled: !source.enabled } : source
      )
    );
  };

  const handleSave = () => {
    onSave(localSources);
    onClose();
  };

  const handleReset = () => {
    setErrorMsg('');
    setEditingId(null);
    setLocalSources(createDefaultSearchSources());
  };

  const handleCancel = () => {
    setLocalSources(sources);
    setEditingId(null);
    setNewName('');
    setNewUrl('');
    setErrorMsg('');
    onClose();
  };

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm"
      onClick={handleCancel}
      role="dialog"
      aria-modal="true"
    >
      <div
        className="bg-white dark:bg-slate-800 rounded-2xl shadow-2xl w-full max-w-2xl overflow-hidden border border-slate-200 dark:border-slate-700 flex flex-col max-h-[90vh]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex justify-between items-center p-4 border-b border-slate-200 dark:border-slate-700 shrink-0">
          <div className="flex items-center gap-2">
            <Search size={20} className="text-blue-500" />
            <h2 className="text-lg font-semibold dark:text-white">搜索源管理</h2>
          </div>
          <button
            type="button"
            onClick={handleCancel}
            className="p-1 hover:bg-slate-100 dark:hover:bg-slate-700 rounded-full transition-colors"
            aria-label="关闭"
          >
            <X className="w-5 h-5 dark:text-slate-400" />
          </button>
        </div>

        <div className="p-6 space-y-6 overflow-y-auto">
          {errorMsg && (
            <div className="p-3 rounded-lg bg-red-50 dark:bg-red-900/20 text-red-600 dark:text-red-400 text-xs flex items-center gap-2">
              <AlertCircle size={15} className="shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          <div className="bg-slate-50 dark:bg-slate-700/50 p-4 rounded-lg">
            <h3 className="text-sm font-medium dark:text-white mb-3">添加新搜索源</h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">名称</label>
                <input
                  type="text"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="例如：Google"
                  className="w-full p-2 text-sm rounded-lg border border-slate-300 dark:border-slate-600 dark:bg-slate-700 dark:text-white outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">搜索 URL</label>
                <input
                  type="text"
                  value={newUrl}
                  onChange={(e) => setNewUrl(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && handleAddSource()}
                  placeholder="例如：https://www.google.com/search?q={query}"
                  className="w-full p-2 text-sm rounded-lg border border-slate-300 dark:border-slate-600 dark:bg-slate-700 dark:text-white outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>
            <div className="mt-3 flex justify-between items-center gap-2 flex-wrap">
              <span className="text-xs text-slate-500">
                提示：URL 必须为 http(s):// 且包含{' '}
                <code className="bg-slate-200 dark:bg-slate-600 px-1 rounded">{'{query}'}</code>{' '}
                占位符
              </span>
              <button
                type="button"
                onClick={handleAddSource}
                disabled={!newName.trim() || !newUrl.trim()}
                className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 disabled:bg-slate-400 text-white text-xs font-medium rounded-lg transition-colors flex items-center gap-1"
              >
                <Plus size={12} /> 添加
              </button>
            </div>
          </div>

          <div>
            <h3 className="text-sm font-medium dark:text-white mb-3">已配置的搜索源</h3>
            <div className="space-y-2">
              {localSources.length === 0 ? (
                <div className="text-center py-8 text-slate-500 dark:text-slate-400">
                  <Globe size={32} className="mx-auto mb-2 opacity-50" />
                  <p className="text-sm">暂无搜索源配置</p>
                </div>
              ) : (
                localSources.map((source) => (
                  <div
                    key={source.id}
                    className="flex items-center justify-between gap-2 p-3 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-lg"
                  >
                    {editingId === source.id ? (
                      <div className="flex-1 flex flex-col sm:flex-row gap-2">
                        <input
                          type="text"
                          value={editName}
                          onChange={(e) => setEditName(e.target.value)}
                          className="sm:w-32 p-1.5 text-sm rounded border border-blue-500 dark:bg-slate-800 dark:text-white outline-none"
                          placeholder="名称"
                        />
                        <input
                          type="text"
                          value={editUrl}
                          onChange={(e) => setEditUrl(e.target.value)}
                          onKeyDown={(e) => e.key === 'Enter' && handleSaveEdit()}
                          className="flex-1 p-1.5 text-sm rounded border border-blue-500 dark:bg-slate-800 dark:text-white outline-none"
                          placeholder="https://...?q={query}"
                        />
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={handleSaveEdit}
                            className="p-1.5 text-green-600 hover:bg-green-50 dark:hover:bg-slate-600 rounded"
                            title="保存"
                          >
                            <Check size={14} />
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingId(null)}
                            className="p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-600 rounded"
                            title="取消"
                          >
                            <X size={14} />
                          </button>
                        </div>
                      </div>
                    ) : (
                      <>
                        <div className="flex items-center gap-3 flex-1 min-w-0">
                          <input
                            type="checkbox"
                            checked={source.enabled}
                            onChange={() => handleToggleEnabled(source.id)}
                            className="w-4 h-4 text-blue-600 rounded focus:ring-blue-500 shrink-0"
                          />
                          <Globe size={16} className="text-slate-400 shrink-0" />
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="font-medium text-sm dark:text-white truncate">
                                {source.name}
                              </span>
                              {source.enabled && (
                                <span className="px-1.5 py-0.5 text-xs bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-300 rounded-full shrink-0">
                                  启用
                                </span>
                              )}
                            </div>
                            <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                              {source.url}
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleStartEdit(source)}
                            className="p-1.5 text-slate-400 hover:text-blue-500 hover:bg-blue-50 dark:hover:bg-slate-600 rounded transition-colors"
                            title="编辑"
                          >
                            <Edit2 size={14} />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteSource(source.id)}
                            className="p-1.5 text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 rounded transition-colors"
                            title="删除"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="bg-blue-50 dark:bg-blue-900/20 p-4 rounded-lg border border-blue-200 dark:border-blue-800">
            <h4 className="text-sm font-medium text-blue-800 dark:text-blue-300 mb-2 flex items-center gap-1">
              <ExternalLink size={14} /> 使用说明
            </h4>
            <ul className="text-xs text-blue-700 dark:text-blue-400 space-y-1">
              <li>• 点击或悬浮首页搜索框左侧的图标切换搜索源</li>
              <li>
                • 搜索 URL 必须包含{' '}
                <code className="bg-blue-100 dark:bg-blue-800 px-1 rounded">{'{query}'}</code> 占位符
              </li>
              <li>• 配置信息会同步保存到本地和云端（登录后）</li>
            </ul>
          </div>
        </div>

        <div className="p-4 border-t border-slate-200 dark:border-slate-700 shrink-0">
          <div className="flex justify-between items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={handleReset}
              className="px-4 py-2 text-sm bg-orange-600 text-white hover:bg-orange-700 rounded-lg transition-colors flex items-center gap-2 font-medium"
            >
              <RotateCcw size={16} /> 重置为默认
            </button>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={handleCancel}
                className="px-4 py-2 text-sm bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-300 dark:hover:bg-slate-600 rounded-lg transition-colors"
              >
                取消
              </button>
              <button
                type="button"
                onClick={handleSave}
                className="px-4 py-2 text-sm bg-blue-600 text-white hover:bg-blue-700 rounded-lg transition-colors flex items-center gap-2 font-medium"
              >
                <Check size={16} /> 保存配置
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default SearchConfigModal;
