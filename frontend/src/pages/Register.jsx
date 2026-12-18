import { useEffect, useRef, useState } from 'react';
import { useNavigate, Link, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { useToast } from '../hooks/useToast.js';
import { scrollToFeedback } from '../utils/scrollHelper.js';
import { clearUserWorkspace } from '../utils/authSession';
import GoogleAuthButton from '../components/GoogleAuthButton';
import { Lock, ArrowRight, Eye, EyeOff, User, Briefcase } from 'lucide-react';
import EmailInputWithDomains from '../components/EmailInputWithDomains';
import logoImage from './images/logo1.png';
import registrationImage from './images/images (3).jpg';

const Register = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { t } = useLanguage();
  const { setSession, logout } = useAuth();
  const { showSuccess, showError, showInfo } = useToast();
  const [isSmartRedirect] = useState(() => location.state?.smartRedirect === true);
  const [highlightedPrefill, setHighlightedPrefill] = useState(() => ({
    email: Boolean(location.state?.smartRedirect && location.state?.prefillEmail),
    password: Boolean(location.state?.smartRedirect && location.state?.prefillPassword),
  }));
  const fullNameInputRef = useRef(null);
  const prefillEmail = location.state?.prefillEmail || location.state?.email || '';
  const prefillPassword = location.state?.prefillPassword || '';

  // Role selection is handled by its own route after email verification.
  const step = 1;

  // Form State (Phone Number Removed)
  const [formData, setFormData] = useState({
    fullName: '',
    email: prefillEmail,
    password: prefillPassword,
    confirmPassword: prefillPassword,
    role: '' // 'jobseeker' or 'employer'
  });

  useEffect(() => {
    if (location.state?.prefillEmail || location.state?.prefillPassword) {
      fullNameInputRef.current?.focus();
    }
  }, []);

  useEffect(() => {
    const timeout = window.setTimeout(() => setHighlightedPrefill({ email: false, password: false }), 2000);
    return () => window.clearTimeout(timeout);
  }, []);

  useEffect(() => {
    const state = location.state;
    if (!state || (!Object.prototype.hasOwnProperty.call(state, 'prefillEmail')
      && !Object.prototype.hasOwnProperty.call(state, 'prefillPassword')
      && !Object.prototype.hasOwnProperty.call(state, 'smartRedirect'))) return;

    const remainingState = Object.fromEntries(
      Object.entries(state).filter(([key]) => !['prefillEmail', 'prefillPassword', 'smartRedirect'].includes(key)),
    );
    navigate({
      pathname: location.pathname,
      search: location.search,
      hash: location.hash,
    }, {
      replace: true,
      state: Object.keys(remainingState).length ? remainingState : null,
    });
  }, [location.hash, location.pathname, location.search, location.state, navigate]);

  // UI States
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [errors, setErrors] = useState({});
  const [isLoading, setIsLoading] = useState(false);
  const [apiError, setApiError] = useState('');
  const [emailSuggestion, setEmailSuggestion] = useState('');

  const API_URL = import.meta.env.VITE_BACKEND_URL || '/api';

  // Input Handlers
  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
    if (name === 'email') {
      const [localPart, domain] = value.trim().toLowerCase().split('@');
      const fixes = { 'gamil.com': 'gmail.com', 'gmial.com': 'gmail.com', 'gmail.con': 'gmail.com', 'gmail.co': 'gmail.com', 'yaho.com': 'yahoo.com', 'outlok.com': 'outlook.com' };
      setEmailSuggestion(localPart && fixes[domain] ? t('Did you mean {email}?', { email: `${localPart}@${fixes[domain]}` }) : '');
    }
    if (errors[name]) setErrors((prev) => ({ ...prev, [name]: null }));
    if (apiError) setApiError('');
  };

  // Form Validation
  const validateForm = () => {
    const newErrors = {};
    const nameRegex = /^[\p{L}\s]{3,60}$/u;
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    const passwordRegex = /^(?=.*[A-Za-z])(?=.*\d)(?=.*[!@#$%^&*()_+\-=\x5B\x5D{};':"\\|,.<>/?]).{6,32}$/;
    const disposableDomains = new Set(['mailinator.com', '10minutemail.com', 'tempmail.com', 'guerrillamail.com', 'yopmail.com', 'trashmail.com', 'sharklasers.com', 'getairmail.com', 'dispostable.com', 'throwawaymail.com', 'mytemp.email', 'temp-mail.org']);
    const email = formData.email.trim().toLowerCase();
    const domain = email.split('@')[1];

    if (!nameRegex.test(formData.fullName.trim())) {
      newErrors.fullName = t('Full name must contain letters and spaces only, between 3 and 60 characters.');
    }

    if (!emailRegex.test(email)) {
      newErrors.email = t('Please provide a valid email address.');
    } else if (disposableDomains.has(domain)) {
      newErrors.email = t('Temporary or disposable email addresses are not allowed.');
    }

    if (!passwordRegex.test(formData.password)) {
      newErrors.password = t('Password must be 6-32 characters and include a letter, number, and special character.');
    }

    if (!formData.confirmPassword) {
      newErrors.confirmPassword = t('Please confirm your password');
    } else if (formData.password !== formData.confirmPassword) {
      newErrors.confirmPassword = t('Passwords do not match');
    }

    setErrors(newErrors);
    if (Object.keys(newErrors).length) {
      showError(t('Please correct the highlighted fields.'));
      scrollToFeedback('error');
    }
    return Object.keys(newErrors).length === 0;
  };

  // Create the account and verify its email before role selection.
  const handleSubmitStep1 = async (e) => {
    e.preventDefault();
    if (!validateForm()) return;

    setApiError('');
    setIsLoading(true);

    try {
      const signupPayload = JSON.stringify({
        fullName: formData.fullName.trim(),
        email: formData.email.trim().toLowerCase(),
        password: formData.password,
        role: formData.role || 'job_seeker',
      });
      const configuredSignupUrl = `${API_URL.replace(/\/$/, '')}/auth/register`;
      let response;
      try {
        response = await fetch(configuredSignupUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: signupPayload,
        });
      } catch (requestError) {
        if (configuredSignupUrl === '/api/auth/register') throw requestError;
        response = await fetch('/api/auth/register', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: signupPayload,
        });
      }
      const responseText = await response.text();
      let data = {};
      try {
        data = responseText ? JSON.parse(responseText) : {};
      } catch {
        data = { message: responseText };
      }

      if (!response.ok) {
        const fieldErrors = data.errors || {};
        if (Object.keys(fieldErrors).length > 0) {
          setErrors((currentErrors) => ({ ...currentErrors, ...fieldErrors }));
        }
        if (data.code === 'EMAIL_ALREADY_REGISTERED') {
          showInfo(t(data.message || 'You are already registered with this email. Please log in to continue.'));
          navigate('/login', {
            state: {
              prefillEmail: formData.email.trim().toLowerCase(),
              prefillPassword: formData.password,
              smartRedirect: true,
            },
          });
          return;
        }
        if (response.status === 409 && data.isAlreadyVerified) {
          showInfo(t('You are already registered with this email. Please log in to continue.'));
          navigate('/login', {
            state: {
              prefillEmail: formData.email.trim().toLowerCase(),
              prefillPassword: formData.password,
              smartRedirect: true,
            },
          });
          return;
        }
        throw new Error(t(Object.values(fieldErrors)[0] || data.message || data.error || `Unable to create your account (HTTP ${response.status}).`));
      }

      if (!data.success) throw new Error(t(data.message || data.error || 'Unable to create your account.'));
      const email = formData.email.trim().toLowerCase();
      logout();
      clearUserWorkspace();
      localStorage.setItem('pending_email', email);
      navigate('/verify-otp', {
        replace: true,
        state: {
          email,
          purpose: 'registration',
        },
      });
      showSuccess(t('Account created. Enter the verification code sent to your email.'));
    } catch (error) {
      console.error('Registration Error:', error);
      const isNetworkError = error instanceof TypeError && /fetch|network|failed/i.test(error.message || '');
      const message = isNetworkError
        ? 'Unable to reach the signup service. Please make sure the backend is running and try again.'
        : (error.message || 'Unable to create your account. Please try again.');
      setApiError(t(message));
      showError(t(message));
      scrollToFeedback('error');
    } finally {
      setIsLoading(false);
    }
  };

  // Save the role and continue to the next onboarding screen.
  const handleSelectRole = async (selectedRole) => {
    setFormData((prev) => ({ ...prev, role: selectedRole }));
    setIsLoading(true);
    setApiError('');

    try {
      const normalizedRole = selectedRole === 'jobseeker' ? 'job_seeker' : selectedRole;
      const currentUser = JSON.parse(localStorage.getItem('user') || 'null');
      if (!currentUser?.id) throw new Error('Your new account session is missing. Please sign up again.');
      const roleResponse = await fetch(`${API_URL.replace(/\/$/, '')}/auth/select-role`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId: currentUser.id,
          role: normalizedRole,
        }),
      });
      const roleData = await roleResponse.json().catch(() => ({}));
      if (!roleResponse.ok || !roleData.user || !roleData.token) throw new Error(roleData.message || 'Unable to save role');

      const roleUser = {
        ...roleData.user,
        userType: normalizedRole,
        is_verified: true,
        isEmailVerified: true,
        onboardingRoleSelected: true,
        onboardingCvUploaded: false,
        onboardingProfileCompleted: false,
      };
      setSession({ token: roleData.token, user: roleUser });
      setFormData((prev) => ({ ...prev, role: normalizedRole }));
      navigate(roleData.redirect_to || (normalizedRole === 'employer' ? '/employer/onboarding' : '/seeker/cv-upload'), { replace: true });
    } catch (err) {
      console.error('Registration error:', err);
      setApiError(t(err.message || 'Unable to create your account. Please try again.'));
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="auth-page-typography min-h-screen w-full bg-brand-soft bg-[radial-gradient(#d0e5f5_1px,transparent_1px)] bg-size-[16px_16px] flex flex-col items-center justify-center gap-8 p-3 sm:p-4 md:p-6 lg:p-8 font-sans overflow-x-hidden">
      <div className={`w-full max-w-4xl grid grid-cols-1 md:grid-cols-12 rounded-2xl sm:rounded-3xl overflow-hidden shadow-2xl bg-white border border-slate-300 ${isSmartRedirect ? 'smart-redirect-enter' : ''}`}>

        {/* LEFT SIDE: Info Section */}
        <div className="md:col-span-5 auth-brand-gradient p-6 sm:p-8 flex flex-col justify-between relative overflow-hidden">
          <div className="flex items-center justify-between z-10">
            <div className="flex items-center gap-2.5">
              <img src={logoImage} alt="AI Job Matching" className="w-12 h-12 sm:w-14 sm:h-14 rounded-full border-2 border-white/80 object-cover object-left shadow-md shrink-0" />
              <div>
                <h3 className="text-white text-xs sm:text-sm lg:text-base font-black italic leading-none tracking-tight whitespace-nowrap">
                  JOB MATCHING
                </h3>
                <p className="mt-0.5 text-[9px] sm:text-[10px] md:text-xs font-bold italic  tracking-widest text-white/80 whitespace-nowrap">Smart Career Platform</p>
              </div>
            </div>
          </div>

          <div className="mt-10 mb-6 sm:mt-12 sm:mb-8 z-10">
            <h1 className="text-xl sm:text-2xl md:text-3xl font-extrabold text-white tracking-tight leading-snug mb-3">
              {step === 1 && <>{t('Welcome to')} <br /><span className="text-white/80">{t('AI Job Matching Platform')}</span></>}
              {step === 2 && <>{t('Choose Role')} <br /><span className="text-white/80">{t('Tailored Experience')}</span></>}
            </h1>
            <p className="text-slate-300 text-xs sm:text-sm leading-relaxed">
              {step === 1
                ? t('Create an account to get started with skill-based job matching.')
                  : t('Our AI platform matches top talents with top companies automatically using dynamic CV parsing.')}
            </p>
          </div>
          <img src={registrationImage} alt="Colleagues collaborating in a workplace" className="z-10 mt-6 min-h-[420px] w-full flex-1 rounded-xl object-cover object-center" />
        </div>

        {/* RIGHT SIDE: Dynamic Form */}
        <div className="md:col-span-7 bg-white p-6 sm:p-8 md:p-10 lg:p-12 flex flex-col justify-center relative min-h-full">
          {/* STEP 1: Registration Credentials Form */}
          {step === 1 && (
            <>
              <div className="mb-6 sm:mb-8">
                <h2 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight">{t('Sign Up')}</h2>
                <p className="text-xs sm:text-sm font-semibold text-slate-500 mt-1">{t('Enter your credentials to get started')}</p>
              </div>

              <form onSubmit={handleSubmitStep1} noValidate className="space-y-4 sm:space-y-5">
                {/* FULL NAME */}
                <div>
                  <label className="block text-sm sm:text-base font-extrabold text-slate-700 mb-1.5">
                    {t('Full name')}
                  </label>
                  <div className="relative group flex items-center">
                    <User className="w-5 h-5 text-slate-400 group-focus-within:text-blue-600 absolute left-4 top-1/2 -translate-y-1/2 transition-colors pointer-events-none" />
                    <input
                      type="text"
                      name="fullName"
                      ref={fullNameInputRef}
                      value={formData.fullName}
                      onChange={handleChange}
                      spellCheck={false}
                      placeholder={t('e.g. John Doe')}
                      className={`w-full text-base sm:text-lg pl-12 pr-4 py-5 rounded-xl border bg-slate-100 text-slate-900 font-semibold placeholder:text-slate-400 focus:outline-none focus:border-blue-600 focus:bg-white focus:ring-4 focus:ring-blue-500/10 transition-all ${errors.fullName ? 'border-red-500 bg-red-50/20' : 'border-slate-300 hover:border-slate-400'
                        }`}
                    />
                  </div>
                  {errors.fullName && <p className="text-xs font-bold text-red-600 mt-1">{t(errors.fullName)}</p>}
                </div>

                {/* EMAIL */}
                <div>
                  <label className="block text-sm sm:text-base font-extrabold text-slate-700 mb-1.5">
                    {t('Email')}
                  </label>
                  <EmailInputWithDomains
                    value={formData.email}
                    onChange={(value) => handleChange({ target: { name: 'email', value } })}
                    error={t(errors.email)}
                    suggestion={emailSuggestion}
                    inputClassName={`w-full text-base sm:text-lg pl-12 pr-4 py-5 rounded-xl border bg-slate-100 text-slate-900 font-semibold placeholder:text-slate-400 focus:outline-none focus:border-blue-600 focus:bg-white focus:ring-4 focus:ring-blue-500/10 transition-all ${highlightedPrefill.email ? 'ring-2 ring-sky-400 bg-sky-50/40 duration-700' : ''}`}
                  />
                </div>

                {/* PASSWORD */}
                <div>
                  <label className="block text-sm sm:text-base font-extrabold text-slate-700 mb-1.5">
                    {t('Password')}
                  </label>
                  <div className="relative group flex items-center">
                    <Lock className="w-5 h-5 text-slate-400 group-focus-within:text-blue-600 absolute left-4 top-1/2 -translate-y-1/2 transition-colors pointer-events-none" />
                    <input
                      type={showPassword ? 'text' : 'password'}
                      name="password"
                      value={formData.password}
                      onChange={handleChange}
                      spellCheck={false}
                      placeholder={t('At least 6 characters')}
                      className={`signup-password-input w-full text-base sm:text-lg pl-12 pr-12 py-5 rounded-xl border bg-slate-100 text-slate-900 font-semibold placeholder:text-slate-400 focus:outline-none focus:border-blue-600 focus:bg-white focus:ring-4 focus:ring-blue-500/10 transition-all ${highlightedPrefill.password ? 'ring-2 ring-sky-400 bg-sky-50/40 duration-700' : ''} ${errors.password ? 'border-red-500 bg-red-50/20' : 'border-slate-300 hover:border-slate-400'
                        }`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      aria-label={t(showPassword ? 'Hide password' : 'Show password')}
                      className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 transition cursor-pointer p-1"
                    >
                      {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                    </button>
                  </div>
                  {errors.password && <p className="text-xs font-bold text-red-600 mt-1">{t(errors.password)}</p>}
                </div>

                {/* CONFIRM PASSWORD */}
                <div>
                  <label className="block text-sm sm:text-base font-extrabold text-slate-700 mb-1.5">
                    {t('Confirm password')}
                  </label>
                  <div className="relative group flex items-center">
                    <Lock className="w-5 h-5 text-slate-400 group-focus-within:text-blue-600 absolute left-4 top-1/2 -translate-y-1/2 transition-colors pointer-events-none" />
                    <input
                      type={showConfirmPassword ? 'text' : 'password'}
                      name="confirmPassword"
                      value={formData.confirmPassword}
                      onChange={handleChange}
                      spellCheck={false}
                      placeholder={t('Repeat password')}
                      className={`signup-password-input w-full text-base sm:text-lg pl-12 pr-12 py-5 rounded-xl border bg-slate-100 text-slate-900 font-semibold placeholder:text-slate-400 focus:outline-none focus:border-blue-600 focus:bg-white focus:ring-4 focus:ring-blue-500/10 transition-all ${highlightedPrefill.password ? 'ring-2 ring-sky-400 bg-sky-50/40 duration-700' : ''} ${errors.confirmPassword ? 'border-red-500 bg-red-50/20' : 'border-slate-300 hover:border-slate-400'
                        }`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                      aria-label={t(showConfirmPassword ? 'Hide password' : 'Show password')}
                      className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 transition cursor-pointer p-1"
                    >
                      {showConfirmPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                    </button>
                  </div>
                  {errors.confirmPassword && <p className="text-xs font-bold text-red-600 mt-1">{t(errors.confirmPassword)}</p>}
                </div>

                {/* PRIMARY SUBMIT BUTTON */}
                <button
                  type="submit"
                  disabled={isLoading}
                  className="w-full py-3.5 sm:py-4 px-6 brand-gradient hover:opacity-90 text-white rounded-xl font-extrabold text-xs sm:text-sm  tracking-wider flex items-center justify-center gap-3 transition-all duration-200 shadow-lg shadow-[#56a2d8]/25 active:scale-[0.98] cursor-pointer mt-6 disabled:opacity-70 disabled:cursor-not-allowed"
                >
                  {isLoading ? (
                    <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  ) : (
                    <>
                      <span>{t('Continue')}</span>
                      <ArrowRight className="w-5 h-5" />
                    </>
                  )}
                </button>
              </form>

              {/* SOCIAL BUTTONS */}
              <div className="mt-8 border-t border-slate-200 pt-6">
                <div className="mb-5 flex items-center justify-center gap-3">
                  <div className="w-full border-t border-slate-200" />
                  <span className="shrink-0 text-sm font-bold  tracking-widest text-slate-500">{t('OR')}</span>
                  <div className="w-full border-t border-slate-200" />
                </div>
                <div className="flex flex-col gap-3">
                  <GoogleAuthButton label={t('Continue with Google')} />
                </div>
              </div>

            </>
          )}

          {/* STEP 2: Role Selection */}
          {step === 2 && (
            <div className="py-2">
              <h2 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight">{t('Select Account Type')}</h2>
              <p className="text-xs sm:text-sm font-semibold text-slate-500 mt-1 mb-6">
                {t('Tell us how you plan to use SmartRecruit AI')}
              </p>

              <div className="grid sm:grid-cols-2 gap-4 my-6">
                {/* Job Seeker Role */}
                <div
                  role="button"
                  tabIndex={isLoading ? -1 : 0}
                  aria-label={t('Select Job Seeker account')}
                  onClick={() => !isLoading && handleSelectRole('jobseeker')}
                  onKeyDown={(event) => {
                    if (!isLoading && (event.key === 'Enter' || event.key === ' ')) {
                      event.preventDefault();
                      handleSelectRole('jobseeker');
                    }
                  }}
                  className="p-5 rounded-2xl border-2 border-slate-200 hover:border-blue-600 hover:bg-blue-50/30 cursor-pointer transition-all duration-200 group relative flex flex-col justify-between"
                >
                  <div>
                    <div className="w-12 h-12 rounded-xl bg-blue-100 text-blue-600 flex items-center justify-center mb-4 group-hover:scale-110 transition">
                      <User className="w-6 h-6" />
                    </div>
                    <h3 className="font-extrabold text-slate-900 text-base mb-1">{t('Job Seeker')}</h3>
                    <p className="text-xs text-slate-500 font-medium">{t('I want to upload my CV, search for jobs, and get AI career matches.')}</p>
                  </div>
                  <button type="button" disabled={isLoading} onClick={(event) => { event.stopPropagation(); handleSelectRole('jobseeker'); }} className="mt-4 flex items-center text-xs font-extrabold text-blue-600 disabled:opacity-50">
                    <span>{t('Select Job Seeker')}</span>
                    <ArrowRight className="w-4 h-4 ml-1 group-hover:translate-x-1 transition" />
                  </button>
                </div>

                {/* Employer Role */}
                <div
                  role="button"
                  tabIndex={isLoading ? -1 : 0}
                  aria-label={t('Select Employer account')}
                  onClick={() => !isLoading && handleSelectRole('employer')}
                  onKeyDown={(event) => {
                    if (!isLoading && (event.key === 'Enter' || event.key === ' ')) {
                      event.preventDefault();
                      handleSelectRole('employer');
                    }
                  }}
                  className="p-5 rounded-2xl border-2 border-slate-200 hover-brand-border hover:bg-brand-soft cursor-pointer transition-all duration-200 group relative flex flex-col justify-between"
                >
                  <div>
                    <div className="w-12 h-12 rounded-xl bg-brand-soft brand-text flex items-center justify-center mb-4 group-hover:scale-110 transition">
                      <Briefcase className="w-6 h-6" />
                    </div>
                    <h3 className="font-extrabold text-slate-900 text-base mb-1">{t('Employer / Hiring Manager')}</h3>
                    <p className="text-xs text-slate-500 font-medium">{t('I want to post jobs, parse candidate CVs, and hire top tech talent.')}</p>
                  </div>
                  <button type="button" disabled={isLoading} onClick={(event) => { event.stopPropagation(); handleSelectRole('employer'); }} className="mt-4 flex items-center text-xs font-extrabold brand-text disabled:opacity-50">
                    <span>{t('Select Employer')}</span>
                    <ArrowRight className="w-4 h-4 ml-1 group-hover:translate-x-1 transition" />
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* LOGIN LINK */}
          <p className="mt-6 sm:mt-8 text-center text-xs sm:text-sm font-semibold text-slate-600">
            {t('Already have an account?')}{' '}
            <Link to="/login" className="font-extrabold brand-text hover:underline transition">
              {t('Log In')}
            </Link>
          </p>
        </div>

      </div>
    </div>
  );
};
export default Register
