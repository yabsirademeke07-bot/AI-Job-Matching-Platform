import { useEffect, useRef, useState } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { Globe2 } from 'lucide-react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { LanguageProvider, useLanguage } from './context/LanguageContext';
import API from './services/api';
import { resolveUserRole } from './utils/authSession';

// Layout Components
import Navbar from './components/navbar';
import Footer from './components/Footer';
import LanguageSwitcher from './components/LanguageSwitcher';
import AdminAccessRoute from './components/AdminAccessRoute';

// Auth Components & Pages
import Login from './pages/login';
import Register from './pages/Register';
import OtpVerification from './components/OtpVerification';
import ForgotPassword from './pages/ForgotPassword';
import VerifyResetOtp from './pages/VerifyResetOtp';
import ResetPassword from './pages/ResetPassword';
import RoleSelection from './components/RoleSelection';
import GoogleCallback from './pages/GoogleCallback';

// Profile & route guard
import Profile from './components/Profile';
import ProtectedRoute from './components/ProtectedRoute';
import GuestOnlyRoute from './components/GuestOnlyRoute';
import EmployerProfile from './components/employee/EmployerProfile';
import CompanyInfo from './components/employee/CompanyInfo';

// Core & Public Pages
import Home from './pages/home/Home';
import About from './pages/about';
import Contact from './pages/contact';
import ExploreJobs from './pages/ExploreJobs';
import JobDetailsPage from './pages/Jobdetails';
import ApplyJob from './pages/ApplyJob';
import Companies from './pages/Companies';
import CompanyCommunity from './pages/CompanyCommunity';
import HowItWorks from './pages/HowItWorks';

// Seeker Components & Pages
import CvUploader from './components/CvUploader';
import CvUploadScreen from './components/CvUploadScreen';
import CvAnalysis from './components/seeker/CvAnalysis';
import UpdateCV from './pages/UpdateCV';
import MatchResults from './pages/MatchResults';
import JobSeekerDashboard from './pages/JobSeekerDashboard';
import MyResume from './pages/MyResume';
import ResumePreview from './pages/ResumePreview';
import MyProfile from './pages/MyProfile';
import EditProfile from './pages/EditProfile';
import CertificatePreview from './pages/CertificatePreview';
import MyApplications from './pages/MyApplications';
import ApplicationDetails from './pages/ApplicationDetails';
import ApplicationSubmit from './pages/ApplicationSubmit';
import InterviewDetails from './pages/InterviewDetails';
import SeekerModulePage from './pages/SeekerModulePage';
import SeekerDocumentation from './pages/Seekerdocumentation';
import AICareerMatches from './pages/aICareerMatches';

// Employer Pages
import EmployerWorkspace from './pages/EmployerWorkspace';
import DashboardOverview from './pages/DashboardOverview';
import CvCheck from './pages/Cvcheck';

// Admin Pages
import AdminDashboard from './pages/AdminDashboard';

// Shared Pages
import Communication from './pages/communication';
import SeekerPageLayout from './components/SeekerPageLayout';

const withSeekerSidebar = (page) => <SeekerPageLayout>{page}</SeekerPageLayout>;

