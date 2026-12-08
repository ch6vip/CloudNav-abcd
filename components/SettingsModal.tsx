import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  X,
  Save,
  Bot,
  Key,
  Globe,
  Sparkles,
  PauseCircle,
  Wrench,
  Copy,
  Check,
  LayoutTemplate,
  RefreshCw,
  Download,
  Sidebar,
  Keyboard,
  Package,
  Zap,
  Eye,
  EyeOff,
  AlertCircle,
} from 'lucide-react';
import { AIConfig, LinkItem, SiteSettings } from '../types';
import { generateLinkDescription } from '../services/geminiService';
import { generateExtensionFiles } from '../services/extensionGenerator';
import { downloadTextFile } from '../services/exportService';
import { DEFAULT_SITE_SETTINGS } from '../shared/constants';
import { escapeHtml } from '../shared/url';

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

const getRandomColor = () => {
  const h = Math.floor(Math.random() * 360);
  const s = 70 + Math.random() * 20;
  const l = 45 + Math.random() * 15;
  return `hsl(${h}, ${s}%, ${l}%)`;
};

const utf8ToBase64 = (input: string): string => {
  const bytes = new TextEncoder().encode(input);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
};

const generateSvgIcon = (text: string, color1: string, color2: string) => {
  let char = '云';
  if (text && text.trim().length > 0) {
    const first = text.trim().charAt(0);
    char = /^[a-zA-Z]$/.test(first) ? first.toUpperCase() : first;
  }

  const gradientId = `g_${Math.random().toString(36).slice(2, 11)}`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
  <defs>
    <linearGradient id="${gradientId}" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="${color1}"/>
      <stop offset="100%" stop-color="${color2}"/>
    </linearGradient>
  </defs>
  <rect width="100%" height="100%" fill="url(#${gradientId})" rx="16"/>
  <text x="50%" y="50%" dy=".35em" fill="white" font-family="Arial, sans-serif" font-weight="bold" font-size="32" text-anchor="middle">${escapeHtml(char)}</text>
</svg>`;

  try {
    return `data:image/svg+xml;base64,${utf8ToBase64(svg)}`;
  } catch {
    return '';
  }
};

const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  onClose,
  config,
  siteSettings,
  onSave,
  links,
  onUpdateLinks,
  onNotify,
}) => {
  const [activeTab, setActiveTab] = useState<'site' | 'ai' | 'tools'>('site');
  const [localConfig, setLocalConfig] = useState<AIConfig>(config);
  const [localSiteSettings, setLocalSiteSettings] = useState<SiteSettings>(() => ({
    ...DEFAULT_SITE_SETTINGS,
    ...siteSettings,
    passwordExpiryDays: siteSettings?.passwordExpiryDays ?? 7,
  }));

  const [generatedIcons, setGeneratedIcons] = useState<string[]>([]);
  const [isProcessing, setIsProcessing] = useState(false);
  const [progress, setProgress] = useState({ current: 0, total: 0, succeeded: 0, failed: 0 });
  const [bulkConfirming, setBulkConfirming] = useState(false);
  const [bulkMessage, setBulkMessage] = useState('');
  const shouldStopRef = useRef(false);

  // 扩展配置密码不再从 localStorage 读取明文，由用户按需输入并仅保存在当前弹窗内存
  const [extPassword, setExtPassword] = useState('');
  const [showExtPassword, setShowExtPassword] = useState(false);
  const [domain, setDomain] = useState('');
  const [browserType, setBrowserType] = useState<'chrome' | 'firefox'>('chrome');
  const [isZipping, setIsZipping] = useState(false);
  const [copiedStates, setCopiedStates] = useState<Record<string, boolean>>({});

  const updateGeneratedIcons = (text: string) => {
    const newIcons: string[] = [];
    for (let i = 0; i < 6; i++) {
      const c1 = getRandomColor();
      const h2 = (parseInt(c1.split(',')[0].split('(')[1], 10) + 30 + Math.random() * 30) % 360;
      const c2 = `hsl(${h2}, 70%, 50%)`;
      newIcons.push(generateSvgIcon(text, c1, c2));
    }
    setGeneratedIcons(newIcons);
  };

  useEffect(() => {
    if (!isOpen) return;
    setLocalConfig(config);
    const safeSettings: SiteSettings = {
      title: siteSettings?.title || DEFAULT_SITE_SETTINGS.title,
      navTitle: siteSettings?.navTitle || DEFAULT_SITE_SETTINGS.navTitle,
      favicon: siteSettings?.favicon || '',
      cardStyle: siteSettings?.cardStyle || 'detailed',
      // 保留 passwordExpiryDays（含 0 表示永不过期）
      passwordExpiryDays: siteSettings?.passwordExpiryDays ?? 7,
    };
    setLocalSiteSettings(safeSettings);
    if (generatedIcons.length === 0) {
      updateGeneratedIcons(safeSettings.navTitle);
    }

    setIsProcessing(false);
    setIsZipping(false);
    setBulkConfirming(false);
    setBulkMessage('');
    setProgress({ current: 0, total: 0, succeeded: 0, failed: 0 });
    shouldStopRef.current = false;
    setDomain(window.location.origin);
  }, [isOpen, config, siteSettings]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isProcessing) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, isProcessing, onClose]);

  const extensionFiles = useMemo(
    () =>
      generateExtensionFiles({
        navTitle: localSiteSettings.navTitle,
        domain,
        password: extPassword,
        browserType,
      }),
    [localSiteSettings.navTitle, domain, extPassword, browserType]
  );

  const handleChange = <K extends keyof AIConfig>(key: K, value: AIConfig[K]) => {
    setLocalConfig((prev) => ({ ...prev, [key]: value }));
  };

  const handleSiteChange = <K extends keyof SiteSettings>(key: K, value: SiteSettings[K]) => {
    setLocalSiteSettings((prev) => ({ ...prev, [key]: value }));
  };

  const handleSave = () => {
    onSave(localConfig, localSiteSettings);
    onClose();
  };

  const missingLinksCount = useMemo(
    () => links.filter((l) => !l.description?.trim()).length,
    [links]
  );

  const startBulkGenerate = async () => {
    setBulkConfirming(false);
    setBulkMessage('');

    if (!localConfig.apiKey) {
      setBulkMessage('请先填写 API Key');
      return;
    }

    const missingLinks = links.filter((l) => !l.description?.trim());
    if (missingLinks.length === 0) {
      setBulkMessage('所有链接都已有描述！');
      return;
    }

    setIsProcessing(true);
    shouldStopRef.current = false;
    setProgress({ current: 0, total: missingLinks.length, succeeded: 0, failed: 0 });

    const updatedMap = new Map<string, string>();
    let succeeded = 0;
    let failed = 0;

    for (let i = 0; i < missingLinks.length; i++) {
      if (shouldStopRef.current) break;

      const link = missingLinks[i];
      const res = await generateLinkDescription(link.title, link.url, localConfig);
      if (shouldStopRef.current) break;

      if (res.ok && res.text) {
        updatedMap.set(link.id, res.text);
        succeeded++;
      } else {
        // 失败时绝不把错误文案写入书签描述
        failed++;
      }

      setProgress({
        current: i + 1,
        total: missingLinks.length,
        succeeded,
        failed,
      });
    }

    // 批量处理结束后一次性持久化更新，避免每条触发一次全量 KV 写入
    if (updatedMap.size > 0) {
      const nextLinks = links.map((l) =>
        updatedMap.has(l.id) ? { ...l, description: updatedMap.get(l.id) } : l
      );
      onUpdateLinks(nextLinks);
    }

    setIsProcessing(false);
    setBulkMessage(
      `补全完成：成功 ${succeeded} 条${failed > 0 ? `，失败 ${failed} 条` : ''}`
    );
  };

  const handleCopy = (text: string, key: string) => {
    navigator.clipboard
      .writeText(text)
      .then(() => {
        setCopiedStates((prev) => ({ ...prev, [key]: true }));
        setTimeout(() => {
          setCopiedStates((prev) => ({ ...prev, [key]: false }));
        }, 2000);
      })
      .catch(() => {
        onNotify?.('复制失败，请手动复制', 'error');
      });
  };

  const generateIconBlob = async (): Promise<Blob | null> => {
    const iconUrl = localSiteSettings.favicon;
    if (!iconUrl) return null;

    try {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.src = iconUrl;

      await new Promise((resolve, reject) => {
        img.onload = resolve;
        img.onerror = reject;
      });

      const canvas = document.createElement('canvas');
      canvas.width = 128;
      canvas.height = 128;
      const ctx = canvas.getContext('2d');
      if (!ctx) return null;

      ctx.drawImage(img, 0, 0, 128, 128);
      return await new Promise((resolve) => {
        canvas.toBlob((blob) => resolve(blob), 'image/png');
      });
    } catch {
      return null;
    }
  };

  const handleDownloadIcon = async () => {
    const blob = await generateIconBlob();
    if (!blob) {
      onNotify?.('生成图标失败（可能受跨域限制），可右键预览图另存为', 'error');
      return;
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'icon.png';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleDownloadZip = async () => {
    setIsZipping(true);
    try {
      // 动态加载 JSZip，避免增大首屏体积
      const { default: JSZip } = await import('jszip');
      const zip = new JSZip();

      zip.file('manifest.json', extensionFiles.manifestJson);
      zip.file('background.js', extensionFiles.backgroundJs);
      zip.file('sidebar.html', extensionFiles.sidebarHtml);
      zip.file('sidebar.js', extensionFiles.sidebarJs);

      const iconBlob = await generateIconBlob();
      if (iconBlob) {
        zip.file('icon.png', iconBlob);
      } else {
        zip.file(
          'icon_missing.txt',
          'Icon generation failed due to CORS or empty favicon. Please save an icon.png manually.'
        );
      }

      const content = await zip.generateAsync({ type: 'blob' });
      const url = URL.createObjectURL(content);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'CloudNav-Ext.zip';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      onNotify?.('扩展压缩包已开始下载', 'success');
    } catch (e) {
      console.error(e);
      onNotify?.('打包下载失败', 'error');
    } finally {
      setIsZipping(false);
    }
  };

  const renderCodeBlock = (filename: string, code: string) => (
    <div className="rounded-lg border border-slate-200 dark:border-slate-700 overflow-hidden shrink-0">
      <div className="flex justify-between items-center bg-slate-50 dark:bg-slate-700/50 px-3 py-2 border-b border-slate-200 dark:border-slate-700">
        <span className="text-xs font-mono font-medium text-slate-600 dark:text-slate-300">
          {filename}
        </span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => downloadTextFile(code, filename)}
            className="text-xs flex items-center gap-1 text-slate-600 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 hover:underline"
            title="下载文件"
          >
            <Download size={12} />
            Download
          </button>
          <div className="w-px h-3 bg-slate-300 dark:bg-slate-600" />
          <button
            type="button"
            onClick={() => handleCopy(code, filename)}
            className="text-xs flex items-center gap-1 text-blue-600 dark:text-blue-400 hover:underline"
          >
            {copiedStates[filename] ? <Check size={12} /> : <Copy size={12} />}
            {copiedStates[filename] ? 'Copied' : 'Copy'}
          </button>
        </div>
      </div>
      <div className="bg-slate-900 p-3 overflow-x-auto max-h-60">
        <pre className="text-[10px] md:text-xs font-mono text-slate-300 leading-relaxed whitespace-pre">
          {code}
        </pre>
      </div>
    </div>
  );

  if (!isOpen) return null;

  const tabs = [
    { id: 'site', label: '网站设置', icon: LayoutTemplate },
    { id: 'ai', label: 'AI 设置', icon: Bot },
    { id: 'tools', label: '扩展工具', icon: Wrench },
  ] as const;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm"
      onClick={() => !isProcessing && onClose()}
      role="dialog"
      aria-modal="true"
    >
      <div
        className="bg-white dark:bg-slate-800 rounded-2xl shadow-2xl w-full max-w-4xl overflow-hidden border border-slate-200 dark:border-slate-700 flex max-h-[90vh] flex-col md:flex-row"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="w-full md:w-48 bg-slate-50 dark:bg-slate-800/50 border-b md:border-b-0 md:border-r border-slate-200 dark:border-slate-700 flex flex-row md:flex-col p-2 gap-1 overflow-x-auto shrink-0">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                activeTab === tab.id
                  ? 'bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300'
                  : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700'
              }`}
            >
              <tab.icon size={18} />
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden bg-white dark:bg-slate-800">
          <div className="flex justify-between items-center p-4 border-b border-slate-200 dark:border-slate-700 shrink-0">
            <h3 className="text-lg font-semibold dark:text-white">设置</h3>
            <button
              type="button"
              onClick={() => !isProcessing && onClose()}
              className="p-1 hover:bg-slate-100 dark:hover:bg-slate-700 rounded-full transition-colors"
              aria-label="关闭"
            >
              <X className="w-5 h-5 dark:text-slate-400" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-6 pb-12">
            {activeTab === 'site' && (
              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
                    网页标题 (Title)
                  </label>
                  <input
                    type="text"
                    value={localSiteSettings.title}
                    onChange={(e) => handleSiteChange('title', e.target.value)}
                    className="w-full p-2 rounded-lg border border-slate-300 dark:border-slate-600 dark:bg-slate-700 dark:text-white outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
                    导航栏标题
                  </label>
                  <input
                    type="text"
                    value={localSiteSettings.navTitle}
                    onChange={(e) => handleSiteChange('navTitle', e.target.value)}
                    className="w-full p-2 rounded-lg border border-slate-300 dark:border-slate-600 dark:bg-slate-700 dark:text-white outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
                    网站图标 (Favicon URL)
                  </label>
                  <div className="flex gap-3 items-center">
                    <div className="w-10 h-10 rounded-lg bg-slate-100 dark:bg-slate-700 flex items-center justify-center overflow-hidden border border-slate-200 dark:border-slate-600 shrink-0">
                      {localSiteSettings.favicon ? (
                        <img
                          src={localSiteSettings.favicon}
                          alt="Favicon"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <Globe size={20} className="text-slate-400" />
                      )}
                    </div>
                    <input
                      type="text"
                      value={localSiteSettings.favicon}
                      onChange={(e) => handleSiteChange('favicon', e.target.value)}
                      placeholder="https://example.com/favicon.ico"
                      className="flex-1 p-2 rounded-lg border border-slate-300 dark:border-slate-600 dark:bg-slate-700 dark:text-white outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                  <div className="mt-3">
                    <div className="flex items-center justify-between mb-2">
                      <p className="text-xs text-slate-500">
                        选择生成的随机图标 (点击右侧按钮刷新):
                      </p>
                      <button
                        type="button"
                        onClick={() => updateGeneratedIcons(localSiteSettings.navTitle)}
                        className="text-xs flex items-center gap-1 text-blue-600 hover:bg-blue-50 dark:hover:bg-slate-700 px-2 py-1 rounded transition-colors"
                      >
                        <RefreshCw size={12} /> 随机生成
                      </button>
                    </div>
                    <div className="flex gap-2">
                      {generatedIcons.map((icon, idx) => (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => handleSiteChange('favicon', icon)}
                          className="w-8 h-8 rounded hover:ring-2 ring-blue-500 transition-all border border-slate-100 dark:border-slate-600"
                        >
                          <img src={icon} alt="" className="w-full h-full rounded" />
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
                    身份验证过期天数
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={localSiteSettings.passwordExpiryDays}
                    onChange={(e) => {
                      const val = parseInt(e.target.value, 10);
                      handleSiteChange('passwordExpiryDays', Number.isNaN(val) ? 0 : Math.max(0, val));
                    }}
                    className="w-full p-2 rounded-lg border border-slate-300 dark:border-slate-600 dark:bg-slate-700 dark:text-white outline-none focus:ring-2 focus:ring-blue-500"
                  />
                  <p className="text-xs text-slate-500 mt-1">
                    设置为 0 表示永久不过期，默认 7 天后会话自动失效（点击下方「保存更改」生效）
                  </p>
                </div>
              </div>
            )}

            {activeTab === 'ai' && (
              <div className="space-y-6">
                <div>
                  <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
                    AI 提供商
                  </label>
                  <select
                    value={localConfig.provider}
                    onChange={(e) =>
                      handleChange('provider', e.target.value as AIConfig['provider'])
                    }
                    className="w-full p-2 rounded-lg border border-slate-300 dark:border-slate-600 dark:bg-slate-700 dark:text-white outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    <option value="gemini">Google Gemini</option>
                    <option value="openai">OpenAI Compatible (ChatGPT, DeepSeek, Claude...)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
                    API Key
                  </label>
                  <div className="relative">
                    <Key
                      size={16}
                      className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                    />
                    <input
                      type="password"
                      value={localConfig.apiKey}
                      onChange={(e) => handleChange('apiKey', e.target.value)}
                      placeholder="sk-..."
                      className="w-full pl-10 p-2 rounded-lg border border-slate-300 dark:border-slate-600 dark:bg-slate-700 dark:text-white outline-none focus:ring-2 focus:ring-blue-500 font-mono"
                    />
                  </div>
                  <p className="text-xs text-slate-500 mt-1">
                    登录后该配置会同步保存在您专属的 Cloudflare KV 中（受访问密码鉴权保护），AI 请求优先通过服务端代理转发以规避跨域限制。
                  </p>
                </div>

                {localConfig.provider === 'openai' && (
                  <div>
                    <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Base URL (HTTPS API 地址)
                    </label>
                    <input
                      type="url"
                      value={localConfig.baseUrl}
                      onChange={(e) => handleChange('baseUrl', e.target.value)}
                      placeholder="https://api.openai.com/v1"
                      className="w-full p-2 rounded-lg border border-slate-300 dark:border-slate-600 dark:bg-slate-700 dark:text-white outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                )}

                <div>
                  <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
                    模型名称 (Model Name)
                  </label>
                  <input
                    type="text"
                    value={localConfig.model}
                    onChange={(e) => handleChange('model', e.target.value)}
                    placeholder={
                      localConfig.provider === 'gemini' ? 'gemini-2.5-flash' : 'gpt-4o-mini'
                    }
                    className="w-full p-2 rounded-lg border border-slate-300 dark:border-slate-600 dark:bg-slate-700 dark:text-white outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                <div className="pt-4 border-t border-slate-100 dark:border-slate-700 space-y-3">
                  <h4 className="text-sm font-semibold dark:text-slate-200">批量操作</h4>
                  {isProcessing ? (
                    <div className="space-y-2">
                      <div className="flex justify-between text-xs text-slate-600 dark:text-slate-400">
                        <span>
                          正在生成描述... ({progress.current}/{progress.total}，成功{' '}
                          {progress.succeeded}，失败 {progress.failed})
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            shouldStopRef.current = true;
                          }}
                          className="text-red-500 flex items-center gap-1 hover:underline"
                        >
                          <PauseCircle size={12} /> 停止
                        </button>
                      </div>
                      <div className="w-full h-2 bg-slate-100 dark:bg-slate-700 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-blue-500 transition-all duration-300"
                          style={{
                            width: `${progress.total ? (progress.current / progress.total) * 100 : 0}%`,
                          }}
                        />
                      </div>
                    </div>
                  ) : bulkConfirming ? (
                    <div className="p-3 rounded-lg bg-purple-50 dark:bg-purple-900/20 border border-purple-200 dark:border-purple-800 flex items-center justify-between gap-3">
                      <span className="text-xs text-purple-800 dark:text-purple-200">
                        发现 {missingLinksCount} 个缺少描述的书签，确认开始 AI 批量补全？
                      </span>
                      <div className="flex gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => setBulkConfirming(false)}
                          className="px-2.5 py-1 text-xs rounded bg-white dark:bg-slate-700 text-slate-600 dark:text-slate-200 border border-slate-200 dark:border-slate-600"
                        >
                          取消
                        </button>
                        <button
                          type="button"
                          onClick={startBulkGenerate}
                          className="px-2.5 py-1 text-xs rounded bg-purple-600 hover:bg-purple-700 text-white font-medium"
                        >
                          开始生成
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setBulkMessage('');
                        if (!localConfig.apiKey) {
                          setBulkMessage('请先填写 API Key');
                          return;
                        }
                        if (missingLinksCount === 0) {
                          setBulkMessage('所有链接都已有描述！');
                          return;
                        }
                        setBulkConfirming(true);
                      }}
                      className="flex items-center gap-2 text-sm text-purple-600 dark:text-purple-400 hover:bg-purple-50 dark:hover:bg-purple-900/20 px-3 py-2 rounded-lg transition-colors border border-purple-200 dark:border-purple-800"
                    >
                      <Sparkles size={16} /> 一键补全所有缺失的描述 ({missingLinksCount})
                    </button>
                  )}

                  {bulkMessage && (
                    <div className="text-xs text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
                      <AlertCircle size={14} className="text-blue-500" />
                      <span>{bulkMessage}</span>
                    </div>
                  )}
                </div>
              </div>
            )}

            {activeTab === 'tools' && (
              <div className="space-y-8">
                <div className="space-y-3">
                  <h4 className="font-medium text-slate-800 dark:text-slate-200 flex items-center gap-2">
                    <span className="flex items-center justify-center w-6 h-6 rounded-full bg-blue-100 text-blue-600 text-xs font-bold">
                      1
                    </span>
                    输入访问密码（仅用于生成本地插件代码）
                  </h4>
                  <div className="bg-slate-50 dark:bg-slate-800/50 p-4 rounded-xl border border-slate-200 dark:border-slate-700 space-y-3">
                    <div>
                      <label className="text-xs text-slate-500 mb-1 block">
                        API 域名 (自动获取)
                      </label>
                      <code className="block w-full p-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded text-xs text-slate-600 dark:text-slate-400 font-mono truncate">
                        {domain}
                      </code>
                    </div>
                    <div>
                      <label className="text-xs text-slate-500 mb-1 block">
                        访问密码 (PASSWORD)
                      </label>
                      <div className="flex gap-2">
                        <input
                          type={showExtPassword ? 'text' : 'password'}
                          value={extPassword}
                          onChange={(e) => setExtPassword(e.target.value)}
                          className="flex-1 p-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded text-sm outline-none font-mono dark:text-white"
                          placeholder="请输入部署时设置的 PASSWORD"
                        />
                        <button
                          type="button"
                          onClick={() => setShowExtPassword((v) => !v)}
                          className="px-3 py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-600 hover:border-blue-500 rounded text-slate-600 dark:text-slate-400 transition-colors"
                          title={showExtPassword ? '隐藏密码' : '显示密码'}
                        >
                          {showExtPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                        </button>
                      </div>
                      <p className="text-[11px] text-slate-400 mt-1">
                        为保障安全，网页端使用 HttpOnly 会话 Cookie，不再将明文密码保存在浏览器缓存中；导出扩展时在此临时填入即可。
                      </p>
                    </div>
                  </div>
                </div>

                <div className="space-y-3">
                  <h4 className="font-medium text-slate-800 dark:text-slate-200 flex items-center gap-2">
                    <span className="flex items-center justify-center w-6 h-6 rounded-full bg-blue-100 text-blue-600 text-xs font-bold">
                      2
                    </span>
                    选择浏览器类型
                  </h4>
                  <div className="grid grid-cols-2 gap-4">
                    <button
                      type="button"
                      onClick={() => setBrowserType('chrome')}
                      className={`p-4 rounded-xl border-2 transition-all flex flex-col items-center gap-2 ${
                        browserType === 'chrome'
                          ? 'border-blue-500 bg-blue-50 dark:bg-blue-900/20 text-blue-700 dark:text-blue-300'
                          : 'border-slate-200 dark:border-slate-700 hover:border-blue-300 bg-white dark:bg-slate-800'
                      }`}
                    >
                      <span className="font-semibold">Chrome / Edge</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setBrowserType('firefox')}
                      className={`p-4 rounded-xl border-2 transition-all flex flex-col items-center gap-2 ${
                        browserType === 'firefox'
                          ? 'border-blue-500 bg-blue-50 dark:bg-blue-900/20 text-blue-700 dark:text-blue-300'
                          : 'border-slate-200 dark:border-slate-700 hover:border-blue-300 bg-white dark:bg-slate-800'
                      }`}
                    >
                      <span className="font-semibold">Mozilla Firefox</span>
                    </button>
                  </div>
                </div>

                <div className="space-y-4">
                  <h4 className="font-medium text-slate-800 dark:text-slate-200 flex items-center gap-2">
                    <span className="flex items-center justify-center w-6 h-6 rounded-full bg-blue-100 text-blue-600 text-xs font-bold">
                      3
                    </span>
                    配置步骤与代码
                  </h4>

                  <div className="bg-slate-50 dark:bg-slate-800/50 p-5 rounded-xl border border-slate-200 dark:border-slate-700">
                    <div className="mb-4">
                      <button
                        type="button"
                        onClick={handleDownloadZip}
                        disabled={isZipping}
                        className="w-full flex items-center justify-center gap-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-70 disabled:cursor-not-allowed text-white font-bold py-3 px-4 rounded-xl transition-colors shadow-lg shadow-blue-500/20"
                      >
                        <Package size={20} />
                        {isZipping ? '打包中...' : '一键下载扩展包 (v7.7 Pro)'}
                      </button>
                    </div>

                    <div className="p-3 bg-green-50 dark:bg-green-900/20 text-green-800 dark:text-green-200 rounded border border-green-200 dark:border-green-900/50 text-sm space-y-2">
                      <div className="font-bold flex items-center gap-2">
                        <Zap size={16} /> 安装要点 ({browserType === 'chrome' ? 'Chrome/Edge' : 'Firefox'}):
                      </div>
                      <ul className="list-disc list-inside text-xs space-y-1">
                        <li>解压压缩包至本地目录，打开扩展管理页开启开发者模式并加载目录。</li>
                        <li>支持左键 / Ctrl+Shift+E 极速开关侧边栏，网页右键支持二级分类直接收藏。</li>
                        <li>已修复解锁目录崩溃、样式对齐与 HTML 转义安全问题。</li>
                      </ul>
                    </div>
                  </div>

                  <div className="p-4 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl flex items-center justify-between">
                    <div className="flex items-center gap-4">
                      <div className="w-12 h-12 rounded-lg bg-slate-100 dark:bg-slate-700 flex items-center justify-center overflow-hidden border border-slate-200 dark:border-slate-600">
                        {localSiteSettings.favicon ? (
                          <img
                            src={localSiteSettings.favicon}
                            alt=""
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <Globe size={24} className="text-slate-400" />
                        )}
                      </div>
                      <div>
                        <div className="font-medium text-sm dark:text-white">
                          插件图标 (icon.png)
                        </div>
                        <div className="text-xs text-slate-500">请保存此图片为 icon.png</div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={handleDownloadIcon}
                      className="flex items-center gap-2 px-3 py-2 text-sm font-medium text-blue-600 bg-blue-50 hover:bg-blue-100 dark:bg-blue-900/30 dark:hover:bg-blue-900/50 dark:text-blue-400 rounded-lg transition-colors"
                    >
                      <Download size={16} /> 下载图标
                    </button>
                  </div>

                  <div className="space-y-4">
                    <div className="flex items-center gap-2 text-sm font-medium text-slate-800 dark:text-slate-200 pt-2 border-t border-slate-100 dark:border-slate-700">
                      <Sidebar size={18} className="text-purple-500" /> 核心配置
                    </div>
                    {renderCodeBlock('manifest.json', extensionFiles.manifestJson)}
                    {renderCodeBlock('background.js', extensionFiles.backgroundJs)}

                    <div className="flex items-center gap-2 text-sm font-medium text-slate-800 dark:text-slate-200 pt-2 border-t border-slate-100 dark:border-slate-700">
                      <Keyboard size={18} className="text-green-500" /> 侧边栏导航功能 (Sidebar)
                    </div>
                    {renderCodeBlock('sidebar.html', extensionFiles.sidebarHtml)}
                    {renderCodeBlock('sidebar.js', extensionFiles.sidebarJs)}
                  </div>
                </div>
              </div>
            )}
          </div>

          <div className="p-4 border-t border-slate-200 dark:border-slate-700 flex justify-end bg-slate-50 dark:bg-slate-800/50 shrink-0">
            <button
              type="button"
              onClick={handleSave}
              disabled={isProcessing}
              className="flex items-center gap-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white px-6 py-2 rounded-lg font-medium transition-colors shadow-lg shadow-blue-500/20"
            >
              <Save size={18} /> 保存更改
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default SettingsModal;
