import { useEffect, useRef, useState } from 'react';
import { Bell, MessageSquareText, X } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import api from '../../services/api';
import useNotificationSound from '../../hooks/useNotificationSound';

const notificationIsRead = (notification) => notification.is_read === true || notification.is_read === 1;

const badge = (count) => count > 0 ? (
  <span className="absolute -top-1 -right-1.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-black leading-none text-white shadow-md shadow-rose-500/40 animate-pulse">
    {count > 99 ? '99+' : count}
  </span>
) : null;

export default function SeekerAlertsMenu({ compact = false }) {
  const navigate = useNavigate();
  const knownIdsRef = useRef(null);
  const previousUnreadCountsRef = useRef({ notifications: null, messages: null });
  const playNotificationSound = useNotificationSound();
  const [unreadCount, setUnreadCount] = useState(0);
  const [unreadMessageCount, setUnreadMessageCount] = useState(0);
  const [toast, setToast] = useState(null);
  const buttonSize = compact ? 'h-8 w-8 sm:h-9 sm:w-9' : 'h-10 w-10';

  useEffect(() => {
    let mounted = true;
    const loadAlerts = async () => {
      try {
        const [notificationResponse, messageResponse] = await Promise.all([
          api.get('/seeker/notifications'),
          api.get('/seeker/messages/unread-count'),
        ]);
        if (!mounted) return;

        const nextNotifications = notificationResponse.data?.notifications || [];
        const previousIds = knownIdsRef.current;
        const newUnread = previousIds
          ? nextNotifications.find((item) => !previousIds.has(String(item.id)) && !notificationIsRead(item))
          : null;
        const nextNotificationCount = Number(notificationResponse.data?.unreadCount ?? nextNotifications.filter((item) => !notificationIsRead(item)).length);
        const nextMessageCount = Number(messageResponse.data?.unreadCount || 0);
        const previousCounts = previousUnreadCountsRef.current;
        if (
          (previousCounts.notifications !== null && nextNotificationCount > previousCounts.notifications)
          || (previousCounts.messages !== null && nextMessageCount > previousCounts.messages)
        ) {
          playNotificationSound();
        }
        previousUnreadCountsRef.current = {
          notifications: nextNotificationCount,
          messages: nextMessageCount,
        };
        knownIdsRef.current = new Set(nextNotifications.map((item) => String(item.id)));
        setUnreadCount(nextNotificationCount);
        setUnreadMessageCount(nextMessageCount);
        if (newUnread) setToast(newUnread);
      } catch (error) {
        console.error('Unable to refresh unread alerts:', error);
      }
    };

    loadAlerts();
    const intervalId = window.setInterval(loadAlerts, 15000);
    window.addEventListener('seeker-notifications:updated', loadAlerts);
    window.addEventListener('seeker-messages:updated', loadAlerts);
    return () => {
      mounted = false;
      window.clearInterval(intervalId);
      window.removeEventListener('seeker-notifications:updated', loadAlerts);
      window.removeEventListener('seeker-messages:updated', loadAlerts);
    };
  }, [playNotificationSound]);

  useEffect(() => {
    if (!toast) return undefined;
    const timeoutId = window.setTimeout(() => setToast(null), 10000);
    return () => window.clearTimeout(timeoutId);
  }, [toast]);

  const openNotification = async (notification) => {
    if (!notificationIsRead(notification)) setUnreadCount((current) => Math.max(0, current - 1));
    try {
      await api.patch(`/seeker/notifications/${notification.id}/read`);
    } catch (error) {
      console.error('Unable to mark notification as read:', error);
    } finally {
      window.dispatchEvent(new Event('seeker-notifications:updated'));
    }

    const jobId = notification.related_job_id || notification.reference_id;
    const actionUrl = String(notification.action_url || '');
    const destination = actionUrl.startsWith('/jobs/') ? actionUrl : jobId ? `/jobs/${jobId}` : '/notifications';
    navigate(destination);
  };

  return (
    <div className="relative flex items-center gap-1">
      <button
        type="button"
        onClick={() => navigate('/chat')}
        aria-label={`Messages${unreadMessageCount ? `, ${unreadMessageCount} unread` : ''}`}
        title="Messages"
        className={`relative flex ${buttonSize} items-center justify-center rounded-lg text-slate-600 transition hover:bg-slate-100 hover:text-blue-700`}
      >
        <MessageSquareText className="h-5 w-5" />
        {badge(unreadMessageCount)}
      </button>
      <button
        type="button"
        onClick={() => navigate('/notifications')}
        aria-label={`Notifications${unreadCount ? `, ${unreadCount} unread` : ''}`}
        title="Notifications"
        className={`relative flex ${buttonSize} items-center justify-center rounded-lg text-slate-600 transition hover:bg-slate-100 hover:text-blue-700`}
      >
        <Bell className="h-5 w-5" />
        {badge(unreadCount)}
      </button>

      {toast && (
        <div role="status" className="fixed right-4 top-24 z-[100] flex w-[min(24rem,calc(100vw-2rem))] items-start gap-3 rounded-xl border border-blue-200 bg-white p-4 text-left shadow-xl">
          <Bell className="mt-0.5 h-4 w-4 shrink-0 text-blue-600" />
          <button type="button" onClick={() => openNotification(toast)} className="min-w-0 flex-1 text-left">
            <span className="block text-sm font-bold text-slate-900">{toast.title}</span>
            <span className="mt-1 block text-xs leading-5 text-slate-600">{toast.message}</span>
          </button>
          <button type="button" onClick={() => setToast(null)} aria-label="Dismiss notification" className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"><X className="h-4 w-4" /></button>
        </div>
      )}
    </div>
  );
}