function TelegramLandingRoute() {
  const location = useLocation();
  const navigate = useNavigate();
  const { setSession, isAuthenticated, user } = useAuth();
  const searchParams = new URLSearchParams(location.search);
  const tab = searchParams.get('tab');
  const view = searchParams.get('view');
  const telegramStartParam = window.Telegram?.WebApp?.initDataUnsafe?.start_param
    || searchParams.get('tgWebAppStartParam')
    || '';
  const telegramJobId = telegramStartParam.match(/^job_(\d+)$/)?.[1];
  const jobId = searchParams.get('jobId') || telegramJobId;
  const authToken = searchParams.get('auth_token');
  const adminAction = searchParams.get('admin_action');
  const processedToken = useRef('');
  const [ssoPending, setSsoPending] = useState(Boolean(authToken));
  const adminDestination = adminAction === 'post-job'
    ? '/admin/jobs?intent=post'
    : adminAction === 'application-stats'
      ? '/admin/applications'
      : '/admin/dashboard';

  useEffect(() => {
    if (!authToken || processedToken.current === authToken) return;
    processedToken.current = authToken;

    const cleanParams = new URLSearchParams(location.search);
    cleanParams.delete('auth_token');
    navigate({ pathname: '/', search: cleanParams.toString() ? `?${cleanParams.toString()}` : '' }, { replace: true });

    API.post('/auth/telegram-sso/exchange', { token: authToken })
      .then(({ data }) => {
        if (!data?.token || !data?.user) throw new Error('Admin sign-in response was incomplete.');
        setSession({ token: data.token, user: data.user });
        navigate(data.redirect_to === '/admin/dashboard' ? adminDestination : '/admin/dashboard', { replace: true });
      })
      .catch((error) => {
        console.error('Telegram admin sign-in failed:', error.response?.data?.message || error.message);
        setSsoPending(false);
        navigate('/login?error=telegram_admin_auth_failed', { replace: true });
      });
  }, [adminDestination, authToken, location.search, navigate, setSession]);

  if (authToken || ssoPending) {
    return <div className="flex min-h-screen items-center justify-center text-sm font-semibold text-slate-600">Signing in to the admin workspace...</div>;
  }

  const destination = (view === 'miniapp' || telegramJobId)
    ? jobId ? `/job-details/${encodeURIComponent(jobId)}` : '/explore-jobs'
    : tab === 'explore'
    ? jobId ? `/job-details/${encodeURIComponent(jobId)}` : '/explore-jobs'
    : tab === 'matrix'
      ? '/employer/dashboard'
    : tab === 'admin' && ['admin', 'super_admin'].includes(resolveUserRole(user))
      ? adminDestination
    : {
      applications: '/applications',
      admin: '/admin/dashboard',
      seeker: '/seeker/dashboard',
    }[tab];

  if (!destination || (tab === 'admin' && (!isAuthenticated || !['admin', 'super_admin'].includes(resolveUserRole(user))))) {
    return <Home />;
  }
  const params = new URLSearchParams(location.search);
  params.delete('tab');
  if (view === 'miniapp' || telegramJobId) params.set('view', 'miniapp');
  if (telegramJobId) params.set('jobId', telegramJobId);
  if (tab === 'matrix') params.set('view', 'applications');
  const search = params.toString();
  return <Navigate to={`${destination}${search ? `?${search}` : ''}`} replace />;
}

