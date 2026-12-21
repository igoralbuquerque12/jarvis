import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ScheduleModule } from '@nestjs/schedule';
import { AuthModule } from './auth/auth.module';
import { FinanceModule } from './finance/finance.module';
import { MessagesModule } from './messages/messages.module';
import { ProfileModule } from './profile/profile.module';
import { PrismaModule } from './prisma/prisma.module';
import { RedisModule } from './redis/redis.module';
import { SubscriptionModule } from './subscription/subscription.module';
import { WhatsappModule } from './whatsapp/whatsapp.module';
import { EventsModule } from './events/events.module';
import { ApiKeysModule } from './api-keys/api-keys.module';
import { PublicApiModule } from './public-api/public-api.module';
import { HealthCheckModule } from './health-check/health-check.module';
import { DatabaseInformationModule } from './database-information/database-information.module';
import { McpModule } from './mcp/mcp.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
    }),
    ScheduleModule.forRoot(),
    PrismaModule,
    RedisModule,
    AuthModule,
    ProfileModule,
    SubscriptionModule,
    FinanceModule,
    MessagesModule,
    WhatsappModule,
    EventsModule,
    ApiKeysModule,
    PublicApiModule,
    HealthCheckModule,
    DatabaseInformationModule,
    McpModule,
  ],
  controllers: [],
  providers: [],
})
export class AppModule {}
