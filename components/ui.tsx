import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle, AlertTriangle, ArrowRight, CheckCircle2, Copy, Download,
  Edit2, Info, Loader2, Lock, Pin, QrCode, RefreshCw, Trash2, X,
} from 'lucide-react';

export type ToastType = 'success' | 'error' | 'info';
export interface ToastItem { id: string; message: string; type: ToastType; }

/** 统一毛玻璃弹窗容器：封装 Esc 关闭、遮罩点击、动效与头部/底部布局 */
export const Modal: React.FC<{
  isOpen: boolean;
  onClose?: () => void;
  title?: React.ReactNode;
  icon?: React.ReactNode;
  maxWidth?: string;
  zIndex?: string;
  dismissible?: boolean;
  headerExtra?: React.ReactNode;
  footer?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}> = ({
  isOpen, onClose, title, icon, maxWidth = 'max-w-lg', zIndex = 'z-50',
  dismissible = true, headerExtra, footer, className = '', children,
}) => {
  useEffect(() => {
    if (!isOpen || !dismissible || !onClose) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, dismissible, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className={`modal-overlay ${zIndex}`}
      onClick={() => dismissible && onClose?.()}
      role="dialog"
      aria-modal="true"
    >
      <div
        className={`modal-shell w-full ${maxWidth} max-h-[90vh] flex flex-col ${className}`}
        onClick={(e) => e.stopPropagation()}
      >
        {(title || headerExtra) && (
          <div className="flex items-center justify-between gap-2 px-5 py-3.5 border-b border-slate-200/70 dark:border-white/[0.08] shrink-0">
            <div className="flex items-center gap-2.5 min-w-0 flex-wrap">
              {icon}
              {title && <h3 className="text-base font-semibold text-slate-900 dark:text-white truncate">{title}</h3>}
              {headerExtra}
            </div>
            {dismissible && onClose && (
              <button type="button" onClick={onClose} className="btn-ghost p-1.5 rounded-full" aria-label="关闭">
                <X size={18} />
              </button>
            )}
          </div>
        )}
        <div className="flex-1 min-h-0 overflow-y-auto">{children}</div>
        {footer && (
          <div className="px-5 py-3.5 border-t border-slate-200/70 dark:border-white/[0.08] bg-slate-50/70 dark:bg-white/[0.02] shrink-0">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
};

const PWD_THEMES = {
  blue: {
    badge: 'bg-blue-500/10 text-blue-600 dark:text-blue-400 ring-1 ring-blue-500/20',
    btn: 'btn-primary',
  },
  amber: {
    badge: 'bg-amber-500/10 text-amber-600 dark:text-amber-400 ring-1 ring-amber-500/20',
    btn: 'btn bg-gradient-to-b from-amber-500 to-amber-600 hover:to-amber-700 text-white shadow-md shadow-amber-500/25',
  },
  red: {
    badge: 'bg-red-500/10 text-red-600 dark:text-red-400 ring-1 ring-red-500/20',
    btn: 'btn-danger',
  },
} as const;

/** 统一密码验证弹窗：覆盖全局登录、目录解锁、分类操作二次授权 */
export const PasswordModal: React.FC<{
  isOpen: boolean;
  onClose?: () => void;
  dismissible?: boolean;
  zIndex?: string;
  variant?: keyof typeof PWD_THEMES;
  title: string;
  subtitle: string;
  placeholder?: string;
  submitLabel?: string;
  onSubmit: (password: string) => Promise<{ ok: boolean; error?: string }>;
}> = ({
  isOpen, onClose, dismissible = true, zIndex = 'z-[90]', variant = 'blue',
  title, subtitle, placeholder = '请输入密码', submitLabel = '确认解锁', onSubmit,
}) => {
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isOpen) { setPassword(''); setError(''); setLoading(false); }
  }, [isOpen, title]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!password) return;
    setLoading(true);
    setError('');
    try {
      const res = await onSubmit(password);
      if (res.ok) setPassword('');
      else setError(res.error || '密码错误，请重试');
    } catch {
      setError('验证失败，请重试');
    } finally {
      setLoading(false);
    }
  };

  const theme = PWD_THEMES[variant];

  return (
    <Modal isOpen={isOpen} onClose={onClose} dismissible={dismissible} maxWidth="max-w-sm" zIndex={zIndex}>
      <div className="p-7 relative">
        {dismissible && onClose && (
          <button type="button" onClick={onClose} className="btn-ghost p-1.5 rounded-full absolute top-3.5 right-3.5" aria-label="关闭">
            <X size={18} />
          </button>
        )}
        <div className="flex flex-col items-center text-center mb-6">
          <div className={`w-14 h-14 rounded-2xl flex items-center justify-center mb-4 ${theme.badge}`}>
            <Lock size={26} />
          </div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">{title}</h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1.5 leading-relaxed">{subtitle}</p>
        </div>
        <form onSubmit={handleSubmit} className="space-y-4">
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="field-input py-3 text-center tracking-widest"
            placeholder={placeholder}
            autoFocus
            disabled={loading}
            autoComplete="current-password"
          />
          {error && <div className="text-red-500 text-xs text-center font-medium">{error}</div>}
          <button type="submit" disabled={loading || !password} className={`w-full py-2.5 ${theme.btn}`}>
            {loading ? <Loader2 size={18} className="animate-spin" /> : <>{submitLabel} <ArrowRight size={16} /></>}
          </button>
        </form>
      </div>
    </Modal>
  );
};

