import { useEffect, useRef, useState } from 'react';
import { Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import api from '../services/api';
import { getPendingApplication } from '../utils/applicationFlow';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../hooks/useToast.js';
import { useLanguage } from '../context/LanguageContext';
import { getUserDestination, isAdminUser } from '../utils/authSession';
import { RefreshCw } from 'lucide-react';
import logoImage from '../pages/images/logo1.png';

const OTP_TIMER_SECONDS = 3 * 60;
const getOtpDigits = () => ['', '', '', '', '', ''];

const OtpVerification = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const { setSession, user, isAuthenticated } = useAuth();
  const { showSuccess, showError } = useToast();
  const { t } = useLanguage();

  const email = location.state?.email || searchParams.get('email') || localStorage.getItem('pending_email') || '';
  const userIdFromUrl = searchParams.get('userId') || null;
  const providedRole = location.state?.role || searchParams.get('role') || null;
  const otpPurpose = location.state?.purpose || searchParams.get('purpose') || 'registration';
  const pendingJobId = searchParams.get('jobId') || location.state?.jobId || getPendingApplication()?.jobId || '';
  const deliveryError = location.state?.emailDeliveryError;
  const isAdminSession = isAuthenticated && isAdminUser(user);

  const [otp, setOtp] = useState(getOtpDigits);
  const [loading, setLoading] = useState(false);
  const [otpTimer, setOtpTimer] = useState(OTP_TIMER_SECONDS);
  const otpInputRefs = useRef([]);

  const formatOtpTime = (seconds) => {
    const minutes = Math.floor(seconds / 60).toString().padStart(2, '0');
    const remainingSeconds = (seconds % 60).toString().padStart(2, '0');
    return `${minutes}:${remainingSeconds}`;
  };

  useEffect(() => {
    if (isAdminSession) return;
    otpInputRefs.current[0]?.focus();
  }, [isAdminSession]);

  useEffect(() => {
    if (isAdminSession) return;
    if (email) localStorage.setItem('pending_email', email);
  }, [email, isAdminSession]);

  useEffect(() => {
    if (isAdminSession) return;
    if (!deliveryError) return;
    showError(deliveryError);
    const nextState = { ...(location.state || {}) };
    delete nextState.emailDeliveryError;
    navigate(`${location.pathname}${location.search}${location.hash}`, {
      replace: true,
      state: nextState,
    });
  }, [deliveryError, isAdminSession, location.hash, location.pathname, location.search, location.state, navigate, showError]);

  useEffect(() => {
    if (isAdminSession) return undefined;
    if (otpTimer <= 0) return undefined;
    const timer = window.setInterval(() => {
      setOtpTimer((value) => Math.max(0, value - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isAdminSession, otpTimer]);

  const handleOtpChange = (index, value) => {
    if (!/^\d?$/.test(value)) return;
    const nextOtp = [...otp];
    nextOtp[index] = value;
    setOtp(nextOtp);

    if (value && index < otp.length - 1) {
      otpInputRefs.current[index + 1]?.focus();
    }
  };

  const handleOtpKeyDown = (index, event) => {
    if (event.key === 'Backspace' && !otp[index] && index > 0) {
      otpInputRefs.current[index - 1]?.focus();
    }
  };

  const handleSubmit = async (event) => {
    event.preventDefault();

    const otpCode = otp.join('');
    if (otpCode.length !== 6) {
      showError(t('Please enter the full 6-digit OTP code.'));
      return;
    }
    setLoading(true);

    try {
      const verifyPath = otpPurpose === 'login' ? '/auth/verify-login-otp' : '/auth/verify-otp';
      const verifyPayload = otpPurpose === 'login'
        ? { email, otp_code: otpCode }
        : { email, otp: otpCode, role: providedRole };
      const { data } = await api.post(verifyPath, verifyPayload);
      if (!data.token || !data.user) throw new Error('Authentication response was incomplete.');
      localStorage.removeItem('pending_email');
      const verifiedUser = {
        ...data.user,
        auth_provider: data.user.auth_provider || 'password',
        onboardingRoleSelected: data.user.onboardingRoleSelected ?? false,
        onboardingCvUploaded: data.user.has_cv ?? false,
        onboardingProfileCompleted: data.user.onboardingProfileCompleted ?? false,
      };
      setSession({ token: data.token, user: verifiedUser });

      if (otpPurpose === 'login') {
        navigate(data.onboardingState?.route || verifiedUser.onboardingState?.route || getUserDestination(verifiedUser), { replace: true });
        return;
      }

      const initialDestination = data.onboardingState?.route || data.redirect_to || verifiedUser.onboardingState?.route;
      if (initialDestination && initialDestination !== '/select-role') {
        navigate(initialDestination, { replace: true });
        return;
      }

      const params = new URLSearchParams();
      if (userIdFromUrl) params.set('userId', userIdFromUrl);
      if (pendingJobId) params.set('jobId', pendingJobId);
      navigate(`/select-role${params.toString() ? `?${params.toString()}` : ''}`);
    } catch (err) {
      showError(t(err.response?.data?.message || err.response?.data?.error || err.message || 'Invalid or expired OTP code.'));
    } finally {
      setLoading(false);
    }
  };

  const handleResendOtp = async () => {
    if (otpTimer > 0 || loading) return;
    setLoading(true);
    try {
      const response = await api.post('/auth/resend-otp', { email, purpose: otpPurpose });
      if (!response.data?.success) throw new Error(response.data?.message || 'Unable to resend OTP.');
      setOtpTimer(OTP_TIMER_SECONDS);
      setOtp(getOtpDigits());
      if (response.data.emailDelivered === false) {
        showError(t(response.data.emailError || 'The verification email could not be sent. Please try again later.'));
      } else {
        showSuccess(t('A new verification code was sent to your email.'));
      }
      setTimeout(() => otpInputRefs.current[0]?.focus(), 0);
    } catch (err) {
      showError(t(err.response?.data?.message || err.message || 'Unable to resend OTP.'));
    } finally {
      setLoading(false);
    }
  };

  if (isAdminSession) return <Navigate to="/admin/dashboard" replace />;

  return (
    <div className="min-h-screen w-full bg-[var(--brand-soft)] bg-[radial-gradient(#d0e5f5_1px,transparent_1px)] [background-size:16px_16px] px-3 py-6 font-sans sm:p-8">
      <div className="mx-auto grid w-full max-w-5xl overflow-hidden rounded-2xl border border-slate-300 bg-white shadow-2xl md:grid-cols-12">
        <div className="flex min-h-[520px] flex-col justify-between bg-gradient-to-br from-[var(--brand-primary)] to-[var(--brand-deep)] p-6 sm:p-8 md:col-span-5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2 sm:gap-3">
              <div className="h-10 w-10 shrink-0 overflow-hidden rounded-full border border-sky-200 bg-white shadow-sm ring-2 ring-sky-100 sm:h-12 sm:w-12">
                <img src={logoImage} alt="AI Job Matching" className="h-full w-full object-cover" />
              </div>
              <div className="min-w-0">
                <h3 className="whitespace-nowrap text-xs font-black italic leading-none tracking-tight text-white sm:text-sm">JOB MATCHING</h3>
                <p className="mt-1 whitespace-nowrap text-[9px] font-bold italic  tracking-wider text-white/80 sm:text-[10px]">Smart Career Platform</p>
              </div>
            </div>
          </div>
          <div className="flex flex-1 flex-col items-center justify-center py-10 text-center">
            <h1 className="text-2xl font-extrabold leading-snug tracking-tight text-white sm:text-3xl">{t('Verify Email')}<br /><span className="text-white/80">{t('Security Check')}</span></h1>
            <p className="mx-auto mt-3 max-w-sm text-sm leading-relaxed text-blue-100">{t('Our AI platform matches top talents with top companies automatically using dynamic CV parsing.')}</p>
          </div>
        </div>
        <div className="flex min-h-[520px] flex-col justify-center bg-white p-6 sm:p-10 md:col-span-7 lg:p-12">
          <h2 className="text-2xl font-black tracking-tight text-slate-900 sm:text-3xl">{t('Enter Verification Code')}</h2>
          <p className="mt-1 mb-6 text-xs font-semibold text-slate-500 sm:text-sm">{t('We sent a 6-digit code to')} <span className="font-bold text-[var(--brand-deep)]">{email || t('your email')}</span></p>
          <form onSubmit={handleSubmit} className="space-y-6"><div className="mx-auto flex max-w-sm items-center justify-between gap-2">{otp.map((digit, index) => <input key={index} type="text" inputMode="numeric" maxLength="1" value={digit} ref={(el) => (otpInputRefs.current[index] = el)} onChange={(e) => handleOtpChange(index, e.target.value)} onKeyDown={(e) => handleOtpKeyDown(index, e)} className="h-12 w-10 rounded-xl border border-slate-300 bg-slate-100 text-center text-lg font-bold text-slate-900 outline-none transition focus:border-[var(--brand-primary)] focus:bg-white focus:ring-4 focus:ring-blue-500/10 sm:h-14 sm:w-12 sm:text-xl" aria-label={`OTP digit ${index + 1}`} />)}</div><div className="text-center text-xs font-semibold text-slate-500">
            {otpTimer > 0 ? (
              <>{t('Code expires in')} <span className="font-bold text-[var(--brand-deep)]">{formatOtpTime(otpTimer)}</span></>
            ) : (
              <span className="inline-flex items-center gap-1.5 font-bold italic text-red-600">
                {t("Didn't receive the code?")} <button type="button" onClick={handleResendOtp} className="inline-flex items-center gap-1.5 font-bold italic text-red-600 hover:text-red-800 hover:underline"><RefreshCw className="h-3.5 w-3.5" /> {t('Resend OTP')}</button>
              </span>
            )}
          </div><button type="submit" disabled={loading} className="w-full rounded-xl bg-[var(--brand-primary)] px-6 py-3.5 text-xs font-extrabold  tracking-wider text-white shadow-lg shadow-blue-500/25 transition hover:bg-[var(--brand-deep)] disabled:cursor-not-allowed disabled:opacity-70 sm:py-4">{loading ? t('Verifying...') : t('Verify Code')}</button>
          </form>
        </div>
      </div>
    </div>
  );
};

export default OtpVerification;