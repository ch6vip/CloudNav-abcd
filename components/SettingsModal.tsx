import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle, Bot, Check, Copy, Download, Eye, EyeOff, Globe, Key, LayoutTemplate,
  Package, PauseCircle, RefreshCw, Save, Sparkles, Wrench,
} from 'lucide-react';
import { AIConfig, LinkItem, SiteSettings } from '../types';
import { generateLinkDescription } from '../services/geminiService';
import { generateExtensionFiles } from '../services/extensionGenerator';
import { downloadTextFile } from '../services/exportService';
import { DEFAULT_SITE_SETTINGS } from '../shared/constants';
import { escapeHtml } from '../shared/url';
import { Modal } from './ui';

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  config: AIConfig;
  siteSettings: SiteSettings;
  onSave: (config: AIConfig, siteSettings: SiteSettings) => void;
  links: LinkItem[];
  onUpdateLinks: (links: LinkItem[]) => void;
  onNotify?: (message: string, type?: 'success' | 'error' | 'info') => void;
}

const makeRandomIcons = (text: string) =>
  Array.from({ length: 6 }, () => {
    const h = Math.floor(Math.random() * 360);
    const c1 = `hsl(${h},78%,52%)`;
    const c2 = `hsl(${(h + 40) % 360},72%,48%)`;
    const ch = (text.trim().charAt(0) || '云').toUpperCase();
    const id = `g_${Math.random().toString(36).slice(2, 8)}`;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><defs><linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="${c1}"/><stop offset="100%" stop-color="${c2}"/></linearGradient></defs><rect width="100%" height="100%" fill="url(#${id})" rx="16"/><text x="50%" y="50%" dy=".35em" fill="#fff" font-family="Arial,sans-serif" font-weight="bold" font-size="32" text-anchor="middle">${escapeHtml(ch)}</text></svg>`;
    const bytes = new TextEncoder().encode(svg);
    return `data:image/svg+xml;base64,${btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join(''))}`;
  });

const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen, onClose, config, siteSettings, onSave, links, onUpdateLinks, onNotify,
}) => {
  const [tab, setTab] = useState<'site' | 'ai' | 'tools'>('site');
  const [ai, setAi] = useState(config);
  const [site, setSite] = useState<SiteSettings>(() => ({ ...DEFAULT_SITE_SETTINGS, ...siteSettings, passwordExpiryDays: siteSettings?.passwordExpiryDays ?? 7 }));
  const [icons, setIcons] = useState<string[]>([]);
  const [bulk, setBulk] = useState({ running: false, confirming: false, cur: 0, total: 0, ok: 0, fail: 0, msg: '' });
  const stopRef = useRef(false);
  const [extPwd, setExtPwd] = useState('');
  const [showPwd, setShowPwd] = useState(false);
  const [browserType, setBrowserType] = useState<'chrome' | 'firefox'>('chrome');
  const [zipping, setZipping] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);
  const domain = typeof window !== 'undefined' ? window.location.origin : '';

  useEffect(() => {
    if (!isOpen) return;
    setAi(config);
    const safe: SiteSettings = {
      title: siteSettings?.title || DEFAULT_SITE_SETTINGS.title,
      navTitle: siteSettings?.navTitle || DEFAULT_SITE_SETTINGS.navTitle,
      favicon: siteSettings?.favicon || '',
      cardStyle: siteSettings?.cardStyle || 'detailed',
      passwordExpiryDays: siteSettings?.passwordExpiryDays ?? 7,
    };
    setSite(safe);
    if (icons.length === 0) setIcons(makeRandomIcons(safe.navTitle));
    setBulk({ running: false, confirming: false, cur: 0, total: 0, ok: 0, fail: 0, msg: '' });
    stopRef.current = false;
  }, [isOpen, config, siteSettings]);

  const extFiles = useMemo(
    () => generateExtensionFiles({ navTitle: site.navTitle, domain, password: extPwd, browserType }),
    [site.navTitle, domain, extPwd, browserType]
  );

  const missingLinks = useMemo(() => links.filter((l) => !l.description?.trim()), [links]);

  const runBulkAI = async () => {
    if (!ai.apiKey) return setBulk((b) => ({ ...b, confirming: false, msg: '请先填写 API Key' }));
    if (missingLinks.length === 0) return setBulk((b) => ({ ...b, confirming: false, msg: '所有链接都已有描述' }));
    stopRef.current = false;
    setBulk({ running: true, confirming: false, cur: 0, total: missingLinks.length, ok: 0, fail: 0, msg: '' });
    const updates = new Map<string, string>();
    let ok = 0, fail = 0;

    for (let i = 0; i < missingLinks.length && !stopRef.current; i++) {
      const link = missingLinks[i];
      const res = await generateLinkDescription(link.title, link.url, ai);
      if (stopRef.current) break;
      if (res.ok && res.text) { updates.set(link.id, res.text); ok++; } else { fail++; }
      setBulk((b) => ({ ...b, cur: i + 1, ok, fail }));
    }

    if (updates.size > 0) onUpdateLinks(links.map((l) => (updates.has(l.id) ? { ...l, description: updates.get(l.id) } : l)));
    setBulk((b) => ({ ...b, running: false, msg: `补全完成：成功 ${ok} 条${fail ? `，失败 ${fail} 条` : ''}` }));
  };

  const renderIconBlob = async (): Promise<Blob | null> => {
    if (!site.favicon) return null;
    try {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.src = site.favicon;
      await new Promise((res, rej) => { img.onload = res; img.onerror = rej; });
      const canvas = Object.assign(document.createElement('canvas'), { width: 128, height: 128 });
      canvas.getContext('2d')?.drawImage(img, 0, 0, 128, 128);
      return await new Promise((res) => canvas.toBlob(res, 'image/png'));
    } catch { return null; }
  };

  const downloadZip = async () => {
    setZipping(true);
    try {
      const { default: JSZip } = await import('jszip');
      const zip = new JSZip();
      zip.file('manifest.json', extFiles.manifestJson);
      zip.file('background.js', extFiles.backgroundJs);
      zip.file('sidebar.html', extFiles.sidebarHtml);
      zip.file('sidebar.js', extFiles.sidebarJs);
      const iconBlob = await renderIconBlob();
      zip.file(iconBlob ? 'icon.png' : 'icon_missing.txt', iconBlob || 'Please save an icon.png manually.');
      const blob = await zip.generateAsync({ type: 'blob' });
      const url = URL.createObjectURL(blob);
      const a = Object.assign(document.createElement('a'), { href: url, download: 'CloudNav-Ext.zip' });
      document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url);
      onNotify?.('扩展压缩包已开始下载', 'success');
    } catch { onNotify?.('打包下载失败', 'error'); }
    finally { setZipping(false); }
  };

  const copyCode = (name: string, code: string) => {
    navigator.clipboard.writeText(code)
      .then(() => { setCopied(name); setTimeout(() => setCopied(null), 1800); })
      .catch(() => onNotify?.('复制失败', 'error'));
  };

  const tabs = [
    { id: 'site' as const, label: '网站设置', icon: LayoutTemplate },
    { id: 'ai' as const, label: 'AI 设置', icon: Bot },
    { id: 'tools' as const, label: '扩展工具', icon: Wrench },
  ];

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      dismissible={!bulk.running}
      title="设置"
      maxWidth="max-w-4xl"
      footer={
        <div className="flex justify-end">
          <button type="button" disabled={bulk.running} onClick={() => { onSave(ai, site); onClose(); }} className="btn-primary px-5 py-2">
            <Save size={16} /> 保存更改
          </button>
        </div>
      }
    >
      <div className="flex flex-col md:flex-row min-h-[460px]">
        <div className="md:w-44 p-2.5 border-b md:border-b-0 md:border-r border-slate-200/70 dark:border-white/[0.08] bg-slate-50/60 dark:bg-white/[0.02] flex md:flex-col gap-1 overflow-x-auto shrink-0">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm font-medium whitespace-nowrap transition-all ${
                tab === t.id ? 'bg-blue-500/15 text-blue-600 dark:text-blue-300' : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-white/[0.06]'
              }`}
            >
              <t.icon size={16} /> {t.label}
            </button>
          ))}
        </div>

        <div className="flex-1 p-5 space-y-5 min-w-0">
          {tab === 'site' && (
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">网页标题 (Title)</label>
                <input type="text" value={site.title} onChange={(e) => setSite({ ...site, title: e.target.value })} className="field-input" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">导航栏标题</label>
                <input type="text" value={site.navTitle} onChange={(e) => setSite({ ...site, navTitle: e.target.value })} className="field-input" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">网站图标 (Favicon URL)</label>
                <div className="flex gap-2.5 items-center">
                  <div className="w-9 h-9 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-white/10 flex items-center justify-center overflow-hidden shrink-0">
                    {site.favicon ? <img src={site.favicon} alt="" className="w-full h-full object-cover" /> : <Globe size={18} className="text-slate-400" />}
                  </div>
                  <input type="text" value={site.favicon} onChange={(e) => setSite({ ...site, favicon: e.target.value })} placeholder="https://example.com/favicon.ico" className="field-input flex-1" />
                </div>
                <div className="mt-2.5 flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex gap-2">
                    {icons.map((ic, i) => (
                      <button key={i} type="button" onClick={() => setSite({ ...site, favicon: ic })} className="w-8 h-8 rounded-lg hover:ring-2 ring-blue-500 overflow-hidden transition-all">
                        <img src={ic} alt="" className="w-full h-full" />
                      </button>
                    ))}
                  </div>
                  <button type="button" onClick={() => setIcons(makeRandomIcons(site.navTitle))} className="btn-ghost px-2.5 py-1 text-xs text-blue-500">
                    <RefreshCw size={12} /> 换一批
                  </button>
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">身份验证过期天数</label>
                <input
                  type="number"
                  min={0}
                  value={site.passwordExpiryDays}
                  onChange={(e) => { const v = parseInt(e.target.value, 10); setSite({ ...site, passwordExpiryDays: Number.isNaN(v) ? 0 : Math.max(0, v) }); }}
                  className="field-input"
                />
                <p className="text-[11px] text-slate-400 mt-1">设为 0 表示永久不过期，默认 7 天后自动失效（点击「保存更改」生效）</p>
              </div>
            </div>
          )}

          {tab === 'ai' && (
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">AI 提供商</label>
                <select value={ai.provider} onChange={(e) => setAi({ ...ai, provider: e.target.value as AIConfig['provider'] })} className="field-input">
                  <option value="gemini">Google Gemini</option>
                  <option value="openai">OpenAI Compatible (ChatGPT / DeepSeek / Claude...)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">API Key</label>
                <div className="relative">
                  <Key size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input type="password" value={ai.apiKey} onChange={(e) => setAi({ ...ai, apiKey: e.target.value })} placeholder="sk-..." className="field-input pl-9 font-mono" />
                </div>
                <p className="text-[11px] text-slate-400 mt-1">登录后同步至受鉴权保护的 Cloudflare KV，AI 请求优先走服务端代理规避跨域。</p>
              </div>
              {ai.provider === 'openai' && (
                <div>
                  <label className="block text-xs font-medium text-slate-500 mb-1">Base URL (HTTPS)</label>
                  <input type="url" value={ai.baseUrl} onChange={(e) => setAi({ ...ai, baseUrl: e.target.value })} placeholder="https://api.openai.com/v1" className="field-input" />
                </div>
              )}
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">模型名称</label>
                <input type="text" value={ai.model} onChange={(e) => setAi({ ...ai, model: e.target.value })} placeholder={ai.provider === 'gemini' ? 'gemini-2.5-flash' : 'gpt-4o-mini'} className="field-input" />
              </div>

              <div className="pt-3 border-t border-slate-200/70 dark:border-white/[0.08] space-y-2.5">
                {bulk.running ? (
                  <div className="space-y-2">
                    <div className="flex justify-between text-xs text-slate-500">
                      <span>生成中 {bulk.cur}/{bulk.total}（成功 {bulk.ok}，失败 {bulk.fail}）</span>
                      <button type="button" onClick={() => { stopRef.current = true; }} className="text-rose-500 flex items-center gap-1 hover:underline"><PauseCircle size={13} /> 停止</button>
                    </div>
                    <div className="w-full h-2 rounded-full bg-slate-200 dark:bg-white/10 overflow-hidden">
                      <div className="h-full bg-blue-500 transition-all" style={{ width: `${bulk.total ? (bulk.cur / bulk.total) * 100 : 0}%` }} />
                    </div>
                  </div>
                ) : bulk.confirming ? (
                  <div className="p-3 rounded-xl bg-violet-500/10 border border-violet-500/30 flex items-center justify-between gap-2">
                    <span className="text-xs text-violet-700 dark:text-violet-300">发现 {missingLinks.length} 条无描述链接，确认批量生成？</span>
                    <div className="flex gap-2">
                      <button type="button" onClick={() => setBulk((b) => ({ ...b, confirming: false }))} className="btn-secondary px-2.5 py-1 text-xs">取消</button>
                      <button type="button" onClick={runBulkAI} className="btn-primary px-2.5 py-1 text-xs">开始</button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setBulk((b) => !ai.apiKey ? { ...b, msg: '请先填写 API Key' } : missingLinks.length === 0 ? { ...b, msg: '所有链接均已有描述' } : { ...b, confirming: true, msg: '' })}
                    className="btn-secondary px-3.5 py-2 text-xs text-violet-600 dark:text-violet-300"
                  >
                    <Sparkles size={15} /> 一键补全缺失描述 ({missingLinks.length})
                  </button>
                )}
                {bulk.msg && <div className="text-xs text-slate-500 flex items-center gap-1.5"><AlertCircle size={13} className="text-blue-500" /> {bulk.msg}</div>}
              </div>
            </div>
          )}

          {tab === 'tools' && (
            <div className="space-y-4">
              <div className="grid sm:grid-cols-2 gap-3 p-3.5 rounded-2xl bg-slate-50/80 dark:bg-white/[0.04] border border-slate-200/70 dark:border-white/[0.06]">
                <div>
                  <label className="text-[11px] text-slate-400 block mb-1">API 域名</label>
                  <code className="block px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-white/10 text-xs font-mono truncate">{domain}</code>
                </div>
                <div>
                  <label className="text-[11px] text-slate-400 block mb-1">访问密码（仅写入导出扩展）</label>
                  <div className="flex gap-1.5">
                    <input type={showPwd ? 'text' : 'password'} value={extPwd} onChange={(e) => setExtPwd(e.target.value)} placeholder="部署时的 PASSWORD" className="field-input flex-1 font-mono text-xs" />
                    <button type="button" onClick={() => setShowPwd((v) => !v)} className="btn-secondary px-2.5">{showPwd ? <EyeOff size={14} /> : <Eye size={14} />}</button>
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between gap-3 flex-wrap">
                <div className="seg-track">
                  {([['chrome', 'Chrome / Edge'], ['firefox', 'Firefox']] as const).map(([id, label]) => (
                    <button key={id} type="button" onClick={() => setBrowserType(id)} className={`seg-item ${browserType === id ? 'seg-active' : ''}`}>{label}</button>
                  ))}
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={async () => {
                      const b = await renderIconBlob();
                      if (!b) return onNotify?.('生成图标失败（可能跨域或未配置图标）', 'error');
                      const u = URL.createObjectURL(b);
                      const a = Object.assign(document.createElement('a'), { href: u, download: 'icon.png' });
                      document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(u);
                    }}
                    className="btn-secondary px-3 py-2 text-xs"
                  >
                    <Download size={14} /> 下载图标
                  </button>
                  <button type="button" onClick={downloadZip} disabled={zipping} className="btn-primary px-4 py-2 text-xs">
                    <Package size={15} /> {zipping ? '打包中...' : '一键下载扩展包 (v7.7)'}
                  </button>
                </div>
              </div>

              <div className="space-y-3">
                {([
                  ['manifest.json', extFiles.manifestJson],
                  ['background.js', extFiles.backgroundJs],
                  ['sidebar.html', extFiles.sidebarHtml],
                  ['sidebar.js', extFiles.sidebarJs],
                ] as const).map(([name, code]) => (
                  <div key={name} className="rounded-xl border border-slate-200/80 dark:border-white/10 overflow-hidden">
                    <div className="flex items-center justify-between px-3 py-1.5 bg-slate-50 dark:bg-white/[0.04] text-xs">
                      <span className="font-mono font-medium text-slate-600 dark:text-slate-300">{name}</span>
                      <div className="flex items-center gap-3">
                        <button type="button" onClick={() => downloadTextFile(code, name)} className="text-slate-500 hover:text-blue-500 flex items-center gap-1"><Download size={12} /> 下载</button>
                        <button type="button" onClick={() => copyCode(name, code)} className="text-blue-500 hover:underline flex items-center gap-1">
                          {copied === name ? <Check size={12} /> : <Copy size={12} />} {copied === name ? '已复制' : '复制'}
                        </button>
                      </div>
                    </div>
                    <pre className="bg-slate-950 text-slate-300 p-3 text-[11px] font-mono overflow-x-auto max-h-40">{code}</pre>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
};

export default SettingsModal;
