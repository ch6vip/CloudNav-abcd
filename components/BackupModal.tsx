import React, { useEffect, useState } from 'react';
import {
  X,
  Cloud,
  Download,
  Upload,
  CheckCircle2,
  AlertCircle,
  Save,
  ShieldAlert,
} from 'lucide-react';
import {
  AIConfig,
  BackupPayload,
  Category,
  LinkItem,
  SearchConfig,
  SiteSettings,
  WebDavConfig,
} from '../types';
import {
  checkWebDavConnection,
  downloadBackup,
  uploadBackup,
  uploadBackupWithTimestamp,
} from '../services/webDavService';
import {
  downloadHtmlFile,
  downloadTextFile,
  generateBookmarkHtml,
} from '../services/exportService';

interface BackupModalProps {
  isOpen: boolean;
  onClose: () => void;
  links: LinkItem[];
  categories: Category[];
  onRestore: (links: LinkItem[], categories: Category[]) => void;
  webDavConfig: WebDavConfig;
  onSaveWebDavConfig: (config: WebDavConfig) => void;
  searchConfig: SearchConfig;
  onRestoreSearchConfig: (searchConfig: SearchConfig) => void;
  aiConfig: AIConfig;
  onRestoreAIConfig: (aiConfig: AIConfig) => void;
  siteSettings: SiteSettings;
  onRestoreSiteSettings: (settings: SiteSettings) => void;
}

