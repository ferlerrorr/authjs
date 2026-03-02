import { Injectable } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { Strategy, Profile } from 'passport-facebook';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { PrismaService } from '../../../database/prisma.service.js';
import { User } from '../../users/entities/user.entity.js';

@Injectable()
export class FacebookStrategy extends PassportStrategy(Strategy, 'facebook') {
  constructor(
    private readonly configService: ConfigService,
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
  ) {
    super({
      clientID: configService.getOrThrow<string>('FACEBOOK_APP_ID'),
      clientSecret: configService.getOrThrow<string>('FACEBOOK_APP_SECRET'),
      callbackURL: configService.getOrThrow<string>('FACEBOOK_CALLBACK_URL'),
      profileFields: ['id', 'displayName', 'emails'],
      scope: ['email'],
    });
  }

  async validate(
    _accessToken: string,
    _refreshToken: string,
    profile: Profile,
    done: (err: Error | null, user?: unknown) => void,
  ): Promise<void> {
    try {
      const result = await User.findOrCreateSocialUser(
        'facebook',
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
