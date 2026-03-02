import { Module } from '@nestjs/common';
import { PassportModule } from '@nestjs/passport';
import { AuthController } from './auth.controller.js';
import { GoogleStrategy } from './strategies/google.strategy.js';
import { AppleStrategy } from './strategies/apple.strategy.js';
import { FacebookStrategy } from './strategies/facebook.strategy.js';

@Module({
  imports: [PassportModule],
  controllers: [AuthController],
  providers: [GoogleStrategy, AppleStrategy, FacebookStrategy],
})
export class AuthModule {}
