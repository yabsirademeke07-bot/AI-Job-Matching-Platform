import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import API from '../services/api';
import {
  clearActiveSession,
  clearRecentAccount,
  clearUserWorkspace,
  normalizeAdminUser,
  persistSession,
  readStoredUser,
  saveAccount,
} from '../utils/authSession';

const AuthContext = createContext({
  user: null,
  token: null,
  isAuthenticated: false,
  loading: false,
  authError: null,
  login: async () => null,
  refreshUser: async () => null,
  setSession: () => {},
  logout: () => {},
});

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(() => {
    try {
      return readStoredUser();
    } catch {
      localStorage.removeItem('user');
      return null;
    }
  });
  const [token, setToken] = useState(() => localStorage.getItem('token'));
  const [loading, setLoading] = useState(() => Boolean(localStorage.getItem('token')));
  const [authError, setAuthError] = useState(null);

  const login = async ({ email, password }) => {
    const { data } = await API.post('/auth/login-init', { email, password });
    if (data.token && data.user) {
      const session = { token: data.token, user: normalizeAdminUser(data.user) };
      clearRecentAccount();
      persistSession(session);
      setToken(session.token);
      setUser(session.user);
      return session;
    }
    if (['admin', 'super_admin'].includes(String(data.user?.role || '').toLowerCase())) {
      throw new Error('Admin sign-in did not return a session token.');
    }
    if (data.requires_otp || data.requiresOtp || data.requires_verification) return data;
    throw new Error('The sign-in response was incomplete.');
  };

  const refreshUser = useCallback(async () => {
    const storedToken = localStorage.getItem('token');
    if (!storedToken) {
      setToken(null);
      setUser(null);
      setLoading(false);
      setAuthError(null);
      return null;
    }

    setLoading(true);
    setAuthError(null);
    try {
      const { data } = await API.get('/auth/me');
      if (!data?.user || !data?.onboardingState) {
        throw new Error('The account state response was incomplete.');
      }
      const refreshedUser = normalizeAdminUser({
        ...data.user,
        onboardingState: data.onboardingState,
      });
      persistSession({ token: storedToken, user: refreshedUser });
      setToken(storedToken);
      setUser(refreshedUser);
      return refreshedUser;
    } catch (error) {
      if (error.response?.status === 401) {
        clearActiveSession();
        clearUserWorkspace();
        setToken(null);
        setUser(null);
        setAuthError(null);
        return null;
      }
      setAuthError(error);
      throw error;
    } finally {
      setLoading(false);
    }
  }, []);

  const setSession = useCallback((session) => {
    const normalizedSession = {
      ...session,
      user: normalizeAdminUser(session?.user),
    };
    clearRecentAccount();
    persistSession(normalizedSession);
    if (session?.token) setToken(session.token);
    if (normalizedSession.user) setUser(normalizedSession.user);
    setAuthError(null);
  }, []);

  const logout = useCallback(() => {
    try {
      saveAccount(user);
    } catch (error) {
      console.error('Unable to save the recent account display information:', error);
    }
    clearActiveSession();
    clearUserWorkspace();
    setToken(null);
    setUser(null);
    setAuthError(null);
    setLoading(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [user]);

  const isAuthenticated = Boolean(token && user);

  useEffect(() => {
    if (token) {
      refreshUser().catch(() => {});
    }
  }, [token, refreshUser]);

  return (
    <AuthContext.Provider value={{ user, token, isAuthenticated, loading, authError, login, refreshUser, setSession, logout }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);