import React, { useEffect, useState } from 'react';
import { CloudOff, Inbox, RefreshCw, ArrowRight, WifiOff } from 'lucide-react';
import { subscribeServerSlow } from '../core/api';
import { CacheStatus, formatCacheAgeAr, subscribeCacheStatus } from '../core/cache';
import { SyncStatus, subscribeSyncStatus } from '../core/sync';

export const SlowServerBanner: React.FC<{ className?: string }> = ({ className = 'mb-3' }) => {
  const [slow, setSlow] = useState(false);
  useEffect(() => subscribeServerSlow(setSlow), []);
  if (!slow) return null;
  return (
    <div className={`w-full ${className} px-3 py-2.5 rounded-[10px] bg-warning-bg border border-warning flex items-center gap-2.5`}>
      <div className="w-4 h-4 rounded-full border-2 border-warning border-t-transparent animate-spin shrink-0" />
      <span className="text-[12.5px] text-ink">الخادم يستيقظ من السكون… قد يستغرق الأمر نحو دقيقة.</span>
    </div>
  );
};

export const OfflineCacheBanner: React.FC<{ onRetry?: () => void }> = ({ onRetry }) => {
  const [cacheStatus, setCacheStatus] = useState<CacheStatus>({
    active: false,
    refreshing: false,
    offline: false,
    lastUpdatedAt: null,
  });
  const [syncStatus, setSyncStatus] = useState<SyncStatus>({
    syncing: false,
    lastSyncAt: null,
    lastError: null,
    offline: false,
  });
  const [, setTick] = useState(0);

  useEffect(() => subscribeCacheStatus(setCacheStatus), []);
  useEffect(() => subscribeSyncStatus(setSyncStatus), []);

  const lastTs = syncStatus.lastSyncAt ?? cacheStatus.lastUpdatedAt;
  const visible = cacheStatus.active || syncStatus.offline || syncStatus.syncing;

  useEffect(() => {
    if (!visible || lastTs === null) return;
    const id = window.setInterval(() => setTick((n) => n + 1), 60_000);
    return () => window.clearInterval(id);
  }, [visible, lastTs]);

  if (!visible) return null;

  const isBusy = syncStatus.syncing || cacheStatus.refreshing;
  const isOffline = syncStatus.offline || cacheStatus.offline;
  const age = lastTs !== null ? formatCacheAgeAr(lastTs) : '';

  return (
    <div className="w-full px-3 py-2 rounded-[10px] bg-bg-alt border border-accent-light flex items-center gap-2.5">
      {isBusy ? (
        <div className="w-3.5 h-3.5 rounded-full border-2 border-primary border-t-transparent animate-spin shrink-0" />
      ) : (
        <WifiOff className="w-4 h-4 text-primary-dark shrink-0" />
      )}
      <span className="text-[12.5px] text-ink flex-1 min-w-0 leading-snug">
        {isBusy
          ? `جارٍ مزامنة البيانات محلياً${age ? ` · آخر مزامنة ${age}` : ''}…`
          : isOffline
            ? `وضع بدون اتصال — تعمل البيانات المحفوظة${age ? ` · آخر مزامنة ${age}` : ''}`
            : `تُعرض بيانات محفوظة${age ? ` · آخر مزامنة ${age}` : ''}`}
      </span>
      {!isBusy && onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="text-[12px] font-bold text-primary-dark hover:text-primary-deep px-2 py-1 rounded-lg hover:bg-white/70 transition-colors cursor-pointer shrink-0 inline-flex items-center gap-1"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>مزامنة</span>
        </button>
      )}
    </div>
  );
};

export const Spinner: React.FC<{ className?: string }> = ({ className = 'w-7 h-7' }) => (
  <div className={`${className} rounded-full border-[2.5px] border-accent-light border-t-primary animate-spin`} />
);

export const LoadingView: React.FC = () => (
  <div className="flex items-center justify-center py-16">
    <Spinner />
  </div>
);

export const ErrorRetry: React.FC<{ message: string; onRetry: () => void }> = ({ message, onRetry }) => (
  <div className="flex flex-col items-center justify-center text-center py-12 px-6">
    <CloudOff className="w-10 h-10 text-muted mb-2.5" />
    <p className="text-sm text-ink mb-4 max-w-sm leading-relaxed">{message}</p>
    <button
      type="button"
      onClick={onRetry}
      className="min-h-[42px] inline-flex items-center gap-2 px-5 py-2 rounded-xl border border-primary text-primary-dark text-sm font-medium hover:bg-bg-alt transition-colors cursor-pointer"
    >
      <RefreshCw className="w-4 h-4" />
      <span>إعادة المحاولة</span>
    </button>
  </div>
);

