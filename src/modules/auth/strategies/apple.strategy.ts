import { Injectable } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import Strategy from 'passport-apple';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { PrismaService } from '../../../database/prisma.service.js';
import type { Request } from 'express';
import { User } from '../../users/entities/user.entity.js';

interface AppleIdTokenPayload {
  readonly sub: string;
  readonly email?: string;
}

interface AppleUserProfile {
  readonly name?: {
    readonly firstName?: string;
    readonly lastName?: string;
  };
}

interface AppleRequest extends Request {
  readonly appleProfile?: AppleUserProfile;
}

@Injectable()
export class AppleStrategy extends PassportStrategy(Strategy, 'apple') {
  constructor(
    private readonly configService: ConfigService,
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
  ) {
    super({
      clientID: configService.getOrThrow<string>('APPLE_CLIENT_ID'),
      teamID: configService.getOrThrow<string>('APPLE_TEAM_ID'),
      keyID: configService.getOrThrow<string>('APPLE_KEY_ID'),
      privateKeyString: configService
        .getOrThrow<string>('APPLE_PRIVATE_KEY')
        .replace(/\\n/g, '\n'),
      callbackURL: configService.getOrThrow<string>('APPLE_CALLBACK_URL'),
      scope: ['name', 'email'],
      passReqToCallback: true,
    });
  }

  async validate(
    req: AppleRequest,
    _accessToken: string,
    _refreshToken: string,
    idToken: string,
    _profile: unknown,
    done: (err: Error | null, user?: unknown) => void,
  ): Promise<void> {
    try {
      // Decode (not verify) the Apple ID token to extract sub and email.
      // Apple already verified the token on their server before issuing it.
      const parts = idToken.split('.');
      const payload = JSON.parse(
        Buffer.from(parts[1]!, 'base64url').toString('utf-8'),
      ) as AppleIdTokenPayload;

      // Apple sends name only on the FIRST sign-in via req.body.user (parsed by passport-apple)
      const appleUser = req.appleProfile;
      const firstName = appleUser?.name?.firstName ?? '';
      const lastName = appleUser?.name?.lastName ?? '';
      const name =
        [firstName, lastName].filter(Boolean).join(' ') ||
        `Apple User ${payload.sub}`;

      const result = await User.findOrCreateSocialUser(
        'apple',
        payload.sub,
        payload.email ?? null,
        name,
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
