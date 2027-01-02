/* The emailed sign-in link lands on the web app with tokens (or an error) after the #.
 * index.js loads this before the router, which would otherwise write them back into the
 * address bar and history, where the next person to use the browser could find them. */
function take(): URLSearchParams | null {
  if (typeof window === 'undefined' || !window.location?.hash) return null;
  const params = new URLSearchParams(window.location.hash.slice(1));
  if (!params.get('access_token') && !params.get('error')) return null;
  window.history.replaceState(null, '', window.location.pathname + window.location.search);
  return params;
}

const params = take();
const access_token = params?.get('access_token');
const refresh_token = params?.get('refresh_token');

/** The session from the link that opened this page, if it was a sign-in link. */
export const linkSession = access_token && refresh_token ? { access_token, refresh_token } : null;

/** Why the link didn't work, if it didn't. */
export const linkError = !params || linkSession ? null
  : params.get('error_code') === 'otp_expired'
    ? 'That sign-in link has expired or was already used. Ask for a new one.'
    : 'That sign-in link didn\u2019t work. Ask for a new one.';
