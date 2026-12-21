/**
 * A pending authorization stored by the better-auth `mcp` plugin while the
 * user is on the consent screen (a `verification` row keyed by the consent
 * code). Only the fields Jarvis reads.
 */
export interface McpConsentRequest {
  clientId: string;
  userId: string;
  redirectURI: string;
  scope: string[];
  requireConsent: boolean;
  /** The client's `state`, kept while the request waits for consent. */
  state?: string | null;
}

/** The plugin endpoints Jarvis calls server-side. */
export interface McpOAuthApi {
  getMcpOAuthConfig(): Promise<Record<string, unknown> | null>;
  getMCPProtectedResource(): Promise<Record<string, unknown>>;
  oAuthConsent(input: {
    body: { accept: boolean; consent_code: string };
    headers: Headers;
  }): Promise<{ redirectURI: string }>;
}
