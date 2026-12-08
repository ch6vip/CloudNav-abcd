import React, { useEffect, useRef, useState } from 'react';
import {
  X,
  Upload,
  FileText,
  Check,
  AlertCircle,
  FolderInput,
  ListTree,
  Database,
} from 'lucide-react';
import { AIConfig, BackupPayload, Category, LinkItem, SearchConfig, SiteSettings } from '../types';
import { parseBookmarks } from '../services/bookmarkParser';
import { isSafeHttpUrl, normalizeUrlForDedup } from '../shared/url';

interface ImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  existingLinks: LinkItem[];
  categories: Category[];
  onImport: (newLinks: LinkItem[], newCategories: Category[]) => void;
  onImportSearchConfig?: (searchConfig: SearchConfig) => void;
  onImportAIConfig?: (aiConfig: AIConfig) => void;
  onImportSiteSettings?: (settings: SiteSettings) => void;
}

const ImportModal: React.FC<ImportModalProps> = ({
  isOpen,
  onClose,
  existingLinks,
  categories,
  onImport,
  onImportSearchConfig,
  onImportAIConfig,
  onImportSiteSettings,
}) => {
  const [step, setStep] = useState<'upload' | 'preview'>('upload');
  const [analyzing, setAnalyzing] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const [newLinksCount, setNewLinksCount] = useState(0);
  const [duplicateCount, setDuplicateCount] = useState(0);
  const [newCategoriesCount, setNewCategoriesCount] = useState(0);

  // 保存完整解析结果（含与现有同名的分类），确保执行导入时可准确按名称重映射到已有分类 ID
  const [parsedLinks, setParsedLinks] = useState<LinkItem[]>([]);
  const [allParsedCategories, setAllParsedCategories] = useState<Category[]>([]);
  const [parsedSearchConfig, setParsedSearchConfig] = useState<SearchConfig | null>(null);
  const [parsedAIConfig, setParsedAIConfig] = useState<AIConfig | null>(null);
  const [parsedSiteSettings, setParsedSiteSettings] = useState<SiteSettings | null>(null);

  const [importMode, setImportMode] = useState<'original' | 'merge'>('original');
  const [targetCategoryId, setTargetCategoryId] = useState<string>(categories[0]?.id || 'common');
  const [importType, setImportType] = useState<'html' | 'json'>('html');
  const [shouldImportSearchConfig, setShouldImportSearchConfig] = useState(true);
  const [shouldImportAIConfig, setShouldImportAIConfig] = useState(false);
  const [shouldImportSiteSettings, setShouldImportSiteSettings] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const jsonFileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!categories.some((c) => c.id === targetCategoryId)) {
      setTargetCategoryId(categories[0]?.id || 'common');
    }
  }, [categories, targetCategoryId]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') handleClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen]);

  const parseJsonBackup = async (selectedFile: File): Promise<BackupPayload> => {
    const text = await selectedFile.text();
    const data = JSON.parse(text) as Partial<BackupPayload>;

    if (!Array.isArray(data.links) || !Array.isArray(data.categories)) {
      throw new Error('Invalid backup file format');
    }

    const safeLinks = data.links.filter(
      (l): l is LinkItem =>
        Boolean(l && typeof l.url === 'string' && isSafeHttpUrl(l.url) && typeof l.title === 'string')
    );

    return {
      links: safeLinks,
      categories: data.categories,
      searchConfig: data.searchConfig,
      aiConfig: data.aiConfig,
      siteSettings: data.siteSettings,
    };
  };

  if (!isOpen) return null;

  const resetState = () => {
    setStep('upload');
    setErrorMsg('');
    setParsedLinks([]);
    setAllParsedCategories([]);
    setParsedSearchConfig(null);
    setParsedAIConfig(null);
    setParsedSiteSettings(null);
    setNewLinksCount(0);
    setDuplicateCount(0);
    setNewCategoriesCount(0);
    setImportType('html');
    setShouldImportSearchConfig(true);
    setShouldImportAIConfig(false);
    setShouldImportSiteSettings(false);
    if (fileInputRef.current) fileInputRef.current.value = '';
    if (jsonFileInputRef.current) jsonFileInputRef.current.value = '';
  };

  const handleClose = () => {
    resetState();
    onClose();
  };

  const handleFileChange = async (
    e: React.ChangeEvent<HTMLInputElement>,
    type: 'html' | 'json'
  ) => {
    const selectedFile = e.target.files?.[0];
    if (!selectedFile) return;

    setErrorMsg('');
    setAnalyzing(true);
    setImportType(type);

    try {
      const result: BackupPayload =
        type === 'html'
          ? await parseBookmarks(selectedFile)
          : await parseJsonBackup(selectedFile);

      // 去重：同时检查现有书签与导入文件内部重复
      const seenUrls = new Set(existingLinks.map((l) => normalizeUrlForDedup(l.url)));
      const uniqueNewLinks: LinkItem[] = [];
      let duplicates = 0;

      for (const link of result.links) {
        const normalizedUrl = normalizeUrlForDedup(link.url);
        if (seenUrls.has(normalizedUrl)) {
          duplicates++;
        } else {
          seenUrls.add(normalizedUrl);
          uniqueNewLinks.push(link);
        }
      }

      const existingCategoryNames = new Set(categories.map((c) => c.name));
      const uniqueNewCatsCount = result.categories.filter(
        (c) => !existingCategoryNames.has(c.name)
      ).length;

      setParsedLinks(uniqueNewLinks);
      setAllParsedCategories(result.categories);
      setParsedSearchConfig(result.searchConfig || null);
      setParsedAIConfig(result.aiConfig || null);
      setParsedSiteSettings(result.siteSettings || null);
      setNewLinksCount(uniqueNewLinks.length);
      setDuplicateCount(duplicates);
      setNewCategoriesCount(uniqueNewCatsCount);
      setStep('preview');
    } catch (error) {
      console.error(error);
      setErrorMsg(
        type === 'html'
          ? '解析文件失败，请确保是标准的 Chrome/Edge/Firefox HTML 书签文件。'
          : '解析文件失败，请确保是有效的 cloudnav_backup.json 文件。'
      );
    } finally {
      setAnalyzing(false);
    }
  };

  const executeImport = () => {
    let finalLinks = [...parsedLinks];
    let finalCategories: Category[] = [];

    if (importMode === 'merge') {
      finalLinks = finalLinks.map((link) => ({
        ...link,
        categoryId: targetCategoryId,
      }));
      finalCategories = [];
    } else {
      // 建立「解析分类 ID -> 最终分类 ID」的完整映射表，同时正确处理父子两级目录
      const existingByName = new Map<string, string>(categories.map((c) => [c.name, c.id]));
      const existingById = new Set(categories.map((c) => c.id));
      const parsedIdToFinalId = new Map<string, string>();
      const categoriesToAdd: Category[] = [];

      // 先处理一级分类
      const parsedParents = allParsedCategories.filter((c) => !c.parentId);
      const parsedChildren = allParsedCategories.filter((c) => Boolean(c.parentId));

      for (const pc of parsedParents) {
        const existingId = existingByName.get(pc.name);
        if (existingId) {
          parsedIdToFinalId.set(pc.id, existingId);
        } else {
          parsedIdToFinalId.set(pc.id, pc.id);
          existingByName.set(pc.name, pc.id);
          categoriesToAdd.push({ ...pc, parentId: undefined });
        }
      }

      // 再处理二级分类并重映射 parentId
      for (const pc of parsedChildren) {
        const mappedParentId = pc.parentId
          ? parsedIdToFinalId.get(pc.parentId) ||
            (existingById.has(pc.parentId) ? pc.parentId : undefined)
          : undefined;
        const existingId = existingByName.get(pc.name);
        if (existingId) {
          parsedIdToFinalId.set(pc.id, existingId);
        } else {
          parsedIdToFinalId.set(pc.id, pc.id);
          existingByName.set(pc.name, pc.id);
          categoriesToAdd.push({ ...pc, parentId: mappedParentId });
        }
      }

      const fallbackCategoryId = existingById.has('common')
        ? 'common'
        : categories[0]?.id || categoriesToAdd[0]?.id || 'common';

      finalLinks = finalLinks.map((link) => {
        const remapped = parsedIdToFinalId.get(link.categoryId);
        if (remapped) {
          return { ...link, categoryId: remapped };
        }
        if (existingById.has(link.categoryId)) {
          return link;
        }
        return { ...link, categoryId: fallbackCategoryId };
      });

      finalCategories = categoriesToAdd;
    }

    onImport(finalLinks, finalCategories);

    if (shouldImportSearchConfig && parsedSearchConfig && onImportSearchConfig) {
      onImportSearchConfig(parsedSearchConfig);
    }
    if (shouldImportAIConfig && parsedAIConfig && onImportAIConfig) {
      onImportAIConfig(parsedAIConfig);
    }
    if (shouldImportSiteSettings && parsedSiteSettings && onImportSiteSettings) {
      onImportSiteSettings(parsedSiteSettings);
    }

    handleClose();
  };

  const hasOptionalConfigs = Boolean(
    parsedSearchConfig || parsedAIConfig || parsedSiteSettings
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm"
      onClick={handleClose}
      role="dialog"
      aria-modal="true"
    >
      <div
        className="bg-white dark:bg-slate-800 rounded-2xl shadow-xl w-full max-w-lg overflow-hidden border border-slate-200 dark:border-slate-700"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex justify-between items-center p-4 border-b border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50">
          <h3 className="text-lg font-semibold dark:text-white flex items-center gap-2">
            <Upload size={20} className="text-blue-500" /> 导入书签
          </h3>
          <button
            type="button"
            onClick={handleClose}
            className="p-1 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-full transition-colors"
            aria-label="关闭"
          >
            <X className="w-5 h-5 dark:text-slate-400" />
          </button>
        </div>

        <div className="p-6 max-h-[70vh] overflow-y-auto">
          {errorMsg && (
            <div className="mb-4 p-3 rounded-lg bg-red-50 dark:bg-red-900/20 text-red-600 dark:text-red-400 text-sm flex items-center gap-2">
              <AlertCircle size={16} className="shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {step === 'upload' && (
            <div className="space-y-4">
              <div
                className="flex flex-col items-center justify-center space-y-4 py-8 border-2 border-dashed border-slate-200 dark:border-slate-700 rounded-xl bg-slate-50 dark:bg-slate-800/50 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors cursor-pointer"
                onClick={() => fileInputRef.current?.click()}
              >
                <input
                  type="file"
                  ref={fileInputRef}
                  className="hidden"
                  accept=".html,.htm"
                  onChange={(e) => handleFileChange(e, 'html')}
                />

                {analyzing && importType === 'html' ? (
                  <div className="flex flex-col items-center">
                    <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-blue-500 mb-2" />
                    <span className="text-slate-500">正在分析书签文件...</span>
                  </div>
                ) : (
                  <>
                    <div className="p-4 bg-blue-100 dark:bg-blue-900/30 rounded-full text-blue-600 dark:text-blue-400">
                      <FileText size={32} />
                    </div>
                    <div className="text-center">
                      <p className="text-sm font-medium dark:text-white">点击选择 HTML 文件</p>
                      <p className="text-xs text-slate-500 mt-1">
                        支持 Chrome, Edge, Firefox 导出的书签（支持两级目录）
                      </p>
                    </div>
                  </>
                )}
              </div>

              <div
                className="flex flex-col items-center justify-center space-y-4 py-8 border-2 border-dashed border-slate-200 dark:border-slate-700 rounded-xl bg-slate-50 dark:bg-slate-800/50 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors cursor-pointer"
                onClick={() => jsonFileInputRef.current?.click()}
              >
                <input
                  type="file"
                  ref={jsonFileInputRef}
                  className="hidden"
                  accept=".json"
                  onChange={(e) => handleFileChange(e, 'json')}
                />

                {analyzing && importType === 'json' ? (
                  <div className="flex flex-col items-center">
                    <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-green-500 mb-2" />
                    <span className="text-slate-500">正在分析备份文件...</span>
                  </div>
                ) : (
                  <>
                    <div className="p-4 bg-green-100 dark:bg-green-900/30 rounded-full text-green-600 dark:text-green-400">
                      <Database size={32} />
                    </div>
                    <div className="text-center">
                      <p className="text-sm font-medium dark:text-white">
                        导入 cloudnav_backup.json 文件
                      </p>
                      <p className="text-xs text-slate-500 mt-1">
                        与 WebDAV 备份格式一致，便于数据迁移
                      </p>
                    </div>
                  </>
                )}
              </div>
            </div>
          )}

          {step === 'preview' && (
            <div className="space-y-6">
              <div className="grid grid-cols-3 gap-2">
                <div className="p-3 bg-green-50 dark:bg-green-900/20 rounded-lg text-center border border-green-100 dark:border-green-900/30">
                  <div className="text-xl font-bold text-green-600 dark:text-green-400">
                    {newLinksCount}
                  </div>
                  <div className="text-xs text-green-700 dark:text-green-500">新增链接</div>
                </div>
                <div className="p-3 bg-slate-50 dark:bg-slate-700/50 rounded-lg text-center border border-slate-200 dark:border-slate-600">
                  <div className="text-xl font-bold text-slate-600 dark:text-slate-400">
                    {duplicateCount}
                  </div>
                  <div className="text-xs text-slate-500">重复跳过</div>
                </div>
                <div className="p-3 bg-purple-50 dark:bg-purple-900/20 rounded-lg text-center border border-purple-100 dark:border-purple-900/30">
                  <div className="text-xl font-bold text-purple-600 dark:text-purple-400">
                    {importMode === 'original' ? newCategoriesCount : 0}
                  </div>
                  <div className="text-xs text-purple-700 dark:text-purple-500">新增分类</div>
                </div>
              </div>

              {newLinksCount === 0 && !hasOptionalConfigs ? (
                <div className="flex items-center gap-2 p-3 bg-amber-50 dark:bg-amber-900/20 text-amber-700 dark:text-amber-400 rounded-lg text-sm">
                  <AlertCircle size={16} />
                  <span>未发现新链接，所有链接已存在。</span>
                </div>
              ) : (
                <>
                  {newLinksCount > 0 && (
                    <div className="space-y-3">
                      <label className="text-sm font-medium dark:text-slate-300">导入方式</label>

                      <label
                        className={`flex items-start gap-3 p-3 rounded-lg border cursor-pointer transition-all ${
                          importMode === 'original'
                            ? 'border-blue-500 bg-blue-50 dark:bg-blue-900/20'
                            : 'border-slate-200 dark:border-slate-700'
                        }`}
                      >
                        <input
                          type="radio"
                          name="mode"
                          className="mt-1"
                          checked={importMode === 'original'}
                          onChange={() => setImportMode('original')}
                        />
                        <div>
                          <div className="flex items-center gap-2 font-medium text-sm dark:text-white">
                            <ListTree size={16} /> 保持原目录结构
                          </div>
                          <p className="text-xs text-slate-500 mt-1">
                            同名分类自动归入现有目录，不存在的分类将自动创建。
                          </p>
                        </div>
                      </label>

                      <label
                        className={`flex items-start gap-3 p-3 rounded-lg border cursor-pointer transition-all ${
                          importMode === 'merge'
                            ? 'border-blue-500 bg-blue-50 dark:bg-blue-900/20'
                            : 'border-slate-200 dark:border-slate-700'
                        }`}
                      >
                        <input
                          type="radio"
                          name="mode"
                          className="mt-1"
                          checked={importMode === 'merge'}
                          onChange={() => setImportMode('merge')}
                        />
                        <div className="w-full">
                          <div className="flex items-center gap-2 font-medium text-sm dark:text-white">
                            <FolderInput size={16} /> 全部导入到指定目录
                          </div>
                          <div className="mt-2">
                            <select
                              value={targetCategoryId}
                              onChange={(e) => setTargetCategoryId(e.target.value)}
                              disabled={importMode !== 'merge'}
                              onClick={(e) => e.stopPropagation()}
                              className="w-full text-sm p-2 rounded border border-slate-300 dark:border-slate-600 dark:bg-slate-700 dark:text-white outline-none"
                            >
                              {categories
                                .filter((c) => !c.parentId)
                                .map((parent) => (
                                  <React.Fragment key={parent.id}>
                                    <option value={parent.id}>{parent.name}</option>
                                    {categories
                                      .filter((c) => c.parentId === parent.id)
                                      .map((sub) => (
                                        <option key={sub.id} value={sub.id}>
                                          {parent.name} / {sub.name}
                                        </option>
                                      ))}
                                  </React.Fragment>
                                ))}
                            </select>
                          </div>
                        </div>
                      </label>
                    </div>
                  )}

                  {hasOptionalConfigs && (
                    <div className="space-y-2 p-3 rounded-lg bg-slate-50 dark:bg-slate-700/40 border border-slate-200 dark:border-slate-700">
                      <div className="text-xs font-medium text-slate-600 dark:text-slate-300">
                        检测到备份中包含附加配置（可按需勾选覆盖）
                      </div>
                      {parsedSearchConfig && (
                        <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={shouldImportSearchConfig}
                            onChange={(e) => setShouldImportSearchConfig(e.target.checked)}
                          />
                          恢复站外搜索源配置
                        </label>
                      )}
                      {parsedSiteSettings && (
                        <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={shouldImportSiteSettings}
                            onChange={(e) => setShouldImportSiteSettings(e.target.checked)}
                          />
                          恢复网站外观与过期策略设置
                        </label>
                      )}
                      {parsedAIConfig && (
                        <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={shouldImportAIConfig}
                            onChange={(e) => setShouldImportAIConfig(e.target.checked)}
                          />
                          覆盖当前 AI 配置（含 API Key）
                        </label>
                      )}
                    </div>
                  )}
                </>
              )}
            </div>
          )}
        </div>

        <div className="p-4 border-t border-slate-200 dark:border-slate-700 flex justify-end gap-3 bg-slate-50 dark:bg-slate-800/50">
          {step === 'upload' ? (
            <button
              type="button"
              onClick={handleClose}
              className="px-4 py-2 text-sm text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors"
            >
              取消
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={resetState}
                className="px-4 py-2 text-sm text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors"
              >
                重新选择
              </button>
              <button
                type="button"
                onClick={executeImport}
                disabled={
                  newLinksCount === 0 &&
                  !(shouldImportSearchConfig && parsedSearchConfig) &&
                  !(shouldImportAIConfig && parsedAIConfig) &&
                  !(shouldImportSiteSettings && parsedSiteSettings)
                }
                className="px-4 py-2 text-sm bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed rounded-lg transition-colors flex items-center gap-2 font-medium"
              >
                <Check size={16} /> 确认导入 ({newLinksCount})
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};

export default ImportModal;
