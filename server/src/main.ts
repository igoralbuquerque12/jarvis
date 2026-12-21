import express from 'express';
import { ConsoleLogger, Logger, ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import {
  AUTH_BASE_PATH,
  MCP_AUTHORIZE_ENDPOINT,
} from './auth/constants/mcp-oauth.constant';
import { BetterAuthService } from './auth/services/better-auth.service';
import { McpAuthorizeGateService } from './mcp/services/mcp-authorize-gate.service';
import { toNodeHandler } from 'better-auth/node';

const logger = new Logger('Bootstrap');

function useJsonLogs(): boolean {
  const format = process.env.LOG_FORMAT?.trim().toLowerCase();
  if (format === 'json') return true;
  if (format === 'pretty') return false;
  return !process.stdout.isTTY;
}

async function bootstrap() {
  const app = await NestFactory.create(AppModule, {
    bodyParser: false,
    logger: new ConsoleLogger({ json: useJsonLogs() }),
  });

  const webOrigin = process.env.WEB_ORIGIN?.trim() || 'http://localhost:5173';

  app.enableCors({
    origin: webOrigin,
    credentials: true,
  });

  const authService = app.get(BetterAuthService);
  const mcpAuthorizeGate = app.get(McpAuthorizeGateService);

  // Must run before better-auth sees an MCP authorize request (see the gate).
  app.use(
    `${AUTH_BASE_PATH}${MCP_AUTHORIZE_ENDPOINT}`,
    mcpAuthorizeGate.middleware,
  );
  app.use(AUTH_BASE_PATH, toNodeHandler(authService.instance));
  app.use(express.json());
  app.use(express.urlencoded({ extended: true }));

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );
  const port = process.env.PORT ?? 3000;
  await app.listen(port);
  logger.log(`Application is running on port ${port}.`);
}
void bootstrap();
