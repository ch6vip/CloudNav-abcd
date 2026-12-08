import React, { useEffect, useRef, useState } from 'react';
import { AlertCircle, Check, Database, FileText, FolderInput, ListTree, Upload } from 'lucide-react';
import { AIConfig, BackupPayload, Category, LinkItem, SearchConfig, SiteSettings } from '../types';
import { parseBookmarks } from '../services/bookmarkParser';
import { isSafeHttpUrl, normalizeUrlForDedup } from '../shared/url';
import { Modal } from './ui';

interface ImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  existingLinks: LinkItem[];
  categories: Category[];
  onImport: (newLinks: LinkItem[], newCategories: Category[]) => void;
  onImportSearchConfig?: (cfg: SearchConfig) => void;
  onImportAIConfig?: (cfg: AIConfig) => void;
  onImportSiteSettings?: (settings: SiteSettings) => void;
}

const ImportModal: React.FC<ImportModalProps> = ({
  isOpen, onClose, existingLinks, categories, onImport, onImportSearchConfig, onImportAIConfig, onImportSiteSettings,
}) => {
  const [step, setStep] = useState<'upload' | 'preview'>('upload');
  const [analyzing, setAnalyzing] = useState<'html' | 'json' | null>(null);
  const [error, setError] = useState('');
  const [staged, setStaged] = useState<{
    links: LinkItem[];
    allCats: Category[];
    dupCount: number;
    newCatsCount: number;
    searchConfig?: SearchConfig;
    aiConfig?: AIConfig;
    siteSettings?: SiteSettings;
  } | null>(null);
  const [mode, setMode] = useState<'original' | 'merge'>('original');
  const [targetCatId, setTargetCatId] = useState(categories[0]?.id || 'common');
  const [opts, setOpts] = useState({ search: true, site: false, ai: false });
  const htmlRef = useRef<HTMLInputElement>(null);
  const jsonRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!categories.some((c) => c.id === targetCatId)) setTargetCatId(categories[0]?.id || 'common');
  }, [categories, targetCatId]);

  const reset = () => {
    setStep('upload'); setError(''); setStaged(null); setOpts({ search: true, site: false, ai: false });
    if (htmlRef.current) htmlRef.current.value = '';
    if (jsonRef.current) jsonRef.current.value = '';
  };
  const close = () => { reset(); onClose(); };

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>, type: 'html' | 'json') => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(''); setAnalyzing(type);
    try {
      let result: BackupPayload;
      if (type === 'html') {
        result = await parseBookmarks(file);
      } else {
        const raw = JSON.parse(await file.text()) as Partial<BackupPayload>;
        if (!Array.isArray(raw.links) || !Array.isArray(raw.categories)) throw new Error('Invalid JSON');
        result = {
          links: raw.links.filter((l): l is LinkItem => Boolean(l?.title && isSafeHttpUrl(l.url))),
          categories: raw.categories,
          searchConfig: raw.searchConfig,
          aiConfig: raw.aiConfig,
          siteSettings: raw.siteSettings,
        };
      }

      const seen = new Set(existingLinks.map((l) => normalizeUrlForDedup(l.url)));
      const uniqueLinks: LinkItem[] = [];
      let dupCount = 0;
      for (const l of result.links) {
        const key = normalizeUrlForDedup(l.url);
        if (seen.has(key)) dupCount++;
        else { seen.add(key); uniqueLinks.push(l); }
      }

      const existingNames = new Set(categories.map((c) => c.name));
      setStaged({
        links: uniqueLinks,
        allCats: result.categories,
        dupCount,
        newCatsCount: result.categories.filter((c) => !existingNames.has(c.name)).length,
        searchConfig: result.searchConfig,
        aiConfig: result.aiConfig,
        siteSettings: result.siteSettings,
      });
      setStep('preview');
    } catch {
      setError(type === 'html' ? '解析失败，请确认是有效的浏览器 HTML 书签文件' : '解析失败，请确认是有效的 cloudnav_backup.json');
    } finally {
      setAnalyzing(null);
    }
  };

  const execute = () => {
    if (!staged) return;
    let finalLinks = staged.links;
    let finalCats: Category[] = [];

    if (mode === 'merge') {
      finalLinks = finalLinks.map((l) => ({ ...l, categoryId: targetCatId }));
    } else {
      const nameToId = new Map(categories.map((c) => [c.name, c.id]));
      const existingIds = new Set(categories.map((c) => c.id));
      const parsedMap = new Map<string, string>();
      const addList: Category[] = [];

      const bindCat = (pc: Category, parentId?: string) => {
        const match = nameToId.get(pc.name);
        if (match) { parsedMap.set(pc.id, match); return; }
        parsedMap.set(pc.id, pc.id);
        nameToId.set(pc.name, pc.id);
        addList.push({ ...pc, parentId });
      };

      staged.allCats.filter((c) => !c.parentId).forEach((pc) => bindCat(pc));
      staged.allCats.filter((c) => Boolean(c.parentId)).forEach((pc) => {
        const pid = pc.parentId ? parsedMap.get(pc.parentId) || (existingIds.has(pc.parentId) ? pc.parentId : undefined) : undefined;
        bindCat(pc, pid);
      });

      const fallback = existingIds.has('common') ? 'common' : categories[0]?.id || addList[0]?.id || 'common';
      finalLinks = finalLinks.map((l) => ({
        ...l,
        categoryId: parsedMap.get(l.categoryId) || (existingIds.has(l.categoryId) ? l.categoryId : fallback),
      }));
      finalCats = addList;
    }

    onImport(finalLinks, finalCats);
    if (opts.search && staged.searchConfig) onImportSearchConfig?.(staged.searchConfig);
    if (opts.site && staged.siteSettings) onImportSiteSettings?.(staged.siteSettings);
    if (opts.ai && staged.aiConfig) onImportAIConfig?.(staged.aiConfig);
    close();
  };

  const canConfirm = Boolean(
    staged && (staged.links.length > 0 || (opts.search && staged.searchConfig) || (opts.site && staged.siteSettings) || (opts.ai && staged.aiConfig))
  );

  return (
    <Modal
      isOpen={isOpen}
      onClose={close}
      title="导入书签"
      icon={<Upload size={18} className="text-blue-500" />}
      footer={
        <div className="flex justify-end gap-2">
          {step === 'upload' ? (
            <button type="button" onClick={close} className="btn-secondary px-4 py-2">取消</button>
          ) : (
            <>
              <button type="button" onClick={reset} className="btn-secondary px-4 py-2">重新选择</button>
              <button type="button" onClick={execute} disabled={!canConfirm} className="btn-primary px-4 py-2">
                <Check size={15} /> 确认导入 ({staged?.links.length || 0})
              </button>
            </>
          )}
        </div>
      }
    >
      <div className="p-5 space-y-4">
        {error && (
          <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 text-xs flex items-center gap-2">
            <AlertCircle size={15} className="shrink-0" /> {error}
          </div>
        )}

        {step === 'upload' ? (
          <div className="grid sm:grid-cols-2 gap-3">
            {[
              { type: 'html' as const, ref: htmlRef, accept: '.html,.htm', icon: FileText, color: 'bg-blue-500/10 text-blue-600 dark:text-blue-400', title: 'HTML 书签文件', sub: 'Chrome / Edge / Firefox' },
              { type: 'json' as const, ref: jsonRef, accept: '.json', icon: Database, color: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400', title: 'JSON 备份文件', sub: 'cloudnav_backup.json' },
            ].map((item) => (
              <div
                key={item.type}
                onClick={() => item.ref.current?.click()}
                className="flex flex-col items-center justify-center gap-3 py-8 px-4 border-2 border-dashed border-slate-200 dark:border-white/10 rounded-2xl bg-slate-50/70 dark:bg-white/[0.02] hover:border-blue-400 hover:bg-blue-50/40 dark:hover:bg-blue-500/10 transition-all cursor-pointer text-center"
              >
                <input type="file" ref={item.ref} className="hidden" accept={item.accept} onChange={(e) => handleFile(e, item.type)} />
                <div className={`p-3.5 rounded-2xl ${item.color}`}><item.icon size={28} /></div>
                <div>
                  <div className="text-sm font-semibold text-slate-900 dark:text-white">{analyzing === item.type ? '正在分析...' : item.title}</div>
                  <div className="text-xs text-slate-400 mt-0.5">{item.sub}</div>
                </div>
              </div>
            ))}
          </div>
        ) : staged && (
          <div className="space-y-4">
            <div className="grid grid-cols-3 gap-2.5 text-center">
              {[
                { label: '新增链接', value: staged.links.length, cls: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400' },
                { label: '重复跳过', value: staged.dupCount, cls: 'bg-slate-100 dark:bg-white/[0.06] text-slate-600 dark:text-slate-300' },
                { label: '新增分类', value: mode === 'original' ? staged.newCatsCount : 0, cls: 'bg-violet-500/10 text-violet-600 dark:text-violet-400' },
              ].map((s) => (
                <div key={s.label} className={`p-3 rounded-xl ${s.cls}`}>
                  <div className="text-xl font-bold tabular-nums">{s.value}</div>
                  <div className="text-[11px] opacity-80">{s.label}</div>
                </div>
              ))}
            </div>

            {staged.links.length > 0 && (
              <div className="space-y-2.5">
                <label className={`flex items-start gap-3 p-3 rounded-xl border cursor-pointer ${mode === 'original' ? 'border-blue-500 bg-blue-500/10' : 'border-slate-200 dark:border-white/10'}`}>
                  <input type="radio" name="mode" checked={mode === 'original'} onChange={() => setMode('original')} className="mt-1" />
                  <div>
                    <div className="flex items-center gap-1.5 text-sm font-medium dark:text-white"><ListTree size={15} /> 保持原目录结构</div>
                    <p className="text-xs text-slate-500 mt-0.5">同名分类自动归入现有目录，不存在则自动新建</p>
                  </div>
                </label>

                <label className={`flex items-start gap-3 p-3 rounded-xl border cursor-pointer ${mode === 'merge' ? 'border-blue-500 bg-blue-500/10' : 'border-slate-200 dark:border-white/10'}`}>
                  <input type="radio" name="mode" checked={mode === 'merge'} onChange={() => setMode('merge')} className="mt-1" />
                  <div className="w-full">
                    <div className="flex items-center gap-1.5 text-sm font-medium dark:text-white"><FolderInput size={15} /> 全部导入到指定目录</div>
                    <select value={targetCatId} onChange={(e) => setTargetCatId(e.target.value)} disabled={mode !== 'merge'} onClick={(e) => e.stopPropagation()} className="field-input mt-2">
                      {categories.filter((c) => !c.parentId).map((p) => (
                        <React.Fragment key={p.id}>
                          <option value={p.id}>{p.name}</option>
                          {categories.filter((c) => c.parentId === p.id).map((s) => <option key={s.id} value={s.id}>{p.name} / {s.name}</option>)}
                        </React.Fragment>
                      ))}
                    </select>
                  </div>
                </label>
              </div>
            )}

            {(staged.searchConfig || staged.siteSettings || staged.aiConfig) && (
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-white/[0.04] border border-slate-200/70 dark:border-white/[0.08] space-y-1.5 text-xs text-slate-600 dark:text-slate-300">
                <div className="font-medium text-slate-500">附加配置（按需勾选覆盖）</div>
                {staged.searchConfig && <label className="flex items-center gap-2 cursor-pointer"><input type="checkbox" checked={opts.search} onChange={(e) => setOpts({ ...opts, search: e.target.checked })} /> 恢复站外搜索源配置</label>}
                {staged.siteSettings && <label className="flex items-center gap-2 cursor-pointer"><input type="checkbox" checked={opts.site} onChange={(e) => setOpts({ ...opts, site: e.target.checked })} /> 恢复网站设置</label>}
                {staged.aiConfig && <label className="flex items-center gap-2 cursor-pointer"><input type="checkbox" checked={opts.ai} onChange={(e) => setOpts({ ...opts, ai: e.target.checked })} /> 覆盖当前 AI 配置（含 API Key）</label>}
              </div>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
};

export default ImportModal;
