import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';

interface ConfirmOptions {
  title: string;
  message: string;
  action?: string;
  danger?: boolean;
}

interface FeedbackContextValue {
  toast: (message: string) => void;
  confirm: (opts: ConfirmOptions) => Promise<boolean>;
}

const FeedbackContext = createContext<FeedbackContextValue | null>(null);

export const FeedbackProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const timerRef = useRef<number | null>(null);
  const [dialog, setDialog] = useState<(ConfirmOptions & { resolve: (v: boolean) => void }) | null>(null);
  const pendingResolveRef = useRef<((v: boolean) => void) | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
      if (pendingResolveRef.current) {
        pendingResolveRef.current(false);
        pendingResolveRef.current = null;
      }
    };
  }, []);

  const closeDialog = useCallback((result: boolean) => {
    const r = pendingResolveRef.current;
    pendingResolveRef.current = null;
    setDialog(null);
    if (r) r(result);
  }, []);

  useEffect(() => {
    if (!dialog) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeDialog(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [dialog, closeDialog]);

  const toast = useCallback((message: string) => {
    setToastMsg(message);
    if (timerRef.current) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => setToastMsg(null), 3200);
  }, []);

  const confirm = useCallback((opts: ConfirmOptions) => {
    if (pendingResolveRef.current) {
      pendingResolveRef.current(false);
      pendingResolveRef.current = null;
    }
    return new Promise<boolean>((resolve) => {
      pendingResolveRef.current = resolve;
      setDialog({ ...opts, resolve });
    });
  }, []);

  const ctxValue = useMemo<FeedbackContextValue>(() => ({ toast, confirm }), [toast, confirm]);

  return (
    <FeedbackContext.Provider value={ctxValue}>
      {children}

      {/* Toast / SnackBar */}
      {toastMsg && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-20 md:bottom-6 inset-x-4 z-50 flex justify-center pointer-events-none"
        >
          <div className="pointer-events-auto max-w-md w-full sm:w-auto px-4 py-3 rounded-[10px] bg-primary-deep text-white text-sm shadow-lg text-center">
            {toastMsg}
          </div>
        </div>
      )}

      {/* Confirm Dialog */}
      {dialog && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-[2px] p-4"
          onClick={() => closeDialog(false)}
        >
          <div
            className="w-full max-w-sm rounded-2xl bg-white border border-accent-light p-5 card-shadow"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-labelledby="confirm-title"
          >
            <h3 id="confirm-title" className="text-lg font-bold text-primary-deep mb-2">
              {dialog.title}
            </h3>
            <p className="text-sm text-ink leading-relaxed mb-5">{dialog.message}</p>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => closeDialog(false)}
                className="min-h-[40px] px-4 py-2 rounded-lg text-sm font-medium text-muted hover:bg-bg-alt transition-colors cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="button"
                onClick={() => closeDialog(true)}
                className={`min-h-[40px] px-4 py-2 rounded-lg text-sm font-bold transition-colors cursor-pointer ${
                  dialog.danger
                    ? 'bg-error text-white hover:opacity-90'
                    : 'bg-primary text-white hover:bg-primary-dark'
                }`}
              >
                {dialog.action ?? 'تأكيد'}
              </button>
            </div>
          </div>
        </div>
      )}
    </FeedbackContext.Provider>
  );
};

export function useFeedback(): FeedbackContextValue {
  const ctx = useContext(FeedbackContext);
  if (!ctx) throw new Error('useFeedback must be used inside FeedbackProvider');
  return ctx;
}
