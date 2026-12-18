import API from '../services/api';

export const getGoogleAuthUrl = (loginHint = '') => {
  const apiBaseURL = String(API.defaults.baseURL || '/api').replace(/\/+$/, '');
  const authUrl = apiBaseURL.endsWith('/api')
    ? `${apiBaseURL}/auth/google`
    : `${apiBaseURL}/api/auth/google`;
  return loginHint ? `${authUrl}?login_hint=${encodeURIComponent(loginHint)}` : authUrl;
};
