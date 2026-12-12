import { useState } from 'react';
import LogoutAccountModal from './LogoutAccountModal';
import AccountSelectionModal from './AccountSelectionModal';
import API from '../services/api';
import { getGoogleAuthUrl } from '../utils/googleAuth';
import { getUserDestination, getStoredAccounts, toRecentAccount } from '../utils/authSession';

export default function LogoutFlowModals({ user, logout, setSession, navigate, onClose }) {
  const [activeModal, setActiveModal] = useState('logoutConfirmation');
  const [accounts] = useState(() => {
    return user?.email ? [toRecentAccount(user)] : getStoredAccounts();
  });

  const closeFlow = () => {
    setActiveModal(null);
    onClose();
  };

  const handleLogout = () => {
    logout();
    setActiveModal('accountSelection');
  };

  const handleGoogleSelect = (account) => {
    window.location.href = getGoogleAuthUrl(account.email);
  };

  const handlePasswordSignIn = async (account, password) => {
    const email = String(account.email || '').trim().toLowerCase();
    const response = await API.post('/auth/login', { email, password }, {
      validateStatus: () => true,
    });
    const data = response.data || {};

    if (response.status === 403 && data.requires_verification) {
      navigate('/verify-otp', {
        state: {
          email: data.email || email,
          purpose: 'registration',
          message: data.message,
        },
      });
      closeFlow();
      return;
    }

    if (response.status < 200 || response.status >= 300) {
      throw new Error(data.message || data.error || 'Unable to sign in. Please check your password and try again.');
    }

    if (data.requires_otp || data.active_code) {
      navigate('/verify-otp', {
        state: {
          email: data.email || email,
          purpose: 'login',
          message: data.message,
        },
      });
      closeFlow();
      return;
    }

    if (data.token && data.user) {
      const authenticatedUser = {
        ...data.user,
        auth_provider: data.user.auth_provider || 'password',
      };
      setSession({ token: data.token, user: authenticatedUser });
      closeFlow();
      navigate(getUserDestination(authenticatedUser), { replace: true });
      return;
    }

    throw new Error('The sign-in response was incomplete. Please try again.');
  };

  const handleAccountSelectionClose = () => {
    navigate('/login', { replace: true });
    closeFlow();
  };

  return (
    <>
      {activeModal === 'logoutConfirmation' && <LogoutAccountModal user={user} onClose={closeFlow} onLogout={handleLogout} />}
      {activeModal === 'accountSelection' && <AccountSelectionModal accounts={accounts} onClose={handleAccountSelectionClose} onGoogleSelect={handleGoogleSelect} onPasswordSignIn={handlePasswordSignIn} onAnotherAccount={() => { navigate('/login', { replace: true }); closeFlow(); }} onCreateAccount={() => { navigate('/register'); closeFlow(); }} />}
    </>
  );
}
