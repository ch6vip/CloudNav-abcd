import React, { useEffect, useState } from 'react';
import { AlertCircle, Check, Edit2, Globe, Plus, RotateCcw, Search, Trash2, X } from 'lucide-react';
import { ExternalSearchSource } from '../types';
import { createDefaultSearchSources } from '../shared/constants';
import { generateId, isValidSearchTemplateUrl } from '../shared/url';
import { Modal } from './ui';

interface SearchConfigModalProps {
  isOpen: boolean;
  onClose: () => void;
  sources: ExternalSearchSource[];
  onSave: (sources: ExternalSearchSource[]) => void;
}

const SearchConfigModal: React.FC<SearchConfigModalProps> = ({ isOpen, onClose, sources, onSave }) => {
  const [list, setList] = useState(sources);
  const [editing, setEditing] = useState<{ id: string; name: string; url: string } | null>(null);
  const [draft, setDraft] = useState({ name: '', url: '' });
  const [error, setError] = useState('');

  useEffect(() => {
    if (isOpen) { setList(sources); setEditing(null); setError(''); }
  }, [sources, isOpen]);

  const add = () => {
    const [name, url] = [draft.name.trim(), draft.url.trim()];
    if (!name || !isValidSearchTemplateUrl(url)) return setError('URL 必须为 http(s):// 且包含 {query} 占位符');
    setError('');
    setList((prev) => [...prev, { id: generateId(), name, url, icon: 'Globe', enabled: true, createdAt: Date.now() }]);
    setDraft({ name: '', url: '' });
  };

  const saveEdit = () => {
    if (!editing) return;
    const [name, url] = [editing.name.trim(), editing.url.trim()];
    if (!name || !isValidSearchTemplateUrl(url)) return setError('URL 必须为 http(s):// 且包含 {query} 占位符');
    setError('');
    setList((prev) => prev.map((s) => (s.id === editing.id ? { ...s, name, url } : s)));
    setEditing(null);
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="搜索源管理"
      icon={<Search size={18} className="text-blue-500" />}
      maxWidth="max-w-2xl"
      zIndex="z-[60]"
      footer={
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <button type="button" onClick={() => { setError(''); setEditing(null); setList(createDefaultSearchSources()); }} className="btn-secondary px-3.5 py-2 text-xs text-amber-600 dark:text-amber-400">
            <RotateCcw size={14} /> 重置默认
          </button>
          <div className="flex gap-2">
            <button type="button" onClick={onClose} className="btn-secondary px-4 py-2">取消</button>
            <button type="button" onClick={() => { onSave(list); onClose(); }} className="btn-primary px-4 py-2">
              <Check size={15} /> 保存配置
            </button>
          </div>
        </div>
      }
    >
      <div className="p-5 space-y-5">
        {error && (
          <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 text-rose-500 text-xs flex items-center gap-2">
            <AlertCircle size={14} /> {error}
          </div>
        )}

        <div className="p-3.5 rounded-2xl bg-slate-50/90 dark:bg-white/[0.04] border border-slate-200/70 dark:border-white/[0.06] space-y-2.5">
          <div className="grid sm:grid-cols-2 gap-2.5">
            <input type="text" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} placeholder="名称，如 Google" className="field-input" />
            <input type="text" value={draft.url} onChange={(e) => setDraft({ ...draft, url: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && add()} placeholder="https://www.google.com/search?q={query}" className="field-input" />
          </div>
          <div className="flex items-center justify-between gap-2 text-xs text-slate-400">
            <span>URL 需包含 <code className="px-1 rounded bg-slate-200/80 dark:bg-white/10 text-slate-600 dark:text-slate-300">{'{query}'}</code></span>
            <button type="button" onClick={add} disabled={!draft.name.trim() || !draft.url.trim()} className="btn-primary px-3 py-1.5 text-xs">
              <Plus size={13} /> 添加
            </button>
          </div>
        </div>

        <div className="space-y-1.5">
          {list.length === 0 ? (
            <div className="py-10 text-center text-slate-400 text-sm"><Globe size={28} className="mx-auto mb-2 opacity-40" />暂无搜索源</div>
          ) : (
            list.map((s) => (
              <div key={s.id} className="flex items-center gap-2.5 p-2.5 rounded-xl bg-white/80 dark:bg-white/[0.04] border border-slate-200/70 dark:border-white/[0.07]">
                {editing?.id === s.id ? (
                  <>
                    <input type="text" value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} className="field-input py-1.5 w-28" />
                    <input type="text" value={editing.url} onChange={(e) => setEditing({ ...editing, url: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && saveEdit()} className="field-input py-1.5 flex-1" />
                    <button type="button" onClick={saveEdit} className="btn-secondary p-1.5 text-emerald-600"><Check size={14} /></button>
                    <button type="button" onClick={() => setEditing(null)} className="btn-ghost p-1.5"><X size={14} /></button>
                  </>
                ) : (
                  <>
                    <input type="checkbox" checked={s.enabled} onChange={() => setList((p) => p.map((x) => (x.id === s.id ? { ...x, enabled: !x.enabled } : x)))} className="rounded text-blue-600 shrink-0" />
                    <div className="flex-1 min-w-0">
                      <div className="text-sm font-medium dark:text-white truncate">{s.name}</div>
                      <div className="text-xs text-slate-400 truncate">{s.url}</div>
                    </div>
                    <button type="button" onClick={() => setEditing({ id: s.id, name: s.name, url: s.url })} className="btn-ghost p-1.5 hover:text-blue-500" title="编辑"><Edit2 size={14} /></button>
                    <button type="button" onClick={() => setList((p) => p.filter((x) => x.id !== s.id))} className="btn-ghost p-1.5 hover:text-rose-500" title="删除"><Trash2 size={14} /></button>
                  </>
                )}
              </div>
            ))
          )}
        </div>
      </div>
    </Modal>
  );
};

export default SearchConfigModal;
