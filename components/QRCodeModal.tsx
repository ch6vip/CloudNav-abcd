import React, { useEffect, useState } from 'react';
import { X, Download, Loader2 } from 'lucide-react';

interface QRCodeModalProps {
  isOpen: boolean;
  onClose: () => void;
  url: string;
  title: string;
}

const QRCodeModal: React.FC<QRCodeModalProps> = ({ isOpen, onClose, url, title }) => {
  const [dataUrl, setDataUrl] = useState<string>('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isOpen || !url) return;
    let cancelled = false;
    setIsLoading(true);
    setError('');
    setDataUrl('');

    // 使用本地 qrcode 库离线生成二维码，不向任何第三方服务泄露私有网址
    import('qrcode')
      .then((QRCode) =>
        QRCode.toDataURL(url, {
          width: 240,
          margin: 2,
          errorCorrectionLevel: 'M',
        })
      )
      .then((generated) => {
        if (!cancelled) setDataUrl(generated);
      })
      .catch(() => {
        if (!cancelled) setError('二维码生成失败');
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, url]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const downloadQRCode = () => {
    if (!dataUrl) return;
    const link = document.createElement('a');
    link.href = dataUrl;
    const safeName = title.replace(/[^a-zA-Z0-9\u4e00-\u9fa5_-]/g, '_') || 'cloudnav';
    link.download = `${safeName}_qrcode.png`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
    >
      <div
        className="bg-white dark:bg-slate-800 rounded-xl shadow-xl max-w-sm w-full p-6 relative border border-slate-200 dark:border-slate-700"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          className="absolute top-4 right-4 p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 transition-colors"
          aria-label="关闭"
        >
          <X size={20} />
        </button>

        <h3 className="text-lg font-semibold text-slate-900 dark:text-slate-100 mb-4 text-center">
          二维码
        </h3>

        <div className="text-center mb-4">
          <h4 className="font-medium text-slate-800 dark:text-slate-200 truncate" title={title}>
            {title}
          </h4>
          <p className="text-sm text-slate-600 dark:text-slate-400 truncate" title={url}>
            {url}
          </p>
        </div>

        <div className="flex justify-center mb-4">
          <div className="w-48 h-48 border-4 border-white dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-900 flex items-center justify-center overflow-hidden">
            {isLoading ? (
              <Loader2 className="animate-spin text-blue-500" size={28} />
            ) : error ? (
              <span className="text-xs text-red-500 px-2 text-center">{error}</span>
            ) : dataUrl ? (
              <img src={dataUrl} alt={`${title}的二维码`} className="w-full h-full object-contain" />
            ) : null}
          </div>
        </div>

        <div className="flex gap-2">
          <button
            type="button"
            onClick={downloadQRCode}
            disabled={!dataUrl}
            className="flex-1 flex items-center justify-center gap-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white px-4 py-2 rounded-lg transition-colors"
          >
            <Download size={16} />
            下载二维码
          </button>
          <button
            type="button"
            onClick={onClose}
            className="flex-1 bg-slate-200 dark:bg-slate-700 hover:bg-slate-300 dark:hover:bg-slate-600 text-slate-800 dark:text-slate-200 px-4 py-2 rounded-lg transition-colors"
          >
            关闭
          </button>
        </div>
      </div>
    </div>
  );
};

export default QRCodeModal;
