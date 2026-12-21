import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import type { Request } from 'express';
import { BetterAuthService } from '../../auth/services/better-auth.service';
import { ProfileService } from '../../profile/services/profile.service';
import {
  DecideMcpConsentDto,
  McpConsentQueryDto,
} from '../dto/mcp-consent.dto';
import { UpdateMcpConnectionDto } from '../dto/mcp-permissions.dto';
import {
  McpConnectionOwner,
  McpConnectionsService,
} from '../services/mcp-connections.service';

/** Session-protected: the consent screen and the "connected apps" page. */
@Controller('mcp-connections')
export class McpConnectionsController {
  constructor(
    private readonly authService: BetterAuthService,
    private readonly profileService: ProfileService,
    private readonly mcpConnectionsService: McpConnectionsService,
  ) {}

  @Get('me')
  async findMine(@Req() request: Request) {
    const { profileId } = await this.requireOwner(request);

    return this.mcpConnectionsService.findAllByProfile(profileId);
  }

  @Get('me/consent')
  async getConsent(
    @Req() request: Request,
    @Query() { consentCode }: McpConsentQueryDto,
  ) {
    const owner = await this.requireOwner(request);

    return this.mcpConnectionsService.getConsentRequest(owner, consentCode);
  }

  @Post('me/consent')
  @HttpCode(200)
  async decideConsent(
    @Req() request: Request,
    @Body() data: DecideMcpConsentDto,
  ) {
    const owner = await this.requireOwner(request);

    return this.mcpConnectionsService.decideConsent(
      owner,
      request.headers,
      data,
    );
  }

  @Patch('me/:id')
  async updateMine(
    @Req() request: Request,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() { permissions }: UpdateMcpConnectionDto,
  ) {
    const { profileId } = await this.requireOwner(request);

    return this.mcpConnectionsService.updatePermissions(
      profileId,
      id,
      permissions,
    );
  }

  @Delete('me/:id')
  @HttpCode(204)
  async revokeMine(
    @Req() request: Request,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    const owner = await this.requireOwner(request);

    await this.mcpConnectionsService.revoke(owner, id);
  }

  private async requireOwner(request: Request): Promise<McpConnectionOwner> {
    const session = await this.authService.requireSession(request.headers);
    const profile = await this.profileService.ensureAuthProfile(session.user);

    return { profileId: profile.id, userId: session.user.id };
  }
}
