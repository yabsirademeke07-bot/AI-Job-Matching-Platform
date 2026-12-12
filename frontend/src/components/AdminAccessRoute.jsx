import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { resolveUserRole } from '../utils/authSession';

export default function AdminAccessRoute({ children }) {
  const { user, isAuthenticated, loading, authError, refreshUser } = useAuth();
  const location = useLocation();
  const isAdmin = ['admin', 'super_admin'].includes(resolveUserRole(user));
  if (loading) {
    return <div className="flex min-h-[50vh] items-center justify-center text-sm font-medium text-slate-600">Checking your account…</div>;
  }
  if (authError) {
    return (
      <div className="flex min-h-[50vh] flex-col items-center justify-center gap-3 px-5 text-center">
        <p className="text-sm font-semibold text-slate-700">We couldn’t verify your account status.</p>
        <button type="button" onClick={() => refreshUser().catch(() => {})} className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700">Try again</button>
      </div>
    );
  }
  if (!isAuthenticated) return <Navigate to="/login" state={{ from: location }} replace />;
  if (!isAdmin) return <Navigate to="/" replace />;
  return children;
}
