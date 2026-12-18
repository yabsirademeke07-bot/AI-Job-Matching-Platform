const DEFAULT_CALLBACK_URL = 'http://localhost:5173/api/auth/google/callback';
const PLACEHOLDER_SECRET = /^(?:\[?paste_your_client_secret_here\]?|your[_ -].*|placeholder)$/i;

const getGoogleOAuthConfig = (env = process.env) => {
  const callbackURL = String(env.GOOGLE_CALLBACK_URL || '').trim();
  return {
    clientID: String(env.GOOGLE_CLIENT_ID || '').trim(),
    clientSecret: String(env.GOOGLE_CLIENT_SECRET || '').trim(),
    callbackURL: callbackURL || DEFAULT_CALLBACK_URL,
  };
};

const isGoogleOAuthConfigured = (env = process.env) => {
  const { clientID, clientSecret } = getGoogleOAuthConfig(env);
  return Boolean(clientID && clientSecret && !PLACEHOLDER_SECRET.test(clientSecret));
};

module.exports = {
  getGoogleOAuthConfig,
  isGoogleOAuthConfigured,
};
