import { Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import type { IncomingHttpHeaders } from 'node:http';
import { prismaAdapter } from 'better-auth/adapters/prisma';
import { createAuthMiddleware } from 'better-auth/api';
import { betterAuth } from 'better-auth/minimal';
import { fromNodeHeaders } from 'better-auth/node';
import { mcp } from 'better-auth/plugins';
import { SecuroProvisioningService } from '../../finance/core/services/securo-provisioning.service';
import { PrismaService } from '../../prisma/services/prisma.service';
import { ProfileService } from '../../profile/services/profile.service';
import {
  MCP_ACCESS_TOKEN_TTL_SECONDS,
  MCP_CONNECT_PAGE_PATH,
  MCP_DEFAULT_SCOPES,
  MCP_REFRESH_TOKEN_TTL_SECONDS,
  MCP_RESOURCE_PATH,
} from '../constants/mcp-oauth.constant';
import type { McpConsentRequest, McpOAuthApi } from '../types/mcp-oauth.types';
import {
  enforceMcpConsent,
  rotateMcpRefreshToken,
} from '../utils/mcp-oauth-hooks.util';

@Injectable()
export class BetterAuthService {
  private readonly logger = new Logger(BetterAuthService.name);
  private readonly auth: ReturnType<typeof betterAuth>;

  constructor(
    private readonly prisma: PrismaService,
    private readonly profileService: ProfileService,
    private readonly securoProvisioningService: SecuroProvisioningService,
  ) {
    const connectPage = `${this.getWebOrigin()}${MCP_CONNECT_PAGE_PATH}`;

    this.auth = betterAuth({
      baseURL: this.getAuthBaseURL(),
      secret: this.getAuthSecret(),
      database: prismaAdapter(this.prisma, {
        provider: 'postgresql',
      }),
      trustedOrigins: [this.getWebOrigin()],
      emailAndPassword: {
        enabled: true,
        autoSignIn: true,
        disableSignUp: false,
        minPasswordLength: 8,
        sendResetPassword: ({ user, url }) => {
          this.logAuthLink('password-reset', user.email, url);
          return Promise.resolve();
        },
      },
      socialProviders: this.createSocialProviders(),
      account: {
        accountLinking: {
          enabled: true,
          disableImplicitLinking: false,
        },
      },
      // Jarvis as the OAuth server of its MCP endpoint. The web connect page
      // is both the login and the consent page; the authorize gate in
      // `main.ts` makes sure the plugin only ever sees logged-in users and
      // always asks for consent.
      plugins: [
        mcp({
          loginPage: connectPage,
          resource: `${this.getAuthBaseURL()}${MCP_RESOURCE_PATH}`,
          oidcConfig: {
            loginPage: connectPage,
            consentPage: connectPage,
            requirePKCE: true,
            allowDynamicClientRegistration: true,
            defaultScope: MCP_DEFAULT_SCOPES,
            accessTokenExpiresIn: MCP_ACCESS_TOKEN_TTL_SECONDS,
            refreshTokenExpiresIn: MCP_REFRESH_TOKEN_TTL_SECONDS,
          },
        }),
      ],
      hooks: {
        before: createAuthMiddleware((ctx) => enforceMcpConsent(ctx)),
        after: createAuthMiddleware((ctx) => rotateMcpRefreshToken(ctx)),
      },
      databaseHooks: {
        user: {
          create: {
            after: async (user) => {
              const profile = await this.profileService.ensureAuthProfile(user);
              this.securoProvisioningService.provisionInBackground(profile);
            },
          },
        },
      },
    }) as unknown as ReturnType<typeof betterAuth>;
  }

  get instance() {
    return this.auth;
  }

  async getSession(headers: IncomingHttpHeaders | undefined) {
    if (!headers) {
      return null;
    }

    return this.auth.api.getSession({
      headers: fromNodeHeaders(headers),
    });
  }

  async requireSession(headers: IncomingHttpHeaders | undefined) {
    const session = await this.getSession(headers);

    if (!session) {
      throw new UnauthorizedException('Session is required.');
    }

    return session;
  }

  /** RFC 8414 metadata: where MCP clients register, authorize and get tokens. */
  async getMcpAuthorizationServerMetadata() {
    return (await this.mcpApi.getMcpOAuthConfig()) ?? {};
  }

  /** RFC 9728 metadata: which authorization server protects `/mcp`. */
  getMcpProtectedResourceMetadata() {
    return this.mcpApi.getMCPProtectedResource();
  }

  /** The authorization behind a consent code, or null when unknown/expired. */
  async findMcpConsentRequest(
    consentCode: string,
  ): Promise<McpConsentRequest | null> {
    const context = await this.auth.$context;
    const verification =
      await context.internalAdapter.findVerificationValue(consentCode);

    if (!verification || verification.expiresAt < new Date()) {
      return null;
    }

    try {
      return JSON.parse(verification.value) as McpConsentRequest;
    } catch {
      return null;
    }
  }

  /**
   * Accepts or denies a pending MCP authorization for the logged-in user.
   * Returns where the browser goes next: the client's callback with a code,
   * or with `error=access_denied`.
   */
  decideMcpConsent(
    headers: IncomingHttpHeaders,
    consentCode: string,
    accept: boolean,
  ) {
    return this.mcpApi.oAuthConsent({
      body: { accept, consent_code: consentCode },
      headers: fromNodeHeaders(headers),
    });
  }

  // The instance is typed without plugins (see the cast above), so the mcp
  // plugin endpoints are reached through this narrow interface.
  private get mcpApi(): McpOAuthApi {
    return this.auth.api as unknown as McpOAuthApi;
  }

  private createSocialProviders() {
    const googleClientId = process.env.GOOGLE_CLIENT_ID?.trim();
    const googleClientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();

    if (!googleClientId || !googleClientSecret) {
      this.logger.warn(
        'Google auth is not configured. Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET to enable Google login.',
      );
      return undefined;
    }

    return {
      google: {
        clientId: googleClientId,
        clientSecret: googleClientSecret,
      },
    } as const;
  }

  getWebOrigin() {
    return process.env.WEB_ORIGIN?.trim() || 'http://localhost:5173';
  }

  getAuthBaseURL() {
    return process.env.BETTER_AUTH_URL?.trim() || 'http://localhost:3000';
  }

  private getAuthSecret() {
    return process.env.BETTER_AUTH_SECRET?.trim();
  }

  private logAuthLink(kind: string, email: string, url: string) {
    this.logger.log(`Prepared ${kind} link for ${email}: ${url}`);
  }
}
