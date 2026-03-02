import { Injectable } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { Strategy, Profile, VerifyCallback } from 'passport-google-oauth20';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { PrismaService } from '../../../database/prisma.service.js';
import { User } from '../../users/entities/user.entity.js';

@Injectable()
export class GoogleStrategy extends PassportStrategy(Strategy, 'google') {
  constructor(
    private readonly configService: ConfigService,
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
  ) {
    super({
      clientID: configService.getOrThrow<string>('GOOGLE_CLIENT_ID'),
      clientSecret: configService.getOrThrow<string>('GOOGLE_CLIENT_SECRET'),
      callbackURL: configService.getOrThrow<string>('GOOGLE_CALLBACK_URL'),
      scope: ['email', 'profile'],
    });
  }

  async validate(
    _accessToken: string,
    _refreshToken: string,
    profile: Profile,
    done: VerifyCallback,
  ): Promise<void> {
    try {
      const result = await User.findOrCreateSocialUser(
        'google',
        profile.id,
        profile.emails?.[0]?.value ?? null,
        profile.displayName,
        this.prisma,
        this.jwtService,
        this.configService.getOrThrow<string>('JWT_SECRET'),
        this.configService.get<number>('JWT_EXPIRES_IN_SECONDS', 900),
        this.configService.get<number>('REFRESH_TOKEN_EXPIRES_DAYS', 7),
      );
      done(null, result);
    } catch (err) {
      done(err as Error);
    }
  }
}
