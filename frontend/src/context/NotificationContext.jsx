import { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';
import { NotificationContext } from './notificationContext.js';

const NOTIFICATION_DURATION_MS = 10000;

export function NotificationProvider({ children }) {
  const [notification, setNotification] = useState(null);

  const showSuccess = useCallback((message) => setNotification({ type: 'success', message }), []);
  const showError = useCallback((message) => setNotification({ type: 'error', message }), []);
  const showInfo = useCallback((message) => setNotification({ type: 'info', message }), []);
  const dismiss = useCallback(() => setNotification(null), []);

  useEffect(() => {
    if (!notification) return undefined;
    const timeout = window.setTimeout(dismiss, NOTIFICATION_DURATION_MS);
    return () => window.clearTimeout(timeout);
  }, [dismiss, notification]);

  const notificationContextValue = useMemo(
    () => ({ showSuccess, showError, showInfo, dismiss }),
    [dismiss, showError, showInfo, showSuccess],
  );

  const toastType = notification?.type || 'error';
  const toastStyle = toastType === 'success'
    ? 'border-emerald-500 bg-emerald-600'
    : toastType === 'info'
      ? 'border-sky-500 bg-sky-600'
      : 'border-red-500 bg-red-600';

  return (
    <NotificationContext.Provider value={notificationContextValue}>
      {children}
      {notification && (
        <div
          role="status"
          aria-live="polite"
          className={`redirect-toast-enter fixed top-6 right-6 z-[9999] min-w-[320px] max-w-md overflow-hidden rounded-2xl border text-white shadow-2xl transition-all duration-300 ${toastStyle}`}
        >
          <div className="flex items-center gap-3 px-5 py-4">
            <span className="text-xl">{toastType === 'success' ? <CheckCircle2 className="h-5 w-5" /> : toastType === 'info' ? <Info className="h-5 w-5" /> : <AlertCircle className="h-5 w-5" />}</span>
            <p className="flex-1 text-sm font-semibold leading-snug">{notification.message}</p>
            <button type="button" onClick={dismiss} className="ml-2 text-white/80 hover:text-white" aria-label="Close notification">
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="h-1.5 w-full bg-white/20">
            <div
              className="h-full bg-white"
              style={{ animation: `toastCountdown ${NOTIFICATION_DURATION_MS}ms linear forwards`, transformOrigin: 'left center' }}
            />
          </div>
        </div>
      )}
    </NotificationContext.Provider>
  );
}
