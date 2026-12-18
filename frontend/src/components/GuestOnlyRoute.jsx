import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { getUserDestination } from '../utils/authSession';

export default function GuestOnlyRoute({ children }) {
  const location = useLocation();
  const { user, token, loading, authError } = useAuth();

  if (location.state?.allowLogin || !token) return children;
  if (loading) {
    return <div className="flex min-h-[50vh] items-center justify-center text-sm font-medium text-slate-600">Checking your account…</div>;
  }
  if (authError) {
    return <p className="px-5 py-10 text-center text-sm text-rose-700">We couldn’t verify your current session. Please try again.</p>;
  }
  if (!user?.onboardingState) {
    return <div className="flex min-h-[50vh] items-center justify-center text-sm font-medium text-slate-600">Checking your account…</div>;
  }

  return <Navigate to={getUserDestination(user)} replace />;
}
