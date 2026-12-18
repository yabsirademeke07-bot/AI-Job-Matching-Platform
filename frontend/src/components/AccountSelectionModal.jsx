import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeft, Plus, X } from 'lucide-react';
import GoogleAuthButton from './GoogleAuthButton';
import { getUserInitials, removeStoredAccount } from '../utils/authSession';

const getDisplayName = (user) => user?.full_name || user?.fullName || user?.name || user?.email?.split('@')[0] || 'Your account';
const getAuthProvider = (account) => String(account?.authProvider || account?.auth_provider || '').trim().toLowerCase();

function AccountAvatar({ account, name }) {
  const src = account.avatar || account.avatarUrl || account.avatar_url;
  const [failedSrc, setFailedSrc] = useState('');

  return src && failedSrc !== src
    ? <img src={src} alt="" onError={() => setFailedSrc(src)} className="h-9 w-9 shrink-0 rounded-full object-cover" />
    : <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--brand-primary)] text-xs font-bold text-white">{getUserInitials(name)}</span>;
}

export default function AccountSelectionModal({ accounts, onGoogleSelect, onPasswordSignIn, onAnotherAccount, onCreateAccount, onClose }) {
  const [visibleAccounts, setVisibleAccounts] = useState(accounts);
  const [selectedAccount, setSelectedAccount] = useState(null);
  const [password, setPassword] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const closeOnEscape = (event) => event.key === 'Escape' && onClose();
    document.addEventListener('keydown', closeOnEscape);
    return () => document.removeEventListener('keydown', closeOnEscape);
  }, [onClose]);

  const selectAccount = (account) => {
    const provider = getAuthProvider(account);
    if (provider === 'google' || (!provider && account.google_id)) {
      onGoogleSelect(account);
      return;
    }

    setSelectedAccount(account);
    setPassword('');
    setError('');
  };

  const handleSignIn = async (event) => {
    event.preventDefault();
    if (!selectedAccount || isLoading) return;

    setIsLoading(true);
    setError('');
    try {
      await onPasswordSignIn(selectedAccount, password);
    } catch (signInError) {
      setError(signInError.message || 'Unable to sign in. Please try again.');
    } finally {
      setIsLoading(false);
    }
  };

  const removeAccount = (event, email) => {
    event.stopPropagation();
    removeStoredAccount(email);
    setVisibleAccounts((current) => current.filter((account) => account.email !== email));
  };

  return createPortal(
    <div className="fixed inset-0 z-[70] flex items-center justify-center overflow-y-auto bg-slate-950/45 p-3 backdrop-blur-[2px] sm:p-4" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <div className="relative max-h-[calc(100vh-1.5rem)] w-full max-w-sm overflow-y-auto rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl sm:max-h-[calc(100vh-2rem)] sm:p-6" role="dialog" aria-modal="true" aria-labelledby="account-selection-title">
        <button type="button" aria-label="Close" onClick={onClose} className="absolute right-3 top-3 rounded-full p-2 text-slate-500 hover:bg-slate-100"><X className="h-5 w-5" /></button>
        <div>
          <h2 id="account-selection-title" className="pr-8 text-xl font-bold text-slate-950">
            {selectedAccount ? 'Sign in to your account' : 'Welcome back'}
          </h2>
          <p className="mt-1 text-xs text-slate-500 sm:text-sm">
            {selectedAccount ? 'Enter your password to continue.' : 'Choose an account to continue.'}
          </p>

          {selectedAccount ? (
            <form onSubmit={handleSignIn} className="mt-5 space-y-4">
              <div className="flex min-w-0 items-center gap-3 rounded-xl border border-slate-200 px-3 py-2.5">
                <AccountAvatar account={selectedAccount} name={getDisplayName(selectedAccount)} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold text-slate-950">{getDisplayName(selectedAccount)}</span>
                  <span className="block truncate text-xs text-slate-500">{selectedAccount.email}</span>
                </span>
              </div>
              <label className="block text-xs font-semibold text-slate-700">
                Password
                <input
                  type="password"
                  autoComplete="current-password"
                  autoFocus
                  required
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  className="mt-1.5 min-h-10 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                  placeholder="Enter your password"
                />
              </label>
              {error && <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">{error}</p>}
              <button type="submit" disabled={isLoading} className="flex min-h-10 w-full items-center justify-center gap-2 rounded-xl bg-[var(--brand-deep)] px-4 py-2 text-sm font-bold text-white transition hover:bg-[var(--brand-primary)] disabled:cursor-wait disabled:opacity-60">
                {isLoading ? 'Signing in…' : 'Sign In'}
              </button>
              <button type="button" disabled={isLoading} onClick={() => { setSelectedAccount(null); setError(''); }} className="flex min-h-9 w-full items-center justify-center gap-1 rounded-xl px-3 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-100 disabled:opacity-60">
                <ArrowLeft className="h-4 w-4" /> Back to accounts
              </button>
              {(selectedAccount.google_id || getAuthProvider(selectedAccount) === 'google') && (
                <GoogleAuthButton loginHint={selectedAccount.email} label="Continue with Google" className="min-h-10 h-10 rounded-xl text-sm" />
              )}
            </form>
          ) : (
            <>
              <div className="mt-5 max-h-[230px] space-y-2 overflow-y-auto pr-1">
                {visibleAccounts.length ? visibleAccounts.map((account) => {
                  const name = getDisplayName(account);
                  return (
                    <div
                      key={account.email}
                      role="button"
                      tabIndex={0}
                      onClick={() => selectAccount(account)}
                      onKeyDown={(event) => {
                        if (event.target !== event.currentTarget) return;
                        if (event.key === 'Enter' || event.key === ' ') {
                          event.preventDefault();
                          selectAccount(account);
                        }
                      }}
                      className="flex w-full cursor-pointer items-center gap-3 rounded-xl border border-slate-200 px-3 py-2 text-left transition hover:border-blue-300 hover:bg-[var(--brand-soft)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                    >
                      <AccountAvatar account={account} name={name} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold text-slate-950">{name}</span>
                        <span className="block truncate text-xs text-slate-500">{account.email}</span>
                      </span>
                      <button type="button" aria-label={`Remove ${account.email}`} onClick={(event) => removeAccount(event, account.email)} className="shrink-0 rounded-full p-1.5 text-slate-500 hover:bg-slate-200 hover:text-slate-800">
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                  );
                }) : <p className="rounded-xl bg-slate-50 px-3 py-4 text-center text-xs text-slate-500">No saved accounts. Log in or create an account to continue.</p>}
              </div>
              <div className="my-4 flex items-center gap-3 text-xs font-bold text-slate-400"><span className="h-px flex-1 bg-slate-200" />OR<span className="h-px flex-1 bg-slate-200" /></div>
              <div className="space-y-2">
                <button type="button" onClick={onAnotherAccount} className="min-h-10 w-full rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-800 hover:bg-[var(--brand-soft)]">Log in to another account</button>
                <button type="button" onClick={onCreateAccount} className="flex min-h-10 w-full items-center justify-center gap-2 rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-800 hover:bg-[var(--brand-soft)]"><Plus className="h-4 w-4" />Create account</button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