export const ConfirmModal: React.FC<{
  isOpen: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}> = ({ isOpen, title, message, confirmLabel = '确认', danger = false, onConfirm, onCancel }) => (
  <Modal isOpen={isOpen} onClose={onCancel} maxWidth="max-w-sm" zIndex="z-[110]">
    <div className="p-6">
      <div className="flex items-center gap-3 mb-3">
        <div className={`p-2.5 rounded-xl ${danger ? 'bg-red-500/10 text-red-500' : 'bg-blue-500/10 text-blue-500'}`}>
          <AlertTriangle size={20} />
        </div>
        <h3 className="text-base font-semibold text-slate-900 dark:text-white">{title}</h3>
      </div>
      <p className="text-sm text-slate-600 dark:text-slate-300 mb-6 leading-relaxed">{message}</p>
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onCancel} className="btn-secondary px-4 py-2">取消</button>
        <button type="button" onClick={onConfirm} className={`${danger ? 'btn-danger' : 'btn-primary'} px-4 py-2`}>{confirmLabel}</button>
      </div>
    </div>
  </Modal>
);

const TOAST_STYLES: Record<ToastType, string> = {
  success: 'bg-emerald-50/95 border-emerald-200/80 text-emerald-800 dark:bg-emerald-950/90 dark:border-emerald-800/80 dark:text-emerald-200',
  error: 'bg-rose-50/95 border-rose-200/80 text-rose-800 dark:bg-rose-950/90 dark:border-rose-800/80 dark:text-rose-200',
  info: 'bg-blue-50/95 border-blue-200/80 text-blue-800 dark:bg-blue-950/90 dark:border-blue-800/80 dark:text-blue-200',
};

export const ToastContainer: React.FC<{ toasts: ToastItem[]; onDismiss: (id: string) => void }> = ({ toasts, onDismiss }) =>
  toasts.length === 0 ? null : (
    <div className="fixed top-4 right-4 z-[120] flex flex-col gap-2 max-w-sm w-[calc(100%-2rem)] pointer-events-none" role="status" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className={`pointer-events-auto flex items-center gap-2.5 px-4 py-2.5 rounded-xl border shadow-xl backdrop-blur-xl text-sm font-medium animate-[scaleIn_160ms_ease-out] ${TOAST_STYLES[t.type]}`}>
          {t.type === 'success' ? <CheckCircle2 size={16} className="shrink-0" /> : t.type === 'error' ? <AlertCircle size={16} className="shrink-0" /> : <Info size={16} className="shrink-0" />}
          <span className="flex-1 break-words">{t.message}</span>
          <button type="button" onClick={() => onDismiss(t.id)} className="p-0.5 rounded hover:bg-black/10" aria-label="关闭提示"><X size={14} /></button>
        </div>
      ))}
    </div>
  );

