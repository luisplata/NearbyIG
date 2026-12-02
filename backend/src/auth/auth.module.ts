import { Module } from '@nestjs/common';
import { APP_CONFIG } from '../config/config.module';
import type { AppConfig } from '../config/env';
import { AccountsService } from './accounts.service';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { DemoSessionGuard } from './demo-session.guard';
import { GOOGLE_TOKEN_VERIFIER, GoogleIdTokenVerifier } from './google-verifier';
import { StreamTicketsService } from './stream-tickets.service';
import { TeardownSessionGuard } from './teardown-session.guard';

@Module({
  controllers: [AuthController],
  providers: [
    AuthService,
    AccountsService,
    DemoSessionGuard,
    TeardownSessionGuard,
    StreamTicketsService,
    {
      provide: GOOGLE_TOKEN_VERIFIER,
      inject: [APP_CONFIG],
      useFactory: (config: AppConfig) => new GoogleIdTokenVerifier(config.googleClientIds),
    },
  ],
  exports: [AuthService, DemoSessionGuard, TeardownSessionGuard, StreamTicketsService],
})
export class AuthModule {}