const BackupModal: React.FC<BackupModalProps> = ({
  isOpen,
  onClose,
  links,
  categories,
  onRestore,
  webDavConfig,
  onSaveWebDavConfig,
  searchConfig,
  onRestoreSearchConfig,
  aiConfig,
  onRestoreAIConfig,
  siteSettings,
  onRestoreSiteSettings,
}) => {
  const [config, setConfig] = useState<WebDavConfig>(webDavConfig);
  const [isTesting, setIsTesting] = useState(false);
  const [testResult, setTestResult] = useState<'success' | 'fail' | null>(null);
  const [testError, setTestError] = useState('');
  const [syncStatus, setSyncStatus] = useState<
    'idle' | 'uploading' | 'downloading' | 'success' | 'error'
  >('idle');
  const [statusMsg, setStatusMsg] = useState('');
  const [includeAISecrets, setIncludeAISecrets] = useState(false);
  const [confirmingRestore, setConfirmingRestore] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setConfig(webDavConfig);
      setTestResult(null);
      setTestError('');
      setSyncStatus('idle');
      setStatusMsg('');
      setConfirmingRestore(false);
    }
  }, [isOpen, webDavConfig]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  const buildBackupPayload = (): BackupPayload => ({
    links,
    categories,
    searchConfig,
    siteSettings,
    ...(includeAISecrets ? { aiConfig } : {}),
  });

  const handleTestConnection = async () => {
    setIsTesting(true);
    setTestResult(null);
    setTestError('');
    const result = await checkWebDavConnection(config);
    setTestResult(result.success ? 'success' : 'fail');
    if (!result.success) {
      setTestError(result.error || '连接失败');
    }
    setIsTesting(false);
  };

  const handleSaveConfig = () => {
    onSaveWebDavConfig(config);
    if (config.enabled) {
      handleTestConnection();
    }
  };

  const isBusy = syncStatus === 'uploading' || syncStatus === 'downloading';

  const handleBackupToCloud = async () => {
    if (isBusy) return;
    setSyncStatus('uploading');
    setStatusMsg('正在上传...');
    const result = await uploadBackup(config, buildBackupPayload());
    if (result.success) {
      setSyncStatus('success');
      setStatusMsg('备份成功！');
    } else {
      setSyncStatus('error');
      setStatusMsg(result.error || '上传失败，请检查配置或网络。');
    }
  };

  const handleBackupToCloudWithTimestamp = async () => {
    if (isBusy) return;
    setSyncStatus('uploading');
    setStatusMsg('正在上传...');
    const result = await uploadBackupWithTimestamp(config, buildBackupPayload());
    if (result.success) {
      setSyncStatus('success');
      setStatusMsg(`备份成功！文件名: ${result.filename}`);
    } else {
      setSyncStatus('error');
      setStatusMsg(result.error || '上传失败，请检查配置或网络。');
    }
  };

  const executeRestoreFromCloud = async () => {
    if (isBusy) return;
    setConfirmingRestore(false);
    setSyncStatus('downloading');
    setStatusMsg('正在下载...');
    const { data, error } = await downloadBackup(config);

    if (data) {
      onRestore(data.links, data.categories);
      if (data.searchConfig) {
        onRestoreSearchConfig(data.searchConfig);
      }
      if (data.siteSettings) {
        onRestoreSiteSettings(data.siteSettings);
      }
      if (data.aiConfig) {
        onRestoreAIConfig(data.aiConfig);
      }
      setSyncStatus('success');
      setStatusMsg('恢复成功！');
    } else {
      setSyncStatus('error');
      setStatusMsg(error || '下载失败或文件格式错误。');
    }
  };

  const handleExportHtml = () => {
    const html = generateBookmarkHtml(links, categories);
    const dateStr = new Date().toISOString().split('T')[0];
    downloadHtmlFile(html, `bookmarks_${dateStr}.html`);
  };

  const handleExportJson = () => {
    const json = JSON.stringify(buildBackupPayload(), null, 2);
    downloadTextFile(json, 'cloudnav_backup.json', 'application/json;charset=utf-8');
  };

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
    >
      <div
        className="bg-white dark:bg-slate-800 rounded-2xl shadow-2xl w-full max-w-2xl overflow-hidden border border-slate-200 dark:border-slate-700 max-h-[90vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex justify-between items-center p-4 border-b border-slate-200 dark:border-slate-700">
          <h3 className="text-lg font-semibold dark:text-white flex items-center gap-2">
            <Cloud className="text-blue-500" /> 备份与恢复
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1 hover:bg-slate-100 dark:hover:bg-slate-700 rounded-full transition-colors"
            aria-label="关闭"
          >
            <X className="w-5 h-5 dark:text-slate-400" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          <section className="space-y-4">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <h4 className="font-medium text-slate-800 dark:text-slate-200">
                WebDAV 设置 (OpenDrive{' '}
                <a
                  href="https://www.opendrive.com/login"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-blue-500 hover:text-blue-600 underline"
                >
                  登录
                </a>
                、
                <a
                  href="https://www.opendrive.com/signup"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-blue-500 hover:text-blue-600 underline"
                >
                  注册
                </a>{' '}
                /{' '}
                <a
                  href="https://infini-cloud.net/en/modules/mypage/usage/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-blue-500 hover:text-blue-600 underline"
                >
                  InfiniCloud
                </a>
                等)
              </h4>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={config.enabled}
                  onChange={(e) => setConfig({ ...config, enabled: e.target.checked })}
                  className="rounded text-blue-600 focus:ring-blue-500"
                />
                <span className="text-sm text-slate-600 dark:text-slate-400">启用 WebDAV</span>
              </label>
            </div>

            <div
              className={`space-y-3 transition-opacity ${
                !config.enabled ? 'opacity-50 pointer-events-none' : ''
              }`}
            >
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">
                  服务器地址 (仅支持 HTTPS 公网地址)
                </label>
                <input
                  type="url"
                  value={config.url}
                  onChange={(e) => setConfig({ ...config, url: e.target.value })}
                  placeholder="https://webdav.opendrive.com/"
                  className="w-full p-2 text-sm rounded-lg border border-slate-300 dark:border-slate-600 dark:bg-slate-700 dark:text-white outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-500 mb-1">用户名</label>
                  <input
                    type="text"
                    value={config.username}
                    onChange={(e) => setConfig({ ...config, username: e.target.value })}
                    className="w-full p-2 text-sm rounded-lg border border-slate-300 dark:border-slate-600 dark:bg-slate-700 dark:text-white outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-500 mb-1">应用密码</label>
                  <input
                    type="password"
                    value={config.password}
                    onChange={(e) => setConfig({ ...config, password: e.target.value })}
                    className="w-full p-2 text-sm rounded-lg border border-slate-300 dark:border-slate-600 dark:bg-slate-700 dark:text-white outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              </div>

              <div className="flex items-center gap-3 pt-2 flex-wrap">
                <button
                  type="button"
                  onClick={handleTestConnection}
                  disabled={isTesting}
                  className="px-3 py-1.5 text-xs font-medium bg-slate-100 dark:bg-slate-700 hover:bg-slate-200 dark:hover:bg-slate-600 rounded-md transition-colors"
                >
                  {isTesting ? '连接中...' : '测试连接'}
                </button>
                <button
                  type="button"
                  onClick={handleSaveConfig}
                  className="px-3 py-1.5 text-xs font-medium bg-blue-600 text-white hover:bg-blue-700 rounded-md transition-colors flex items-center gap-1"
                >
                  <Save size={12} /> 保存配置
                </button>
                {testResult === 'success' && (
                  <span className="text-xs text-green-500 flex items-center gap-1">
                    <CheckCircle2 size={12} /> 连接成功
                  </span>
                )}
                {testResult === 'fail' && (
                  <span className="text-xs text-red-500 flex items-center gap-1">
                    <AlertCircle size={12} /> {testError || '连接失败'}
                  </span>
                )}
              </div>
            </div>
          </section>

          <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800/50">
            <label className="flex items-center gap-2 text-xs text-amber-800 dark:text-amber-200 cursor-pointer">
              <input
                type="checkbox"
                checked={includeAISecrets}
                onChange={(e) => setIncludeAISecrets(e.target.checked)}
                className="rounded text-amber-600"
              />
              <ShieldAlert size={14} className="shrink-0" />
              <span>在 WebDAV 与 JSON 备份中包含明文 AI API Key（默认不导出以防密钥泄露）</span>
            </label>
          </div>

          <hr className="border-slate-200 dark:border-slate-700" />

          <section className="space-y-4">
            <h4 className="font-medium text-slate-800 dark:text-slate-200">云端同步操作</h4>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <button
                type="button"
                onClick={handleBackupToCloud}
                disabled={!config.enabled || isBusy}
                className="flex flex-col items-center justify-center p-4 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700/50 transition-all disabled:opacity-50 disabled:cursor-not-allowed group"
              >
                <Upload className="w-8 h-8 text-blue-500 mb-2 group-hover:-translate-y-1 transition-transform" />
                <span className="text-sm font-medium dark:text-white">上传备份</span>
                <span className="text-xs text-slate-500 mt-1">覆盖云端数据</span>
              </button>

              <button
                type="button"
                onClick={() => setConfirmingRestore(true)}
                disabled={!config.enabled || isBusy}
                className="flex flex-col items-center justify-center p-4 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700/50 transition-all disabled:opacity-50 disabled:cursor-not-allowed group"
              >
                <Download className="w-8 h-8 text-purple-500 mb-2 group-hover:-translate-y-1 transition-transform" />
                <span className="text-sm font-medium dark:text-white">从 WebDAV 恢复</span>
                <span className="text-xs text-slate-500 mt-1">覆盖当前数据</span>
              </button>

              <button
                type="button"
                onClick={handleBackupToCloudWithTimestamp}
                disabled={!config.enabled || isBusy}
                className="flex flex-col items-center justify-center p-4 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700/50 transition-all disabled:opacity-50 disabled:cursor-not-allowed group"
              >
                <Upload className="w-8 h-8 text-green-500 mb-2 group-hover:-translate-y-1 transition-transform" />
                <span className="text-sm font-medium dark:text-white">双重备份</span>
                <span className="text-xs text-slate-500 mt-1">带时间戳快照</span>
              </button>
            </div>

            {confirmingRestore && (
              <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 flex items-center justify-between gap-3">
                <span className="text-xs text-amber-800 dark:text-amber-200">
                  确定从 WebDAV 恢复吗？当前书签和分类将被云端备份覆盖。
                </span>
                <div className="flex gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setConfirmingRestore(false)}
                    className="px-2.5 py-1 text-xs rounded-md bg-white dark:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-600"
                  >
                    取消
                  </button>
                  <button
                    type="button"
                    onClick={executeRestoreFromCloud}
                    className="px-2.5 py-1 text-xs rounded-md bg-purple-600 hover:bg-purple-700 text-white font-medium"
                  >
                    确认恢复
                  </button>
                </div>
              </div>
            )}

            {syncStatus !== 'idle' && (
              <div
                className={`text-sm text-center p-2 rounded ${
                  syncStatus === 'success'
                    ? 'bg-green-50 text-green-600 dark:bg-green-900/20'
                    : syncStatus === 'error'
                      ? 'bg-red-50 text-red-600 dark:bg-red-900/20'
                      : 'bg-blue-50 text-blue-600 dark:bg-blue-900/20'
                }`}
              >
                {statusMsg}
              </div>
            )}
          </section>

          <hr className="border-slate-200 dark:border-slate-700" />

          <section className="space-y-4">
            <h4 className="font-medium text-slate-800 dark:text-slate-200">本地导出</h4>
            <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-700/30 flex items-center justify-between gap-3">
              <div>
                <h5 className="text-sm font-medium dark:text-slate-200">导出 HTML 书签文件</h5>
                <p className="text-xs text-slate-500 mt-1">
                  兼容 Chrome, Edge, Firefox 导入格式，完整保留两级目录结构
                </p>
              </div>
              <button
                type="button"
                onClick={handleExportHtml}
                className="px-4 py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-600 hover:border-blue-500 text-slate-700 dark:text-slate-200 rounded-lg text-sm font-medium transition-colors flex items-center gap-2 shrink-0"
              >
                <Download size={16} /> 导出 HTML
              </button>
            </div>

            <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-700/30 flex items-center justify-between gap-3">
              <div>
                <h5 className="text-sm font-medium dark:text-slate-200">
                  导出 cloudnav_backup.json 文件
                </h5>
                <p className="text-xs text-slate-500 mt-1">
                  与 WebDAV 备份格式一致，便于数据迁移
                </p>
              </div>
              <button
                type="button"
                onClick={handleExportJson}
                className="px-4 py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-600 hover:border-blue-500 text-slate-700 dark:text-slate-200 rounded-lg text-sm font-medium transition-colors flex items-center gap-2 shrink-0"
              >
                <Download size={16} /> 导出 JSON
              </button>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
};

export default BackupModal;
