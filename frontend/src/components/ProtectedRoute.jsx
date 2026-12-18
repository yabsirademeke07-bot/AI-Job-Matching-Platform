import { useEffect, useRef, useState } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { normalizeRole, resolveUserRole } from '../utils/authSession';

const isDashboardPath = (pathname) => [
  '/dashboard',
  '/seeker-dashboard',
  '/seekerDashboard',
  '/seeker/dashboard',
  '/employer-dashboard',
  '/employer/dashboard',
  '/employer/dashboard/overview',
].includes(pathname);

const employerOnboardingPaths = [
  '/employer-info',
  '/employee-info',
  '/employee-profile-completion',
  '/employer/onboarding',
  '/onboarding/employer',
];

const CheckingAccount = () => (
  <div className="flex min-h-[50vh] items-center justify-center text-sm font-medium text-slate-600">
    Checking your account…
  </div>
);

const ProtectedRoute = ({
  children,
  allowedRoles = [],
  fallbackPath = '/login',
  unauthorizedPath = '/',
  allowUnassigned = false,
}) => {
  const location = useLocation();
  const { token, user, isAuthenticated, loading, authError, refreshUser } = useAuth();
  const [validatedPath, setValidatedPath] = useState('');
  const validatingPath = useRef('');
  const userRole = resolveUserRole(user);
  const onboardingState = user?.onboardingState;
  const hasOnboardingState = Boolean(onboardingState);
  const isRoleSelectionRoute = allowUnassigned
    && ['/role-selection', '/select-role'].includes(location.pathname);
  const isAdminRoute = location.pathname.startsWith('/admin') || location.pathname === '/admin-dashboard';
  const dashboardPath = isDashboardPath(location.pathname);

  useEffect(() => {
    if (!token || (!dashboardPath && hasOnboardingState)) return;
    if (validatedPath === location.pathname || validatingPath.current === location.pathname) return undefined;

    const path = location.pathname;
    validatingPath.current = path;
    refreshUser()
      .catch(() => {})
      .finally(() => {
        validatingPath.current = '';
        setValidatedPath(path);
      });
  }, [dashboardPath, hasOnboardingState, location.pathname, refreshUser, token, validatedPath]);

  if (loading || (token && (!onboardingState || (dashboardPath && validatedPath !== location.pathname)))) {
    return <CheckingAccount />;
  }

  if (authError) {
    return (
      <div className="flex min-h-[50vh] flex-col items-center justify-center gap-3 px-5 text-center">
        <p className="text-sm font-semibold text-slate-700">We couldn’t verify your account status.</p>
        <p className="text-xs text-slate-500">{authError.message || 'Please try again.'}</p>
        <button type="button" onClick={() => refreshUser().catch(() => {})} className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700">
          Try again
        </button>
      </div>
    );
  }

  if (!isAuthenticated || !user) {
    return <Navigate to={fallbackPath} state={{ from: location }} replace />;
  }

  if (userRole === 'admin' || userRole === 'super_admin') {
    if (!isAdminRoute) return <Navigate to="/admin/dashboard" replace />;
    if (allowedRoles.length > 0 && !allowedRoles.some((role) => normalizeRole(role) === userRole)) {
      return <Navigate to={unauthorizedPath} replace />;
    }
    return children;
  }

  if (isAdminRoute) {
    return <Navigate to="/" replace />;
  }

  if (!['admin', 'super_admin'].includes(userRole) && !onboardingState?.isVerified) {
    return <Navigate to="/verify-otp" state={{ email: user.email, from: location }} replace />;
  }

  if (!onboardingState.roleSelected && !allowUnassigned) {
    return <Navigate to="/select-role" state={{ from: location }} replace />;
  }

  if (location.pathname === '/select-role' && onboardingState.roleSelected && !isRoleSelectionRoute) {
    return <Navigate to={onboardingState.route || onboardingState.dashboardRoute} replace />;
  }

  const isSeekerRole = ['job_seeker', 'seeker', 'jobseeker', 'user', 'employee'].includes(userRole);
  const isCvUploadPath = ['/seeker/cv-upload', '/cv-upload', '/upload-cv', '/onboarding/seeker'].includes(location.pathname);
  if (isSeekerRole && !onboardingState.cvCompleted && !isCvUploadPath && !isRoleSelectionRoute) {
    return <Navigate to="/seeker/cv-upload" state={{ from: location }} replace />;
  }

  if (dashboardPath && !onboardingState.isComplete) {
    return <Navigate to={onboardingState.route} state={{ from: location }} replace />;
  }

  if (allowedRoles.length > 0) {
    const isAllowed = allowedRoles.some((role) => normalizeRole(role) === userRole);
    if (!isAllowed) {
      console.warn(`Access denied for role "${userRole}" on ${location.pathname}.`);
      return <Navigate to={unauthorizedPath} replace />;
    }
  }

  if (
    ['employer', 'company', 'recruiter'].includes(userRole)
    && employerOnboardingPaths.includes(location.pathname)
    && onboardingState.isComplete
  ) {
    return <Navigate to="/employer/dashboard" replace />;
  }

  return children;
};

export default ProtectedRoute;
