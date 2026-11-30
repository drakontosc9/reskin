/* Runs on Reskin's own site only: tells the extension who is signed in there, so there's no second sign-in.
   Only the short-lived access token is passed on. The refresh token stays with the site: if the extension used it too,
   Supabase would see it used twice and sign you out.
   The value at the end is the answer when background.js asks: null means signed out. */
(() => {
  let s = null;
  try { s = JSON.parse(localStorage.getItem(`sb-${new URL(RESKIN_CONFIG.supabaseUrl).hostname.split('.')[0]}-auth-token`)); } catch {}
  const session = s && s.access_token ? { token: s.access_token, expires: s.expires_at } : null;
  chrome.runtime.sendMessage({ session }).catch(() => {});
  return session;
})();
