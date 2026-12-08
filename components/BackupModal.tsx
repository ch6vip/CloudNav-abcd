import React, { useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, Cloud, Download, Save, ShieldAlert, Upload } from 'lucide-react';
import { AIConfig, BackupPayload, Category, LinkItem, SearchConfig, SiteSettings, WebDavConfig } from '../types';
import { checkWebDavConnection, downloadBackup, uploadBackup, uploadBackupWithTimestamp } from '../services/webDavService';
import { downloadHtmlFile, downloadTextFile, generateBookmarkHtml } from '../services/exportService';
import { Modal } from './ui';

interface BackupModalProps {
  isOpen: boolean;
  onClose: () => void;
  links: LinkItem[];
  categories: Category[];
  onRestore: (links: LinkItem[], categories: Category[]) => void;
  webDavConfig: WebDavConfig;
  onSaveWebDavConfig: (config: WebDavConfig) => void;
  searchConfig: SearchConfig;
  onRestoreSearchConfig: (cfg: SearchConfig) => void;
  aiConfig: AIConfig;
  onRestoreAIConfig: (cfg: AIConfig) => void;
  siteSettings: SiteSettings;
  onRestoreSiteSettings: (settings: SiteSettings) => void;
}

const BackupModal: React.FC<BackupModalProps> = ({
  isOpen, onClose, links, categories, onRestore, webDavConfig, onSaveWebDavConfig,
  searchConfig, onRestoreSearchConfig, aiConfig, onRestoreAIConfig, siteSettings, onRestoreSiteSettings,
}) => {
  const [config, setConfig] = useState(webDavConfig);
  const [testing, setTesting] = useState(false);
  const [testState, setTestState] = useState<{ ok: boolean; msg?: string } | null>(null);
  const [sync, setSync] = useState<{ state: 'idle' | 'busy' | 'ok' | 'err'; msg: string }>({ state: 'idle', msg: '' });
  const [includeAI, setIncludeAI] = useState(false);
  const [confirmRestore, setConfirmRestore] = useState(false);

  useEffect(() => {
    if (isOpen) { setConfig(webDavConfig); setTestState(null); setSync({ state: 'idle', msg: '' }); setConfirmRestore(false); }
  }, [isOpen, webDavConfig]);

  const payload = (): BackupPayload => ({ links, categories, searchConfig, siteSettings, ...(includeAI ? { aiConfig } : {}) });

  const testConn = async () => {
    setTesting(true); setTestState(null);
    const r = await checkWebDavConnection(config);
    setTestState({ ok: r.success, msg: r.error });
    setTesting(false);
  };

  const runSync = async (action: 'upload' | 'timestamp' | 'restore') => {
    if (sync.state === 'busy') return;
    setConfirmRestore(false);
    setSync({ state: 'busy', msg: action === 'restore' ? '正在下载...' : '正在上传...' });
    if (action === 'upload') {
      const r = await uploadBackup(config, payload());
      setSync(r.success ? { state: 'ok', msg: '备份成功！' } : { state: 'err', msg: r.error || '上传失败' });
    } else if (action === 'timestamp') {
      const r = await uploadBackupWithTimestamp(config, payload());
      setSync(r.success ? { state: 'ok', msg: `备份成功: ${r.filename}` } : { state: 'err', msg: r.error || '上传失败' });
    } else {
      const r = await downloadBackup(config);
      if (r.data) {
        onRestore(r.data.links, r.data.categories);
        if (r.data.searchConfig) onRestoreSearchConfig(r.data.searchConfig);
        if (r.data.siteSettings) onRestoreSiteSettings(r.data.siteSettings);
        if (r.data.aiConfig) onRestoreAIConfig(r.data.aiConfig);
        setSync({ state: 'ok', msg: '恢复成功！' });
      } else {
        setSync({ state: 'err', msg: r.error || '下载失败或格式错误' });
      }
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="备份与恢复" icon={<Cloud size={18} className="text-blue-500" />} maxWidth="max-w-2xl">
      <div className="p-5 space-y-5">
        <section className="space-y-3">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <h4 className="text-sm font-semibold dark:text-white">
              WebDAV 设置（<a href="https://www.opendrive.com/login" target="_blank" rel="noopener noreferrer" className="text-blue-500 hover:underline">OpenDrive</a> / <a href="https://infini-cloud.net/en/modules/mypage/usage/" target="_blank" rel="noopener noreferrer" className="text-blue-500 hover:underline">InfiniCloud</a> 等）
            </h4>
            <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
              <input type="checkbox" checked={config.enabled} onChange={(e) => setConfig({ ...config, enabled: e.target.checked })} className="rounded text-blue-600" />
              启用 WebDAV
            </label>
          </div>

          <div className={`space-y-3 transition-opacity ${!config.enabled ? 'opacity-45 pointer-events-none' : ''}`}>
            <input type="url" value={config.url} onChange={(e) => setConfig({ ...config, url: e.target.value })} placeholder="HTTPS 服务器地址，如 https://webdav.opendrive.com/" className="field-input" />
            <div className="grid sm:grid-cols-2 gap-3">
              <input type="text" value={config.username} onChange={(e) => setConfig({ ...config, username: e.target.value })} placeholder="用户名" className="field-input" />
              <input type="password" value={config.password} onChange={(e) => setConfig({ ...config, password: e.target.value })} placeholder="应用密码" className="field-input" />
            </div>
            <div className="flex items-center gap-2.5 flex-wrap">
              <button type="button" onClick={testConn} disabled={testing} className="btn-secondary px-3 py-1.5 text-xs">{testing ? '连接中...' : '测试连接'}</button>
              <button type="button" onClick={() => { onSaveWebDavConfig(config); if (config.enabled) void testConn(); }} className="btn-primary px-3 py-1.5 text-xs"><Save size={12} /> 保存配置</button>
              {testState && (
                <span className={`text-xs flex items-center gap-1 ${testState.ok ? 'text-emerald-500' : 'text-rose-500'}`}>
                  {testState.ok ? <CheckCircle2 size={13} /> : <AlertCircle size={13} />} {testState.ok ? '连接成功' : testState.msg || '连接失败'}
                </span>
              )}
            </div>
          </div>
        </section>

        <label className="flex items-center gap-2 p-3 rounded-xl bg-amber-500/10 border border-amber-500/20 text-xs text-amber-800 dark:text-amber-200 cursor-pointer">
          <input type="checkbox" checked={includeAI} onChange={(e) => setIncludeAI(e.target.checked)} className="rounded text-amber-600" />
          <ShieldAlert size={14} className="shrink-0" />
          <span>备份/导出中包含明文 AI API Key（默认不导出以防密钥泄露）</span>
        </label>

        <section className="space-y-3">
          <div className="grid sm:grid-cols-3 gap-3">
            {[
              { label: '上传备份', sub: '覆盖云端数据', icon: Upload, color: 'text-blue-500', onClick: () => runSync('upload') },
              { label: '从 WebDAV 恢复', sub: '覆盖当前数据', icon: Download, color: 'text-violet-500', onClick: () => setConfirmRestore(true) },
              { label: '时间戳快照', sub: '保留历史版本', icon: Upload, color: 'text-emerald-500', onClick: () => runSync('timestamp') },
            ].map((b) => (
              <button
                key={b.label}
                type="button"
                disabled={!config.enabled || sync.state === 'busy'}
                onClick={b.onClick}
                className="flex flex-col items-center p-4 rounded-2xl border border-slate-200/80 dark:border-white/[0.08] bg-slate-50/60 dark:bg-white/[0.03] hover:border-blue-400/60 transition-all disabled:opacity-45"
              >
                <b.icon size={24} className={`${b.color} mb-2`} />
                <span className="text-sm font-medium dark:text-white">{b.label}</span>
                <span className="text-[11px] text-slate-400 mt-0.5">{b.sub}</span>
              </button>
            ))}
          </div>

          {confirmRestore && (
            <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-between gap-3">
              <span className="text-xs text-amber-800 dark:text-amber-200">确认用云端备份覆盖当前书签和分类？</span>
              <div className="flex gap-2 shrink-0">
                <button type="button" onClick={() => setConfirmRestore(false)} className="btn-secondary px-2.5 py-1 text-xs">取消</button>
                <button type="button" onClick={() => runSync('restore')} className="btn-primary px-2.5 py-1 text-xs">确认恢复</button>
              </div>
            </div>
          )}

          {sync.state !== 'idle' && (
            <div className={`text-xs text-center p-2.5 rounded-xl font-medium ${sync.state === 'ok' ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400' : sync.state === 'err' ? 'bg-rose-500/10 text-rose-500' : 'bg-blue-500/10 text-blue-500'}`}>
              {sync.msg}
            </div>
          )}
        </section>

        <section className="grid sm:grid-cols-2 gap-3 pt-2 border-t border-slate-200/70 dark:border-white/[0.08]">
          <button
            type="button"
            onClick={() => downloadHtmlFile(generateBookmarkHtml(links, categories), `bookmarks_${new Date().toISOString().split('T')[0]}.html`)}
            className="flex items-center justify-between p-3.5 rounded-xl bg-slate-50/80 dark:bg-white/[0.04] border border-slate-200/70 dark:border-white/[0.07] hover:border-blue-400 transition-all text-left"
          >
            <div>
              <div className="text-sm font-medium dark:text-white">导出 HTML 书签</div>
              <div className="text-[11px] text-slate-400">兼容主流浏览器，保留两级目录</div>
            </div>
            <Download size={16} className="text-blue-500 shrink-0" />
          </button>

          <button
            type="button"
            onClick={() => downloadTextFile(JSON.stringify(payload(), null, 2), 'cloudnav_backup.json', 'application/json;charset=utf-8')}
            className="flex items-center justify-between p-3.5 rounded-xl bg-slate-50/80 dark:bg-white/[0.04] border border-slate-200/70 dark:border-white/[0.07] hover:border-blue-400 transition-all text-left"
          >
            <div>
              <div className="text-sm font-medium dark:text-white">导出 JSON 备份</div>
              <div className="text-[11px] text-slate-400">与 WebDAV 格式一致，方便迁移</div>
            </div>
            <Download size={16} className="text-emerald-500 shrink-0" />
          </button>
        </section>
      </div>
    </Modal>
  );
};

export default BackupModal;