export const ContextMenu: React.FC<{
  isOpen: boolean;
  position: { x: number; y: number };
  isPinned?: boolean;
  onClose: () => void;
  onCopyLink: () => void;
  onShowQRCode: () => void;
  onEditLink: () => void;
  onDeleteLink: () => void;
  onTogglePin: () => void;
}> = ({ isOpen, position, isPinned, onClose, onCopyLink, onShowQRCode, onEditLink, onDeleteLink, onTogglePin }) => {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!isOpen) return;
    const onDown = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && onClose();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;
  const items = [
    { icon: Copy, label: '复制链接', onClick: onCopyLink },
    { icon: QrCode, label: '显示二维码', onClick: onShowQRCode },
    { icon: Edit2, label: '编辑链接', onClick: onEditLink },
    { icon: Pin, label: isPinned ? '取消置顶' : '置顶链接', onClick: onTogglePin },
    { icon: Trash2, label: '删除链接', onClick: onDeleteLink, danger: true },
  ];

  return (
    <div
      ref={ref}
      role="menu"
      className="fixed z-50 glass-popover rounded-xl p-1.5 min-w-[164px] animate-[scaleIn_120ms_ease-out]"
      style={{ left: Math.max(8, Math.min(position.x, window.innerWidth - 184)), top: Math.max(8, Math.min(position.y, window.innerHeight - 230)) }}
    >
      {items.map((it) => (
        <button
          key={it.label}
          type="button"
          role="menuitem"
          onClick={(e) => { e.preventDefault(); e.stopPropagation(); it.onClick(); onClose(); }}
          className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm transition-colors ${
            it.danger
              ? 'text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40'
              : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100/90 dark:hover:bg-white/[0.08]'
          }`}
        >
          <it.icon size={15} />
          <span>{it.label}</span>
        </button>
      ))}
    </div>
  );
};

export const QRCodeModal: React.FC<{ isOpen: boolean; onClose: () => void; url: string; title: string }> = ({
  isOpen, onClose, url, title,
}) => {
  const [dataUrl, setDataUrl] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isOpen || !url) return;
    let dead = false;
    setLoading(true); setError(''); setDataUrl('');
    import('qrcode')
      .then((QR) => QR.toDataURL(url, { width: 240, margin: 2, errorCorrectionLevel: 'M' }))
      .then((res) => !dead && setDataUrl(res))
      .catch(() => !dead && setError('二维码生成失败'))
      .finally(() => !dead && setLoading(false));
    return () => { dead = true; };
  }, [isOpen, url]);

  const download = () => {
    if (!dataUrl) return;
    const a = Object.assign(document.createElement('a'), {
      href: dataUrl,
      download: `${title.replace(/[^a-zA-Z0-9\u4e00-\u9fa5_-]/g, '_') || 'cloudnav'}_qrcode.png`,
    });
    document.body.appendChild(a); a.click(); a.remove();
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="二维码" icon={<QrCode size={18} className="text-blue-500" />} maxWidth="max-w-sm">
      <div className="p-6 text-center space-y-4">
        <div>
          <h4 className="font-semibold text-slate-900 dark:text-white truncate" title={title}>{title}</h4>
          <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5" title={url}>{url}</p>
        </div>
        <div className="w-48 h-48 mx-auto rounded-2xl p-2 bg-white dark:bg-slate-800 border border-slate-200/80 dark:border-white/10 shadow-inner flex items-center justify-center">
          {loading ? <Loader2 size={26} className="animate-spin text-blue-500" />
            : error ? <span className="text-xs text-red-500">{error}</span>
            : dataUrl ? <img src={dataUrl} alt={`${title}的二维码`} className="w-full h-full object-contain rounded-lg" /> : null}
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={download} disabled={!dataUrl} className="btn-primary flex-1 py-2">
            <Download size={15} /> 下载二维码
          </button>
          <button type="button" onClick={onClose} className="btn-secondary flex-1 py-2">关闭</button>
        </div>
      </div>
    </Modal>
  );
};

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, { error: string | null }> {
  state = { error: null as string | null };
  static getDerivedStateFromError(e: Error) { return { error: e?.message || '页面渲染发生未知错误' }; }
  componentDidCatch(e: Error, info: React.ErrorInfo) { console.error('ErrorBoundary:', e, info); }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="min-h-screen app-canvas flex items-center justify-center p-6">
        <div className="modal-shell max-w-md w-full p-7 text-center space-y-4">
          <div className="w-12 h-12 mx-auto rounded-2xl bg-red-500/10 text-red-500 flex items-center justify-center">
            <AlertTriangle size={24} />
          </div>
          <h1 className="text-lg font-bold text-slate-900 dark:text-white">页面发生异常</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 break-words">{this.state.error}</p>
          <button type="button" onClick={() => window.location.reload()} className="btn-primary px-4 py-2">
            <RefreshCw size={15} /> 刷新恢复
          </button>
        </div>
      </div>
    );
  }
}