function AppLayout() {
  const location = useLocation();
  const navigate = useNavigate();
  const { t } = useLanguage();
  const isAdminRoute = location.pathname.startsWith('/admin') || location.pathname === '/admin-dashboard';
  const isTelegramMiniApp = new URLSearchParams(location.search).get('view') === 'miniapp';
  const isStandaloneApplicationRoute = /^\/applications\/[^/]+(?:\/review)?\/?$/.test(location.pathname);
  const isHomePage = location.pathname === '/';
  const seekerWorkspacePaths = [
    '/seeker',
    '/personal-info',
    '/personalInfo',
    '/ai-career-matches',
    '/ai-matching',
    '/upload-cv',
    '/cv-upload',
    '/onboarding/seeker',
    '/cv-builder',
    '/update-cv',
    '/seeker-dashboard',
    '/dashboard',
    '/ai-matches',
    '/saved-jobs',
    '/notifications',
    '/settings',
    '/seekerDashboard',
    '/resume',
    '/profile',
    '/applications',
    '/my-applications',
    '/interviews',
    '/match-results',
    '/match-score-details',
    '/career-path',
    '/CvAnalysis',
    '/cv-analysis',
    '/cv-extraction',
    '/seeker-docs',
    '/chat',
  ];
  const isSeekerWorkspaceRoute = seekerWorkspacePaths.some((path) =>
    location.pathname === path || location.pathname.startsWith(`${path}/`),
  );
  const seekerDashboardPaths = [
    '/dashboard',
    '/seeker-dashboard',
    '/seekerDashboard',
    '/seeker/dashboard',
    '/seeker/profile',
    '/ai-career-matches',
    '/ai-matching',
    '/cv-builder',
    '/update-cv',
    '/ai-matches',
    '/saved-jobs',
    '/notifications',
    '/settings',
    '/resume',
    '/profile',
    '/applications',
    '/my-applications',
    '/interviews',
    '/match-results',
    '/match-score-details',
    '/career-path',
    '/CvAnalysis',
    '/cv-analysis',
    '/cv-extraction',
    '/seeker-docs',
    '/chat',
  ];
  const isSeekerDashboardRoute = location.pathname !== '/profile-completion'
    && seekerDashboardPaths.some((path) =>
      location.pathname === path || location.pathname.startsWith(`${path}/`),
    );
  const isSeekerDashboardShellRoute = [
    '/dashboard',
    '/seeker-dashboard',
    '/seekerDashboard',
    '/seeker/dashboard',
  ].includes(location.pathname);
  const employerOnboardingPaths = [
    '/employer-info',
    '/employee-info',
    '/employee-profile-completion',
    '/employer-profile',
    '/employer/onboarding',
    '/onboarding/employer',
  ];
  const isEmployerDashboardRoute = (
    location.pathname === '/employer-dashboard'
    || (location.pathname.startsWith('/employer') && !employerOnboardingPaths.includes(location.pathname))
  );
  const isEmployerWorkspaceRoute = !location.pathname.includes('/post-job')
    && !location.pathname.endsWith('/jobs/new')
    && (
      location.pathname === '/employer-dashboard'
      || location.pathname === '/employer/dashboard'
      || location.pathname === '/employer/company-profile'
      || location.pathname === '/employer/reviews'
      || location.pathname === '/employer/ai-matching'
      || location.pathname === '/employer/candidates'
      || location.pathname === '/employer/jobs'
      || /^\/employer\/jobs\/[^/]+(?:\/applicants)?$/.test(location.pathname)
      || location.pathname === '/employer/applications'
      || location.pathname === '/employer/messages'
    );
  const isDashboardRoute = isAdminRoute || isSeekerDashboardRoute || isEmployerDashboardRoute;
  const usesRolePortalTypography = isAdminRoute
    || location.pathname.startsWith('/employer')
    || location.pathname.startsWith('/employee')
    || isSeekerWorkspaceRoute;
  const continueFromProfile = (profile) => navigate('/ai-career-matches', { replace: true, state: { profile } });
  const showPublicChrome = !isDashboardRoute && !isStandaloneApplicationRoute && !isTelegramMiniApp;

  return (
    <div className={`min-h-screen min-w-0 flex flex-col overflow-x-clip bg-slate-50 text-slate-900 font-sans ${usesRolePortalTypography ? 'role-portal-typography' : ''}`}>
      {showPublicChrome && <Navbar />}
      {isDashboardRoute && !isAdminRoute && !isEmployerWorkspaceRoute && !isSeekerDashboardShellRoute && (
        <div className="flex min-h-14 shrink-0 items-center justify-end border-b border-slate-200 bg-white px-4 py-2 sm:px-6 lg:px-8">
          <div className="flex items-center gap-2">
            <LanguageSwitcher />
            <button type="button" onClick={() => navigate('/')} className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-700 shadow-sm transition hover:border-blue-200 hover:text-blue-700">
              <Globe2 className="h-4 w-4" />
              <span>{t('Go to Site')}</span>
            </button>
          </div>
        </div>
      )}
      <main className={`min-w-0 flex-1 w-full ${showPublicChrome && !isHomePage ? 'pt-20 sm:pt-24' : ''}`}>
        <Routes>
          {/* ========================================== */}
          {/* 1. PUBLIC ROUTES                           */}
          {/* ========================================== */}
          <Route path="/" element={<TelegramLandingRoute />} />
          <Route path="/jobs" element={<ExploreJobs />} />
          <Route path="/explore-jobs" element={<ExploreJobs />} />

          <Route path="/job-details/:id" element={<JobDetailsPage />} />
          <Route path="/jobs/:id" element={<JobDetailsPage />} />
          <Route path="/jobs/:id/apply" element={<ApplyJob />} />
          <Route path="/apply/:id" element={<ApplyJob />} />
          <Route path="/about" element={<About initialSection="about" />} />
          <Route path="/about/overview" element={<About initialSection="overview" />} />
          <Route path="/about/experience" element={<About initialSection="experience" />} />
          <Route path="/about/skills" element={<About initialSection="skills" />} />
          <Route path="/about/projects" element={<About initialSection="projects" />} />
          <Route path="/about/services" element={<About initialSection="services" />} />
          <Route path="/about/jobs" element={<About initialSection="jobs" />} />
          <Route path="/about/prompts" element={<About initialSection="prompts" />} />
          <Route path="/about/contact" element={<About initialSection="contact" />} />
          <Route path="/about/create-profile" element={<About initialSection="create-profile" />} />
          <Route path="/how-it-works" element={<HowItWorks />} />
          <Route path="/services" element={<About initialSection="services" />} />
          <Route path="/contact" element={<Contact />} />
          <Route path="/companies" element={<Companies />} />
          <Route path="/companies/:companyId" element={<CompanyCommunity />} />
          <Route path="/find-jobs" element={<ExploreJobs />} />
          <Route path="/company" element={<Companies />} />

          <Route path="/signup" element={<Register />} />
          <Route path="/sign-up" element={<Register />} />

          {/* ========================================== */}
          {/* 2. AUTHENTICATION & ONBOARDING ROUTES      */}
          {/* ========================================== */}
          <Route path="/login" element={<GuestOnlyRoute><Login /></GuestOnlyRoute>} />
          <Route path="/forgot-password" element={<GuestOnlyRoute><ForgotPassword /></GuestOnlyRoute>} />
          <Route path="/verify-reset-otp" element={<GuestOnlyRoute><VerifyResetOtp /></GuestOnlyRoute>} />
          <Route path="/reset-password" element={<GuestOnlyRoute><ResetPassword /></GuestOnlyRoute>} />
          <Route path="/register" element={<Register />} />
          <Route path="/verify-otp" element={<OtpVerification />} />

          <Route path="/role-selection" element={<ProtectedRoute allowUnassigned><RoleSelection /></ProtectedRoute>} />
          <Route path="/select-role" element={<ProtectedRoute allowUnassigned><RoleSelection /></ProtectedRoute>} />

          <Route path="/auth/google/callback" element={<GoogleCallback />} />
          <Route path="/auth/callback" element={<GoogleCallback />} />

          {/* ========================================== */}
          {/* 3. JOB SEEKER / EMPLOYEE PROTECTED ROUTES  */}
          {/* ========================================== */}

          {/* Employee routes */}
          <Route
            path="/employee-info"
            element={
              <ProtectedRoute allowedRoles={["employer", "company", "recruiter"]}>
                <CompanyInfo />
              </ProtectedRoute>
            }
          />
          <Route
            path="/employer-info"
            element={
              <ProtectedRoute allowedRoles={["employer", "company", "recruiter"]}>
                <CompanyInfo />
              </ProtectedRoute>
            }
          />
          <Route path="/employer/onboarding" element={<ProtectedRoute allowedRoles={["employer", "company", "recruiter"]}><CompanyInfo /></ProtectedRoute>} />
          <Route path="/onboarding/employer" element={<ProtectedRoute allowedRoles={["employer", "company", "recruiter"]}><CompanyInfo /></ProtectedRoute>} />
          <Route
            path="/employee-profile-completion"
            element={
              <ProtectedRoute allowedRoles={["employer", "company", "recruiter"]}>
                <EmployerProfile />
              </ProtectedRoute>
            }
          />

          {/* Seeker routes */}
          {/* Legacy Personal Information URLs now continue through the CV step. */}
          <Route path="/personal-info" element={<Navigate to="/seeker/personal-info" replace />} />
          <Route path="/personalInfo" element={<Navigate to="/seeker/personal-info" replace />} />
          <Route path="/seeker/personal-info" element={<ProtectedRoute allowedRoles={["job_seeker", "seeker", "jobseeker", "user", "employee"]}><Profile onContinue={continueFromProfile} /></ProtectedRoute>} />
          <Route path="/ai-career-matches" element={<ProtectedRoute allowedRoles={["job_seeker", "seeker", "jobseeker", "user", "employee"]}><AICareerMatches /></ProtectedRoute>} />
          <Route path="/ai-matching" element={<ProtectedRoute allowedRoles={["job_seeker", "seeker", "jobseeker", "user", "employee"]}><AICareerMatches /></ProtectedRoute>} />
          <Route
            path="/upload-cv"
            element={
              <ProtectedRoute allowedRoles={["job_seeker", "seeker", "jobseeker", "user", "employee"]}>
                <CvUploadScreen />
              </ProtectedRoute>
            }
          />
          <Route
            path="/cv-upload"
            element={
              <ProtectedRoute allowedRoles={["job_seeker", "seeker", "jobseeker", "user", "employee"]}>
                <CvUploadScreen />
              </ProtectedRoute>
            }
          />
          <Route path="/seeker/upload-cv" element={<Navigate to="/seeker/cv-upload" replace />} />
          <Route path="/seeker/cv-upload" element={<ProtectedRoute allowedRoles={["job_seeker", "seeker", "jobseeker", "user", "employee"]}><CvUploadScreen /></ProtectedRoute>} />
          <Route path="/onboarding/seeker" element={<ProtectedRoute allowedRoles={["job_seeker", "seeker", "jobseeker", "user", "employee"]}><CvUploadScreen /></ProtectedRoute>} />
          <Route
            path="/cv-builder"
            element={
              <ProtectedRoute allowedRoles={["job_seeker", "seeker", "jobseeker", "user", "employee"]}>
                <CvUploader />
              </ProtectedRoute>
            }
          />
          <Route
            path="/update-cv"
            element={
              <ProtectedRoute allowedRoles={["job_seeker", "seeker", "jobseeker", "user", "employee"]}>
                <UpdateCV />
              </ProtectedRoute>
            }
          />
          <Route
            path="/seeker-dashboard"
            element={
              <ProtectedRoute allowedRoles={["job_seeker", "seeker", "jobseeker", "user", "employee"]}>
                <JobSeekerDashboard />
              </ProtectedRoute>
            }
          />
          <Route
            path="/seeker/dashboard"
            element={
              <ProtectedRoute allowedRoles={["job_seeker", "seeker", "jobseeker", "user", "employee"]}>
                <JobSeekerDashboard />
              </ProtectedRoute>
            }
          />
          <Route path="/ai-matches" element={<ProtectedRoute allowedRoles={["job_seeker", "seeker", "jobseeker", "user", "employee"]}>{withSeekerSidebar(<SeekerModulePage module="matches" />)}</ProtectedRoute>} />
          <Route path="/saved-jobs" element={<ProtectedRoute allowedRoles={["job_seeker", "seeker", "jobseeker", "user", "employee"]}>{withSeekerSidebar(<SeekerModulePage module="saved" />)}</ProtectedRoute>} />
          <Route path="/notifications" element={<ProtectedRoute allowedRoles={["job_seeker", "seeker", "jobseeker", "user", "employee"]}>{withSeekerSidebar(<SeekerModulePage module="notifications" />)}</ProtectedRoute>} />
          <Route path="/settings" element={<ProtectedRoute allowedRoles={["job_seeker", "seeker", "jobseeker", "user", "employee"]}>{withSeekerSidebar(<SeekerModulePage module="settings" />)}</ProtectedRoute>} />
          <Route
            path="/seekerDashboard"
            element={
              <ProtectedRoute allowedRoles={["job_seeker", "seeker", "jobseeker", "user", "employee"]}>
                <JobSeekerDashboard />
              </ProtectedRoute>
            }
          />
          <Route
            path="/dashboard"
            element={
              <ProtectedRoute allowedRoles={["job_seeker", "seeker", "jobseeker", "user", "employee"]}>
                <JobSeekerDashboard />
              </ProtectedRoute>
            }
          />
          <Route path="/resume" element={<ProtectedRoute allowedRoles={["job_seeker", "seeker", "jobseeker", "user", "employee"]}>{withSeekerSidebar(<MyResume />)}</ProtectedRoute>} />
          <Route path="/resume/preview" element={<ProtectedRoute allowedRoles={["job_seeker", "seeker", "jobseeker", "user", "employee"]}>{withSeekerSidebar(<ResumePreview />)}</ProtectedRoute>} />
          <Route path="/profile/me" element={<ProtectedRoute allowedRoles={["job_seeker", "seeker", "jobseeker", "user", "employee"]}>{withSeekerSidebar(<MyProfile />)}</ProtectedRoute>} />
          <Route path="/profile/create" element={<ProtectedRoute allowedRoles={["job_seeker", "seeker", "jobseeker", "user", "employee"]}>{withSeekerSidebar(<About initialSection="create-profile" />)}</ProtectedRoute>} />
          <Route path="/profile/portfolio" element={<ProtectedRoute allowedRoles={["job_seeker", "seeker", "jobseeker", "user", "employee"]}>{withSeekerSidebar(<About initialSection="about" />)}</ProtectedRoute>} />
          <Route path="/profile/edit" element={<ProtectedRoute allowedRoles={["job_seeker", "seeker", "jobseeker", "user", "employee"]}>{withSeekerSidebar(<EditProfile />)}</ProtectedRoute>} />
          <Route path="/profile/certificates/:id" element={<ProtectedRoute allowedRoles={["job_seeker", "seeker", "jobseeker", "user", "employee"]}>{withSeekerSidebar(<CertificatePreview />)}</ProtectedRoute>} />
          <Route path="/applications" element={<ProtectedRoute allowedRoles={["job_seeker", "seeker", "jobseeker", "user", "employee"]}>{withSeekerSidebar(<MyApplications />)}</ProtectedRoute>} />
          <Route path="/my-applications" element={<ProtectedRoute allowedRoles={["job_seeker", "seeker", "jobseeker", "user", "employee"]}>{withSeekerSidebar(<MyApplications />)}</ProtectedRoute>} />
          <Route path="/applications/:id/review" element={<ProtectedRoute allowedRoles={["job_seeker", "seeker", "jobseeker", "user", "employee"]}><ApplicationSubmit /></ProtectedRoute>} />
          <Route path="/applications/:id" element={<ProtectedRoute allowedRoles={["job_seeker", "seeker", "jobseeker", "user", "employee"]}><ApplicationDetails /></ProtectedRoute>} />
          <Route path="/interviews/:id" element={<ProtectedRoute allowedRoles={["job_seeker", "seeker", "jobseeker", "user", "employee"]}>{withSeekerSidebar(<InterviewDetails />)}</ProtectedRoute>} />
          <Route
            path="/match-results"
            element={
              <ProtectedRoute allowedRoles={["job_seeker", "seeker", "jobseeker", "user", "employee"]}>
                <MatchResults />
              </ProtectedRoute>
            }
          />
          <Route
            path="/match-score-details"
            element={
              <ProtectedRoute allowedRoles={["job_seeker", "seeker", "jobseeker", "user", "employee"]}>
                <MatchResults />
              </ProtectedRoute>
            }
          />
          <Route
            path="/career-path"
            element={
              <ProtectedRoute allowedRoles={["job_seeker", "seeker", "jobseeker", "user", "employee"]}>
                <MatchResults />
              </ProtectedRoute>
            }
          />
          <Route path="/CvAnalysis" element={<ProtectedRoute allowedRoles={["job_seeker", "seeker", "jobseeker", "user", "employee"]}><CvAnalysis /></ProtectedRoute>} />
          <Route path="/cv-analysis" element={<ProtectedRoute allowedRoles={["job_seeker", "seeker", "jobseeker", "user", "employee"]}><CvAnalysis /></ProtectedRoute>} />
          <Route path="/cv-extraction" element={<ProtectedRoute allowedRoles={["job_seeker", "seeker", "jobseeker", "user", "employee"]}><CvAnalysis /></ProtectedRoute>} />
          <Route
            path="/seeker-docs"
            element={
              <ProtectedRoute allowedRoles={["job_seeker", "seeker", "jobseeker", "user", "employee"]}>
                <SeekerDocumentation />
              </ProtectedRoute>
            }
          />

          {/* ========================================== */}
          {/* 4. EMPLOYER PROTECTED ROUTES               */}
          {/* ========================================== */}
          <Route
            path="/employer/dashboard/overview"
            element={
              <ProtectedRoute allowedRoles={["employer", "company", "recruiter"]}>
                <DashboardOverview />
              </ProtectedRoute>
            }
          />
          <Route
            path="/employer-dashboard"
            element={
              <ProtectedRoute allowedRoles={["employer", "company", "recruiter"]}>
                <EmployerWorkspace />
              </ProtectedRoute>
            }
          />
          <Route
            path="/employer/dashboard"
            element={
              <ProtectedRoute allowedRoles={["employer", "company", "recruiter"]}>
                <EmployerWorkspace />
              </ProtectedRoute>
            }
          />
          <Route
            path="/employer/company-profile"
            element={
              <ProtectedRoute allowedRoles={["employer", "company", "recruiter"]}>
                <EmployerWorkspace />
              </ProtectedRoute>
            }
          />
          <Route
            path="/employer/reviews"
            element={
              <ProtectedRoute allowedRoles={["employer", "company", "recruiter"]}>
                <EmployerWorkspace />
              </ProtectedRoute>
            }
          />
          <Route
            path="/employer/ai-matching"
            element={
              <ProtectedRoute allowedRoles={["employer", "company", "recruiter"]}>
                <EmployerWorkspace />
              </ProtectedRoute>
            }
          />
          <Route path="/seeker/profile" element={<ProtectedRoute allowedRoles={["job_seeker"]}>{withSeekerSidebar(<MyProfile />)}</ProtectedRoute>} />
          <Route
            path="/employer/candidates"
            element={
              <ProtectedRoute allowedRoles={["employer", "company", "recruiter"]}>
                <EmployerWorkspace />
              </ProtectedRoute>
            }
          />
          <Route
            path="/employer/jobs"
            element={
              <ProtectedRoute allowedRoles={["employer", "company", "recruiter"]}>
                <EmployerWorkspace />
              </ProtectedRoute>
            }
          />
          <Route
            path="/employer/jobs/:id"
            element={
              <ProtectedRoute allowedRoles={["employer", "company", "recruiter"]}>
                <EmployerWorkspace />
              </ProtectedRoute>
            }
          />
          <Route
            path="/employer/applications"
            element={
              <ProtectedRoute allowedRoles={["employer", "company", "recruiter"]}>
                <EmployerWorkspace />
              </ProtectedRoute>
            }
          />
          <Route
            path="/employer/messages"
            element={
              <ProtectedRoute allowedRoles={["employer", "company", "recruiter"]}>
                <EmployerWorkspace />
              </ProtectedRoute>
            }
          />
          <Route
            path="/employer/post-job"
            element={
              <ProtectedRoute allowedRoles={["employer", "company", "recruiter"]}>
                <EmployerWorkspace standalonePostJob />
              </ProtectedRoute>
            }
          />
          <Route
            path="/employer/jobs/new"
            element={
              <ProtectedRoute allowedRoles={["employer", "company", "recruiter"]}>
                <EmployerWorkspace standalonePostJob />
              </ProtectedRoute>
            }
          />
          <Route
            path="/employer/jobs/:id/applicants"
            element={
              <ProtectedRoute allowedRoles={["employer", "company", "recruiter"]}>
                <EmployerWorkspace />
              </ProtectedRoute>
            }
          />
          <Route
            path="/employer-profile"
            element={
              <ProtectedRoute allowedRoles={["employer", "company", "recruiter"]}>
                <Profile onContinue={continueFromProfile} />
              </ProtectedRoute>
            }
          />
          <Route
            path="/employer-cv-check"
            element={
              <ProtectedRoute allowedRoles={["employer", "company", "recruiter"]}>
                <CvCheck />
              </ProtectedRoute>
            }
          />

          {/* ========================================== */}
          {/* 5. ADMIN PROTECTED ROUTES                  */}
          {/* ========================================== */}
          <Route path="/admin" element={<AdminAccessRoute><Navigate to="/admin/dashboard" replace /></AdminAccessRoute>} />
          <Route path="/admin/dashboard" element={<AdminAccessRoute><AdminDashboard /></AdminAccessRoute>} />
          <Route path="/admin/users" element={<AdminAccessRoute><AdminDashboard /></AdminAccessRoute>} />
          <Route path="/admin/employers" element={<AdminAccessRoute><AdminDashboard /></AdminAccessRoute>} />
          <Route path="/admin/jobs" element={<AdminAccessRoute><AdminDashboard /></AdminAccessRoute>} />
          <Route path="/admin/applications" element={<AdminAccessRoute><AdminDashboard /></AdminAccessRoute>} />
          <Route path="/admin/ai-matching" element={<AdminAccessRoute><AdminDashboard /></AdminAccessRoute>} />
          <Route path="/admin/analytics" element={<AdminAccessRoute><AdminDashboard /></AdminAccessRoute>} />
          <Route path="/admin/activity-log" element={<AdminAccessRoute><AdminDashboard /></AdminAccessRoute>} />
          <Route path="/admin/reports" element={<AdminAccessRoute><AdminDashboard /></AdminAccessRoute>} />
          <Route path="/admin/messages" element={<AdminAccessRoute><AdminDashboard /></AdminAccessRoute>} />
          <Route path="/admin/notifications" element={<AdminAccessRoute><AdminDashboard /></AdminAccessRoute>} />
          <Route path="/admin/settings" element={<AdminAccessRoute><AdminDashboard /></AdminAccessRoute>} />
          <Route path="/admin-dashboard" element={<AdminAccessRoute><Navigate to="/admin/dashboard" replace /></AdminAccessRoute>} />
          <Route path="/admin/desk" element={<AdminAccessRoute><Navigate to="/admin/dashboard" replace /></AdminAccessRoute>} />
          <Route
            path="/admin-approval"
            element={
              <AdminAccessRoute>
                <Navigate to="/admin/jobs?status=pending" replace />
              </AdminAccessRoute>
            }
          />

          {/* ========================================== */}
          {/* 6. SHARED PROTECTED ROUTES                 */}
          {/* ========================================== */}
          <Route
            path="/profile"
            element={
              <ProtectedRoute allowedRoles={["job_seeker", "seeker", "jobseeker", "employer", "admin", "user", "employee"]}>
                {withSeekerSidebar(<MyProfile />)}
              </ProtectedRoute>
            }
          />
          <Route
            path="/profile-completion"
            element={
              <ProtectedRoute allowedRoles={["job_seeker", "seeker", "jobseeker", "user", "employee"]}>
                <Profile />
              </ProtectedRoute>
            }
          />
          <Route
            path="/chat/:conversationId"
            element={
              <ProtectedRoute allowedRoles={["job_seeker", "seeker", "jobseeker", "employer", "admin", "user", "employee"]}>
                {withSeekerSidebar(<Communication />)}
              </ProtectedRoute>
            }
          />
          <Route
            path="/chat"
            element={
              <ProtectedRoute allowedRoles={["job_seeker", "seeker", "jobseeker", "employer", "admin", "user", "employee"]}>
                {withSeekerSidebar(<Communication />)}
              </ProtectedRoute>
            }
          />

          {/* ========================================== */}
          {/* 7. FALLBACK / 404                          */}
          {/* ========================================== */}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
      {showPublicChrome && <Footer />}
    </div>
  );
}

function App() {
  return (
    <AuthProvider>
      <LanguageProvider>
        <Router>
          <AppLayout />
        </Router>
      </LanguageProvider>
    </AuthProvider>
  );
}

export default App;