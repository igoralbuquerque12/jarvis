/**
 * Where the browser goes when the user cancels on the consent screen. Built
 * here because the better-auth plugin drops the `state` (RFC 6749 §4.1.2.1
 * requires it back) and appends `?error=` even when the callback already has
 * a query string.
 */
export function buildAccessDeniedRedirect(
  redirectUri: string,
  state?: string | null,
): string {
  const url = new URL(redirectUri);

  url.searchParams.set('error', 'access_denied');
  url.searchParams.set('error_description', 'User denied access');
  if (state) {
    url.searchParams.set('state', state);
  }

  return url.toString();
}