export const EmptyState: React.FC<{ message: string; icon?: React.ReactNode }> = ({ message, icon }) => (
  <div className="flex flex-col items-center justify-center text-center py-12 px-6">
    <div className="text-accent-light mb-2.5">{icon ?? <Inbox className="w-11 h-11" />}</div>
    <p className="text-sm text-muted">{message}</p>
  </div>
);

export const SectionTitle: React.FC<{ text: string; trailing?: React.ReactNode }> = ({ text, trailing }) => (
  <div className="flex items-center justify-between gap-3 pt-5 pb-2 px-1">
    <h2 className="text-[15px] font-bold text-primary-deep">{text}</h2>
    {trailing && <div className="shrink-0">{trailing}</div>}
  </div>
);

export const AppCard: React.FC<{
  children: React.ReactNode;
  className?: string;
  style?: React.CSSProperties;
  onClick?: () => void;
}> = ({ children, className = '', style, onClick }) => {
  const base = `rounded-[14px] border border-accent-light bg-white p-3.5 card-shadow ${
    onClick ? 'cursor-pointer hover:border-primary/60 active:scale-[0.995] transition-all text-right w-full' : ''
  } ${className}`;
  if (onClick) {
    return (
      <div role="button" tabIndex={0} onClick={onClick} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onClick(); } }} className={base} style={style}>
        {children}
      </div>
    );
  }
  return (
    <div className={base} style={style}>
      {children}
    </div>
  );
};

export const CountChip: React.FC<{ label: string; value: number; color: string; bg: string }> = ({
  label,
  value,
  color,
  bg,
}) => (
  <span
    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold tabular-nums whitespace-nowrap shrink-0"
    style={{ color, backgroundColor: bg }}
  >
    <span>{label}</span>
    <span>{value}</span>
  </span>
);

export const PageHeader: React.FC<{
  title: string;
  subtitle?: string;
  onBack?: () => void;
  actions?: React.ReactNode;
}> = ({ title, subtitle, onBack, actions }) => (
  <div className="sticky top-0 z-20 bg-bg/95 backdrop-blur-sm border-b border-accent-light/70 px-3 sm:px-5 min-h-[56px] py-2 flex items-center gap-2">
    {onBack && (
      <button
        type="button"
        onClick={onBack}
        aria-label="رجوع"
        className="w-10 h-10 rounded-xl flex items-center justify-center text-primary-deep hover:bg-bg-alt transition-colors cursor-pointer shrink-0"
      >
        <ArrowRight className="w-5 h-5" />
      </button>
    )}
    <div className="min-w-0 flex-1">
      <h1 className="text-[17px] font-bold text-primary-deep truncate">{title}</h1>
      {subtitle && <p className="text-xs text-muted truncate">{subtitle}</p>}
    </div>
    {actions && <div className="flex items-center gap-1 shrink-0">{actions}</div>}
  </div>
);

export const Modal: React.FC<{
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  footer?: React.ReactNode;
  wide?: boolean;
}> = ({ title, onClose, children, footer, wide = false }) => {
  const titleId = React.useId();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-[2px] p-4"
      onClick={onClose}
    >
      <div
        className={`w-full ${wide ? 'max-w-lg' : 'max-w-md'} max-h-[90vh] flex flex-col rounded-2xl bg-white border border-accent-light card-shadow overflow-hidden`}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <div className="px-5 py-3.5 border-b border-accent-light flex items-center justify-between gap-2 shrink-0">
          <h3 id={titleId} className="text-[17px] font-bold text-primary-deep truncate">
            {title}
          </h3>
        </div>
        <div className="px-5 py-4 overflow-y-auto flex-1">{children}</div>
        {footer && (
          <div className="px-4 sm:px-5 py-3 border-t border-accent-light/70 bg-bg/50 flex flex-wrap items-center justify-end gap-2 shrink-0">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
};

export const inputClass =
  'w-full rounded-xl border border-accent-light bg-white px-3.5 py-2.5 text-sm text-ink placeholder:text-muted/80 focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/15 transition-colors';

export const primaryBtnClass =
  'min-h-[48px] w-full rounded-xl bg-primary hover:bg-primary-dark text-white text-[15px] font-bold px-5 py-2.5 inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer';

export const secondaryBtnClass =
  'min-h-[40px] rounded-xl border border-accent-light bg-white hover:bg-bg-alt text-primary-deep text-sm font-medium px-4 py-2 inline-flex items-center justify-center gap-2 transition-colors cursor-pointer';
