const LOOPBACK = ['localhost', '127.0.0.1', '[::1]'];

/** The exact origin of a trusted Paperclip UI (https, or http on loopback), else null. */
export function normalizeInstanceOrigin(value) {
  if (typeof value !== 'string' || !value) return null;
  let url;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (url.origin !== value) return null;
  if (url.protocol === 'https:') return url.origin;
  if (url.protocol === 'http:' && LOOPBACK.includes(url.hostname)) return url.origin;
  return null;
}

/**
 * Resolve the Paperclip base URL the worker talks to. An operator-configured URL
 * wins; otherwise the origin of the Paperclip UI that invoked the action. There is
 * no port default: guessing one can silently target a different instance.
 */
export function resolvePaperclipUrl({ configuredUrl, instanceOrigin, hasStoredCredentials }) {
  if (configuredUrl) return configuredUrl;
  // Stored credentials are never sent to a destination chosen by the invocation.
  if (!hasStoredCredentials) {
    const origin = normalizeInstanceOrigin(instanceOrigin);
    if (origin) return origin;
  }
  throw new Error(
    hasStoredCredentials
      ? 'Company Wizard has stored login credentials but no paperclipUrl. Set paperclipUrl in the plugin settings.'
      : 'Company Wizard cannot determine which Paperclip instance to use. Open it from the Paperclip UI or set paperclipUrl in the plugin settings.',
  );
}
