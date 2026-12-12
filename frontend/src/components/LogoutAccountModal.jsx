import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { getUserInitials } from '../utils/authSession';

const getDisplayName = (user) => user?.full_name || user?.fullName || user?.name || user?.email?.split('@')[0] || 'Your account';

export default function LogoutAccountModal({ user, onLogout, onClose }) {
  const displayName = getDisplayName(user);
  const email = user?.email || 'Signed-in account';
  const avatarUrl = user?.avatarUrl || user?.avatar_url;
  const initials = getUserInitials(displayName);
  const [avatarFailed, setAvatarFailed] = useState(false);

  useEffect(() => {
    const closeOnEscape = (event) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', closeOnEscape);
    return () => document.removeEventListener('keydown', closeOnEscape);
  }, [onClose]);

  return createPortal(
      <div
        className="fixed inset-0 z-[70] flex items-center justify-center overflow-y-auto bg-slate-950/45 p-3 backdrop-blur-[2px] sm:p-4"
        role="presentation"
        onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}
      >
        <div className="relative max-h-[calc(100vh-1.5rem)] w-full max-w-sm overflow-y-auto rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl sm:max-h-[calc(100vh-2rem)] sm:p-6" role="dialog" aria-modal="true" aria-labelledby="logout-confirm-title">
          <button type="button" aria-label="Close" onClick={onClose} className="absolute right-3 top-3 rounded-full p-2 text-slate-500 transition hover:bg-slate-100">
            <X className="h-5 w-5" />
          </button>
          <div className="text-center">
            <h2 id="logout-confirm-title" className="pr-6 text-left text-lg font-bold text-slate-950 sm:text-xl">Are you sure you want to log out?</h2>
            <div className="mt-5 flex w-full items-center gap-3 rounded-xl border border-slate-200 px-3 py-2.5 text-left">
              {avatarUrl && !avatarFailed
                ? <img src={avatarUrl} alt="" onError={() => setAvatarFailed(true)} className="h-9 w-9 shrink-0 rounded-full object-cover" />
                : <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--brand-primary)] text-xs font-bold text-white">{initials}</span>}
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold text-slate-950">{displayName}</span>
                <span className="block truncate text-xs text-slate-500">{email}</span>
              </span>
            </div>
            <div className="mt-5 space-y-2">
              <button type="button" onClick={onLogout} className="flex min-h-10 w-full items-center justify-center rounded-xl bg-[var(--brand-deep)] px-4 py-2 text-sm font-bold text-white transition hover:bg-[var(--brand-primary)]">Log out</button>
              <button type="button" onClick={onClose} className="flex min-h-10 w-full items-center justify-center rounded-xl border border-slate-300 px-4 py-2 text-sm font-bold text-[var(--brand-deep)] transition hover:border-[var(--brand-primary)] hover:bg-[var(--brand-soft)]">Cancel</button>
            </div>
          </div>
        </div>
      </div>,
    document.body,
  );
}
