import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  LogOut,
  Menu,
  X,
  ChevronDown,
  Play,
  Repeat,
  Globe2,
  Maximize2,
  Minimize2,
} from 'lucide-react';

import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import LanguageSwitcher from './LanguageSwitcher';
import LogoutFlowModals from './LogoutFlowModals';
import { getUserDestination, getUserInitials, resolveUserRole } from '../utils/authSession';
import logoImage from '../pages/images/logo1.png';

export default function Navbar() {
  const location = useLocation();
  const navigate = useNavigate();
  const { t } = useLanguage();
  const { user, token, isAuthenticated, loading: authLoading, setSession, logout, refreshUser } = useAuth();
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [logoutOpen, setLogoutOpen] = useState(false);
  const [logoutSession, setLogoutSession] = useState(null);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isScrolled, setIsScrolled] = useState(() => typeof window !== 'undefined' && window.scrollY > 30);
  const profileMenuRef = useRef(null);

  const isActive = (path) => location.pathname === path;
  const isHomePage = location.pathname === '/';
  const isTransparentHome = isHomePage && !isScrolled && !isMobileMenuOpen;
  // Normalize role aliases for navigation and access checks.
  const role = (user?.role || user?.userType || '').toString().trim().toLowerCase().replace(/[\s-]+/g, '_');
  const isAdmin = ['admin', 'super_admin'].includes(resolveUserRole(user));
  const isEmployer = ['employer', 'company', 'recruiter'].includes(role);
  const isSeeker = ['job_seeker', 'seeker', 'jobseeker', 'user', 'employee'].includes(role);
  const isSeekerDashboardPage = ['/dashboard', '/seeker-dashboard', '/seekerDashboard', '/seeker/dashboard'].includes(location.pathname);
  const onboardingState = user?.onboardingState;
  const isVerified = isAdmin || onboardingState?.isVerified === true;
  const showAuthenticatedUi = isAuthenticated && isVerified;
  const isOnboardingComplete = isAdmin || onboardingState?.isComplete === true;
  const showContinueSetup = showAuthenticatedUi && !isOnboardingComplete;
  const showGuestActions = !authLoading && (!isAuthenticated || !isVerified);
  const dashboardReturn = showAuthenticatedUi && isOnboardingComplete
    ? isAdmin
      ? { label: t('Admin Dashboard'), path: '/admin/dashboard' }
      : isEmployer
        ? { label: t('Employer Dashboard'), path: '/employer/dashboard' }
        : isSeeker
          ? { label: t('Seeker Dashboard'), path: '/seeker/dashboard' }
          : null
    : null;
  const isPublicNavigationPage = ['/', '/jobs', '/explore-jobs', '/how-it-works', '/about', '/contact'].includes(location.pathname)
    || location.pathname.startsWith('/about/');

  const isEmployerDashboardRoute = location.pathname === '/employer-dashboard'
    || location.pathname.startsWith('/employer-dashboard/')
    || location.pathname === '/employer/workspace'
    || location.pathname.startsWith('/employer/workspace/')
    || location.pathname === '/employer/dashboard'
    || location.pathname.startsWith('/employer/dashboard/');

  const accountName = user?.full_name || user?.fullName || user?.name || '';
  const accountNameParts = String(accountName).trim().split(/\s+/).filter(Boolean);
  const profileName = (() => {
    try {
      const profile = JSON.parse(localStorage.getItem('userProfile') || '{}');
      return [
        profile.firstName || profile.first_name || user?.firstName || user?.first_name,
        profile.lastName || profile.last_name || user?.lastName || user?.last_name,
      ].filter(Boolean).join(' ').trim() || profile.fullName || profile.full_name || '';
    } catch {
      return '';
    }
  })();
  const displayName = (accountNameParts.length > 1 ? accountName : profileName || accountName)
    || user?.email
    || 'User';
  const avatarUrl = user?.avatarUrl || user?.avatar_url || user?.profile_picture_url;
  const [failedAvatarUrl, setFailedAvatarUrl] = useState('');
  const hasAvatarImage = Boolean(avatarUrl) && failedAvatarUrl !== avatarUrl;
  const toggleFullscreen = async () => {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
        setIsFullscreen(false);
      } else {
        await document.documentElement.requestFullscreen();
        setIsFullscreen(true);
      }
    } catch (error) {
      console.error('Unable to toggle fullscreen:', error);
    }
  };

  const getRoleLabel = (roleName) => {
    const normalized = String(roleName || '').toLowerCase().replace(/[\s-]+/g, '_');
    if (['admin', 'super_admin'].includes(normalized)) return t('Account');
    if (['employer', 'company', 'recruiter'].includes(normalized)) return t('Employer');
    if (['job_seeker', 'seeker', 'jobseeker', 'user', 'employee'].includes(normalized)) return t('Job Seeker');
    return t('Job Seeker');
  };

  const handleResumeProgress = async () => {
    setProfileMenuOpen(false);
    try {
      const currentUser = await refreshUser();
      if (!currentUser) {
        navigate('/login', { replace: true });
        return;
      }
      navigate(getUserDestination(currentUser), { replace: true });
    } catch (error) {
      console.error('Unable to refresh onboarding progress:', error);
    }
  };

  const toggleProfileMenu = () => {
    setProfileMenuOpen((open) => !open);
  };

  const handleSwitchRole = () => {
    setProfileMenuOpen(false);
    localStorage.removeItem('activeRole');
    navigate('/select-role', { replace: true });
  };

  const handleLogout = () => {
    setProfileMenuOpen(false);
    setIsMobileMenuOpen(false);
    setLogoutSession({ token, user });
    setLogoutOpen(true);
  };

  useEffect(() => {
    const updateScrollState = () => setIsScrolled(window.scrollY > 30);
    updateScrollState();
    window.addEventListener('scroll', updateScrollState, { passive: true });
    return () => window.removeEventListener('scroll', updateScrollState);
  }, [location.pathname]);

  useEffect(() => {
    const closeProfileMenu = (event) => {
      if (profileMenuRef.current && !profileMenuRef.current.contains(event.target)) setProfileMenuOpen(false);
    };
    document.addEventListener('mousedown', closeProfileMenu);
    return () => document.removeEventListener('mousedown', closeProfileMenu);
  }, []);

  return (
    <header className={`navbar fixed left-0 top-0 z-50 w-full transition-all duration-300 ${isTransparentHome ? 'border-transparent bg-transparent text-white shadow-none' : 'border-b border-slate-200/80 bg-white/95 text-slate-700 shadow-md backdrop-blur-md dark:border-slate-800 dark:bg-slate-900/95'} ${showAuthenticatedUi ? 'role-portal-typography' : ''}`}>
      {/* Keep the brand and navigation aligned to consistent container gutters. */}
      <div className="navbar-main-grid w-full px-3 sm:px-6 lg:px-8 h-20 sm:h-24 grid grid-cols-[minmax(0,1fr)_auto_auto] xl:grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 sm:gap-4">

        {/* BRAND LOGO */}
        <Link to="/" className="navbar-brand-mark group flex min-w-0 shrink items-center gap-2 sm:gap-3">
          <div className="navbar-brand-image relative flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full border border-sky-200 bg-gradient-to-br from-sky-100 via-white to-blue-100 shadow-sm ring-2 ring-sky-100 transition-transform duration-200 group-hover:scale-[1.02] sm:h-14 sm:w-14">
            <img src={logoImage} alt="AI Job Matching" className="h-full w-full object-cover" />
          </div>
          <div className="navbar-brand-text flex min-w-0 flex-col justify-center">
            <div className="flex items-center gap-1.5">
              <span className="navbar-brand-title whitespace-nowrap text-sm font-black leading-none tracking-tight sm:text-xl">
                <span className={`ml-1.5 font-black ${isTransparentHome ? 'text-white' : 'text-slate-900'}`}>JOB</span>
                <span className={`ml-1 font-black ${isTransparentHome ? 'text-white' : 'text-slate-900'}`}>MATCHING</span>
              </span>
            </div>
            <span className={`navbar-brand-tagline mt-0.5 whitespace-nowrap text-[10px] font-bold uppercase tracking-widest ${isTransparentHome ? 'text-white' : 'text-slate-500'}`}>
              Smart Career Platform
            </span>
          </div>
        </Link>

        {/* DESKTOP NAVIGATION LINKS */}
        <nav className="hidden xl:flex items-center justify-center space-x-5 lg:space-x-6 min-w-0">

          <Link
            to="/"
            className={`relative inline-flex items-center py-1 text-[17px] lg:text-lg font-bold leading-6 tracking-wide transition-colors duration-200 group ${isActive('/') ? (isTransparentHome ? 'font-black text-sky-300' : 'font-black text-blue-600') : (isTransparentHome ? 'text-white hover:text-sky-300' : 'text-slate-700 hover:text-blue-600')
              }`}
          >
            {t('Home')}
            <span className={`absolute bottom-0 left-0 w-full h-[2.5px] ${isTransparentHome ? 'bg-sky-400' : 'bg-blue-600'} rounded-full transition-transform duration-300 origin-left ${isActive('/') ? 'scale-x-100' : 'scale-x-0 group-hover:scale-x-100'
              }`} />
          </Link>

          <Link
            to="/jobs"
            className={`relative inline-flex items-center py-1 text-[17px] lg:text-lg font-bold leading-6 tracking-wide transition-colors duration-200 group ${isActive('/jobs') || isActive('/explorejobs') ? (isTransparentHome ? 'font-black text-sky-300' : 'font-black text-blue-600') : (isTransparentHome ? 'text-white hover:text-sky-300' : 'text-slate-700 hover:text-blue-600')
              }`}
          >
            {t('Explore Jobs')}
            <span className={`absolute bottom-0 left-0 w-full h-[2.5px] ${isTransparentHome ? 'bg-sky-400' : 'bg-blue-600'} rounded-full transition-transform duration-300 origin-left ${isActive('/jobs') || isActive('/explorejobs') ? 'scale-x-100' : 'scale-x-0 group-hover:scale-x-100'
              }`} />
          </Link>

          <Link
            to="/how-it-works"
            className={`relative inline-flex items-center py-1 text-[17px] lg:text-lg font-bold leading-6 tracking-wide transition-colors duration-200 group ${isActive('/how-it-works') ? (isTransparentHome ? 'font-black text-sky-300' : 'font-black text-blue-600') : (isTransparentHome ? 'text-white hover:text-sky-300' : 'text-slate-700 hover:text-blue-600')
              }`}
          >
            {t('How It Works')}
            <span className={`absolute bottom-0 left-0 w-full h-[2.5px] ${isTransparentHome ? 'bg-sky-400' : 'bg-blue-600'} rounded-full transition-transform duration-300 origin-left ${isActive('/how-it-works') ? 'scale-x-100' : 'scale-x-0 group-hover:scale-x-100'
              }`} />
          </Link>

          <Link
            to="/about"
            className={`relative inline-flex items-center py-1 text-[17px] lg:text-lg font-bold leading-6 tracking-wide transition-colors duration-200 group ${isActive('/about') ? (isTransparentHome ? 'font-black text-sky-300' : 'font-black text-blue-600') : (isTransparentHome ? 'text-white hover:text-sky-300' : 'text-slate-700 hover:text-blue-600')
              }`}
          >
            {t('About Us')}
            <span className={`absolute bottom-0 left-0 w-full h-[2.5px] ${isTransparentHome ? 'bg-sky-400' : 'bg-blue-600'} rounded-full transition-transform duration-300 origin-left ${isActive('/about') ? 'scale-x-100' : 'scale-x-0 group-hover:scale-x-100'
              }`} />
          </Link>

          <Link
            to="/contact"
            className={`relative inline-flex items-center py-1 text-[17px] lg:text-lg font-bold leading-6 tracking-wide transition-colors duration-200 group ${isActive('/contact') ? (isTransparentHome ? 'font-black text-sky-300' : 'font-black text-blue-600') : (isTransparentHome ? 'text-white hover:text-sky-300' : 'text-slate-700 hover:text-blue-600')
              }`}
          >
            {t('Contact')}
            <span className={`absolute bottom-0 left-0 w-full h-[2.5px] ${isTransparentHome ? 'bg-sky-400' : 'bg-blue-600'} rounded-full transition-transform duration-300 origin-left ${isActive('/contact') ? 'scale-x-100' : 'scale-x-0 group-hover:scale-x-100'
              }`} />
          </Link>
        </nav>

        <div className="ml-auto flex min-w-0 items-center justify-end gap-1 sm:gap-2">
          {showAuthenticatedUi && isEmployer && isEmployerDashboardRoute && (
            <div className="flex shrink-0 items-center gap-0.5 sm:gap-1">
              <button
                type="button"
                onClick={toggleFullscreen}
                className={`rounded-xl p-2 transition sm:p-2.5 ${isTransparentHome ? 'text-white hover:bg-white/10 hover:text-sky-300' : 'text-slate-600 hover:bg-slate-100 hover:text-sky-600'}`}
                aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
                title={isFullscreen ? 'Exit Fullscreen' : 'Enter Fullscreen'}
              >
                {isFullscreen ? <Minimize2 className="h-5 w-5" /> : <Maximize2 className="h-5 w-5" />}
              </button>
            </div>
          )}
          <div className="hidden shrink-0 items-center justify-end gap-3 xl:flex">
          <LanguageSwitcher />
          {dashboardReturn && (
            <Link
              to={dashboardReturn.path}
              className="inline-flex min-h-10 shrink-0 items-center gap-2 whitespace-nowrap rounded-full bg-blue-600 px-4 py-2 text-sm font-bold text-white shadow-sm transition hover:bg-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2"
            >
              <Globe2 className="h-4 w-4" />
              {dashboardReturn.label}
            </Link>
          )}
          {showContinueSetup && (
            <button
              type="button"
              onClick={handleResumeProgress}
              className="inline-flex min-h-10 shrink-0 items-center gap-2 whitespace-nowrap rounded-full bg-blue-600 px-4 py-2 text-sm font-bold text-white shadow-sm transition hover:bg-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2"
            >
              <Play className="h-4 w-4" />
              {t('Continue Setup')}
            </button>
          )}
          {showAuthenticatedUi && (
            <div ref={profileMenuRef} className="relative">
              <button
                id="user-avatar-circle"
                type="button"
                onClick={toggleProfileMenu}
                className={`flex min-h-11 items-center gap-2 rounded-xl px-2 py-1.5 text-sm font-bold transition ${isTransparentHome ? 'text-white hover:bg-white/10' : 'text-slate-700 hover:bg-slate-100'}`}
                aria-expanded={profileMenuOpen}
                aria-haspopup="menu"
                aria-label="Open account menu"
              >
                {hasAvatarImage
                  ? <img src={avatarUrl} alt="" onError={() => setFailedAvatarUrl(avatarUrl)} className="h-10 w-10 rounded-full object-cover shadow-sm ring-2 ring-white" />
                  : <span className="flex h-10 w-10 items-center justify-center rounded-full bg-blue-100 text-sm font-black text-blue-700 shadow-sm">{getUserInitials(displayName)}</span>}
                <ChevronDown className={`h-5 w-5 transition-transform ${profileMenuOpen ? 'rotate-180' : ''}`} />
              </button>
              {profileMenuOpen && (
                <div className="absolute right-0 top-full z-50 mt-2 w-72 rounded-2xl border border-slate-200 bg-white p-2 shadow-2xl" role="menu">
                  <div className="flex items-center justify-between border-b border-slate-100 px-3 py-3">
                    <div className="flex flex-col">
                      <span className="max-w-64 truncate text-sm font-bold text-slate-800">{displayName}</span>
                      <span className="mt-1 inline-flex w-fit items-center rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-black text-slate-700">{getRoleLabel(role)}</span>
                    </div>
                  </div>
                  {dashboardReturn && (
                    <Link to={dashboardReturn.path} onClick={() => setProfileMenuOpen(false)} className="mt-1 flex min-h-11 w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm font-bold text-blue-700 transition hover:bg-blue-50" role="menuitem">
                      <Globe2 className="h-4 w-4" />
                      <span>{dashboardReturn.label}</span>
                    </Link>
                  )}
                  {showContinueSetup && (
                    <button type="button" onClick={() => { setProfileMenuOpen(false); handleResumeProgress(); }} className="mt-1 flex min-h-11 w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm font-bold text-slate-700 transition hover:bg-blue-50 hover:text-blue-700" role="menuitem">
                      <Play className="h-4 w-4" />
                      <span>{t('Continue Setup')}</span>
                    </button>
                  )}
                  {!isAdmin && (
                    <>
                      <button type="button" onClick={handleSwitchRole} className="flex min-h-11 w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm font-bold text-slate-700 transition hover:bg-slate-100" role="menuitem">
                        <Repeat className="h-4 w-4" />
                        <span>{t('Switch Role')}</span>
                      </button>
                    </>
                  )}
                  <button type="button" onClick={handleLogout} className="mt-1 flex min-h-11 w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm font-bold text-red-600 transition hover:bg-red-50" role="menuitem">
                    <LogOut className="h-4 w-4" />
                    <span>{t('Logout')}</span>
                  </button>
                </div>
              )}
            </div>
          )}
          {showGuestActions && !isSeekerDashboardPage && (
            <>
              <Link to="/login" className="brand-button h-12 min-w-[150px] text-base xl:text-lg shadow-[0_10px_18px_rgba(78,150,214,0.25)]"><span>{t('Log In')}</span></Link>
              <Link to="/register" className="brand-button h-12 min-w-[160px] text-base xl:text-lg shadow-[0_10px_18px_rgba(78,150,214,0.25)]"><span>{t('Sign Up')}</span></Link>
            </>
          )}
          </div>

        {/* MOBILE & TABLET HAMBURGER MENU BUTTON */}
        <div className="navbar-mobile-menu flex shrink-0 items-center xl:hidden">
          <button
            type="button"
            onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
            aria-label="Toggle navigation menu"
            aria-expanded={isMobileMenuOpen}
            aria-controls="public-mobile-navigation"
            className={`p-2.5 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-blue-500 transition-colors cursor-pointer ${isTransparentHome ? 'text-white hover:bg-white/10' : 'text-slate-700 hover:bg-slate-100'}`}
          >
            {isMobileMenuOpen ? (
              <X className="w-7 h-7 text-blue-600" />
            ) : (
              <Menu className={`w-7 h-7 ${isTransparentHome ? 'text-white' : 'text-slate-800'}`} />
            )}
          </button>
        </div>
        </div>

      </div>

      {/* MOBILE & TABLET DROPDOWN MENU */}
      {isMobileMenuOpen && (
        <div id="public-mobile-navigation" className="xl:hidden border-t border-slate-200/80 bg-white px-4 pt-3 pb-6 shadow-xl w-full">
          <div className="flex flex-col gap-2 w-full">
            <div className="flex justify-end px-4 pb-1">
              <LanguageSwitcher />
            </div>

            <Link
              to="/"
              onClick={() => setIsMobileMenuOpen(false)}
              className={`px-4 py-3 rounded-xl font-bold text-[17px] lg:text-lg transition-colors ${isActive('/') ? 'bg-blue-50 font-black text-blue-600' : 'text-slate-700 hover:bg-slate-50 hover:text-blue-600'
                }`}
            >
              {t('Home')}
            </Link>

            <Link
              to="/jobs"
              onClick={() => setIsMobileMenuOpen(false)}
              className={`px-4 py-3 rounded-xl font-bold text-[17px] lg:text-lg transition-colors ${isActive('/jobs') || isActive('/explorejobs') ? 'bg-blue-50 font-black text-blue-600' : 'text-slate-700 hover:bg-slate-50 hover:text-blue-600'
                }`}
            >
              {t('Explore Jobs')}
            </Link>

            <Link
              to="/how-it-works"
              onClick={() => setIsMobileMenuOpen(false)}
              className={`px-4 py-3 rounded-xl font-bold text-[17px] lg:text-lg transition-colors ${isActive('/how-it-works') ? 'bg-blue-50 font-black text-blue-600' : 'text-slate-700 hover:bg-slate-50 hover:text-blue-600'
                }`}
            >
              {t('How It Works')}
            </Link>

            <Link
              to="/about"
              onClick={() => setIsMobileMenuOpen(false)}
              className={`px-4 py-3 rounded-xl font-bold text-[17px] lg:text-lg transition-colors ${isActive('/about') ? 'bg-blue-50 font-black text-blue-600' : 'text-slate-700 hover:bg-slate-50 hover:text-blue-600'
                }`}
            >
              {t('About Us')}
            </Link>

            <Link
              to="/contact"
              onClick={() => setIsMobileMenuOpen(false)}
              className={`px-4 py-3 rounded-xl font-bold text-[17px] lg:text-lg transition-colors ${isActive('/contact') ? 'bg-blue-50 font-black text-blue-600' : 'text-slate-700 hover:bg-slate-50 hover:text-blue-600'
                }`}
            >
              {t('Contact')}
            </Link>
            {dashboardReturn && isPublicNavigationPage && (
              <Link
                to={dashboardReturn.path}
                onClick={() => setIsMobileMenuOpen(false)}
                className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-blue-600 px-4 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-blue-700"
              >
                <Globe2 className="h-4 w-4" />
                {dashboardReturn.label}
              </Link>
            )}
            {showContinueSetup && isPublicNavigationPage && (
              <button
                type="button"
                onClick={() => { handleResumeProgress(); setIsMobileMenuOpen(false); }}
                className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-blue-600 px-4 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-blue-700"
              >
                <Play className="h-4 w-4" />
                {t('Continue Setup')}
              </button>
            )}

            {showAuthenticatedUi && (
              <div ref={profileMenuRef} className="relative pt-3 mt-2 border-t border-slate-100">
                <button type="button" onClick={toggleProfileMenu} className="flex min-h-11 w-full items-center gap-3 rounded-xl px-4 py-2 text-left text-sm font-bold text-slate-700 hover:bg-slate-50" aria-expanded={profileMenuOpen} aria-haspopup="menu" aria-label="Open account menu">
                  {hasAvatarImage ? <img src={avatarUrl} alt="" onError={() => setFailedAvatarUrl(avatarUrl)} className="h-10 w-10 rounded-full object-cover" /> : <div className="flex h-10 w-10 items-center justify-center rounded-full bg-blue-100 text-sm font-black text-blue-700 shadow-sm">{getUserInitials(displayName)}</div>}
                  <span className="flex-1 truncate text-base font-bold text-slate-800">{displayName}</span>
                  <ChevronDown className={`h-5 w-5 transition-transform ${profileMenuOpen ? 'rotate-180' : ''}`} />
                </button>
                {profileMenuOpen && <div className="mt-1 space-y-1 px-1">
                  {dashboardReturn && <button type="button" onClick={() => { setProfileMenuOpen(false); navigate(dashboardReturn.path); setIsMobileMenuOpen(false); }} className="flex min-h-11 w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-sm font-bold text-blue-700 hover:bg-blue-50"><Globe2 className="w-5 h-5" /><span>{dashboardReturn.label}</span></button>}
                  {showContinueSetup && <button type="button" onClick={() => { handleResumeProgress(); setIsMobileMenuOpen(false); }} className="flex min-h-11 w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-sm font-bold text-slate-700 hover:bg-blue-50 hover:text-blue-700"><Play className="w-5 h-5" /><span>{t('Continue Setup')}</span></button>}
                  <button type="button" onClick={() => { handleLogout(); setIsMobileMenuOpen(false); }} className="flex min-h-11 w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-sm font-bold text-red-600 hover:bg-red-50"><LogOut className="w-5 h-5" /><span>{t('Logout')}</span></button>
                </div>}
              </div>
            )}
            {showGuestActions && !isSeekerDashboardPage && (
              <div className="pt-3 mt-2 border-t border-slate-100 flex flex-col gap-2.5">
                <Link to="/login" onClick={() => setIsMobileMenuOpen(false)} className="brand-button h-12 w-full text-base shadow-[0_10px_18px_rgba(78,150,214,0.25)]"><span>{t('Log In')}</span></Link>
                <Link to="/register" onClick={() => setIsMobileMenuOpen(false)} className="brand-button h-12 w-full text-base shadow-[0_10px_18px_rgba(78,150,214,0.25)]"><span>{t('Sign Up')}</span></Link>
              </div>
            )}

          </div>
        </div>
      )}

      {logoutOpen && <LogoutFlowModals
        user={logoutSession?.user}
        token={logoutSession?.token}
        logout={logout}
        setSession={setSession}
        navigate={navigate}
        onClose={() => setLogoutOpen(false)}
      />}
    </header>
  );
}