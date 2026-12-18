const ACTIVE_USER_KEY = 'user';
const ACTIVE_TOKEN_KEY = 'token';
const RECENT_ACCOUNT_KEY = 'frontendRecentLoggedOutAccount';
const LEGACY_ACCOUNTS_KEY = 'frontendAuthAccounts';

export const normalizeRole = (role) => {
  const value = String(role || '').trim().toLowerCase().replace(/[\s-]+/g, '_');
  if (value === 'admin') return 'admin';
  if (value === 'superadmin') return 'super_admin';
  return value;
};

export const resolveUserRole = (user) => normalizeRole(user?.role);

export const isAdminUser = (user) => ['admin', 'super_admin'].includes(resolveUserRole(user));

export const normalizeAdminUser = (user) => {
  if (!user || !isAdminUser(user)) return user;
  const role = resolveUserRole(user);
  const onboardingState = {
    ...user.onboardingState,
    isComplete: true,
    isVerified: true,
    emailVerified: true,
    role,
    roleSelected: true,
    step: 'completed',
    route: '/admin/dashboard',
    dashboardRoute: '/admin/dashboard',
    onboardingCompleted: true,
  };
  return {
    ...user,
    role,
    userType: 'admin',
    isAdmin: true,
    isSuperAdmin: role === 'super_admin',
    is_verified: true,
    isEmailVerified: true,
    isVerified: true,
    emailVerified: true,
    onboardingCompleted: true,
    onboarding_completed: true,
    onboardingState,
  };
};

export const getUserInitials = (name) => {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length > 1) {
    return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
  }
  return (parts[0] || 'U').slice(0, 2).toUpperCase();
};

export const readStoredUser = () => {
  try {
    const user = normalizeAdminUser(JSON.parse(localStorage.getItem(ACTIVE_USER_KEY) || 'null'));
    if (user && isAdminUser(user)) {
      localStorage.setItem(ACTIVE_USER_KEY, JSON.stringify(user));
      localStorage.setItem('currentUser', JSON.stringify(user));
    }
    return user;
  } catch {
    return null;
  }
};

export const getStoredAccounts = () => {
  try {
    localStorage.removeItem(LEGACY_ACCOUNTS_KEY);
    const account = JSON.parse(localStorage.getItem(RECENT_ACCOUNT_KEY) || 'null');
    return account?.email ? [toRecentAccount(account)] : [];
  } catch {
    return [];
  }
};

export const toRecentAccount = (user) => {
  const email = String(user?.email || '').trim();
  const provider = String(user?.authProvider || user?.auth_provider || '').trim().toLowerCase();
  return {
    name: String(user?.name || user?.full_name || user?.fullName || email.split('@')[0] || 'Your account').trim(),
    email,
    avatar: user?.avatar || user?.avatarUrl || user?.avatar_url || user?.profile_picture_url || null,
    authProvider: provider === 'google' ? 'google' : ['email', 'password', 'local'].includes(provider) ? 'password' : '',
  };
};

export const clearRecentAccount = () => {
  localStorage.removeItem(RECENT_ACCOUNT_KEY);
  localStorage.removeItem(LEGACY_ACCOUNTS_KEY);
};

export const saveAccount = (user) => {
  if (!user?.email) return;
  clearRecentAccount();
  localStorage.setItem(RECENT_ACCOUNT_KEY, JSON.stringify(toRecentAccount(user)));
};

export const removeStoredAccount = (email) => {
  const normalizedEmail = String(email || '').trim().toLowerCase();
  const [account] = getStoredAccounts();
  if (String(account?.email || '').trim().toLowerCase() === normalizedEmail) clearRecentAccount();
};

export const clearUserWorkspace = () => {
  [
    'userProfile',
    'activeSeekerProfile',
    'seekerResume',
    'pending_cv_data',
    'candidateProfile',
    'onboarding_step',
    'cvUploaded',
    'lastAnalyzedCvId',
    'pending_email',
    'savedJobs',
    'pendingApplication',
    'pendingApplicationJob',
  ].forEach((key) => localStorage.removeItem(key));
  ['extracted_cv_data', 'candidate_profile'].forEach((key) => sessionStorage.removeItem(key));
};

export const getUserDestination = (user) => {
  const role = resolveUserRole(user);
  if (['admin', 'super_admin'].includes(role)) return '/admin/dashboard';
  if (user?.onboardingState?.route) return user.onboardingState.route;
  if (user?.isEmailVerified !== true && user?.is_verified !== true && user?.isVerified !== true) return '/verify-otp';
  if (!role) return '/select-role';
  if (['employer', 'company', 'recruiter'].includes(role)) return '/employer/onboarding';
  if (['job_seeker', 'seeker', 'jobseeker', 'user', 'employee'].includes(role)) return '/seeker/cv-upload';
  return '/';
};

export const getRoleDashboard = (user) => {
  const role = resolveUserRole(user);
  if (['admin', 'super_admin'].includes(role)) return '/admin/dashboard';
  if (['employer', 'company', 'recruiter'].includes(role)) return '/employer/dashboard';
  if (['job_seeker', 'seeker', 'jobseeker', 'user', 'employee'].includes(role)) return '/seeker/dashboard';
  return '/select-role';
};

export const persistSession = ({ token, user }) => {
  if (token) localStorage.setItem(ACTIVE_TOKEN_KEY, token);
  if (user) {
    const normalizedUser = normalizeAdminUser(user);
    localStorage.setItem(ACTIVE_USER_KEY, JSON.stringify(normalizedUser));
    localStorage.setItem('currentUser', JSON.stringify(normalizedUser));
  }
};

export const clearActiveSession = () => {
  [ACTIVE_TOKEN_KEY, 'authToken', 'accessToken', 'adminAccessToken', ACTIVE_USER_KEY, 'currentUser', 'job_matching_auth_user', 'hasEnteredDashboard'].forEach((key) => localStorage.removeItem(key));
  ['token', 'authToken', 'accessToken', 'user', 'adminAccessToken'].forEach((key) => sessionStorage.removeItem(key));
};
