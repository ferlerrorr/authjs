import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { AuthGuard } from '@nestjs/passport';
import { MailService } from '../../common/mail/mail.service.js';
import type { Request, Response } from 'express';
import { PrismaService } from '../../database/prisma.service.js';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard.js';
import { SkipEmailVerification } from '../../common/decorators/skip-email-verification.decorator.js';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { User } from '../users/entities/user.entity.js';
import { RefreshToken } from './entities/refresh-token.entity.js';
import { LoginDto } from './dto/login.dto.js';
import { RegisterDto } from './dto/register.dto.js';
import { RefreshDto } from './dto/refresh.dto.js';
import { ForgotPasswordDto } from './dto/forgot-password.dto.js';
import { ResetPasswordDto } from './dto/reset-password.dto.js';
import { ChangePasswordDto } from './dto/change-password.dto.js';

type UserWithRoles = NonNullable<Awaited<ReturnType<typeof User.loadWithRolesById>>>;

interface OAuthTokenResult {
  readonly accessToken: string;
  readonly refreshToken: string;
}

@Controller()
export class AuthController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly mailService: MailService,
    private readonly configService: ConfigService,
  ) {}

  @Post('auth/login')
  async login(@Body() dto: LoginDto) {
    return User.login(
      dto,
      this.prisma,
      this.jwtService,
      this.configService.getOrThrow<string>('JWT_SECRET'),
      this.configService.get<number>('JWT_EXPIRES_IN_SECONDS', 900),
      this.configService.get<number>('REFRESH_TOKEN_EXPIRES_DAYS', 7),
    );
  }

  @Post('auth/register')
  async register(@Body() dto: RegisterDto) {
    return User.register(
      dto,
      this.prisma,
      this.jwtService,
      this.configService.getOrThrow<string>('JWT_SECRET'),
      this.configService.get<number>('JWT_EXPIRES_IN_SECONDS', 900),
      this.configService.get<number>('REFRESH_TOKEN_EXPIRES_DAYS', 7),
      this.configService.getOrThrow<string>('JWT_VERIFICATION_SECRET'),
      this.configService.getOrThrow<string>('APP_URL'),
      this.mailService,
      this.prisma,
    );
  }

  @SkipEmailVerification()
  @UseGuards(JwtAuthGuard)
  @Post('auth/logout')
  async logout(@CurrentUser() user: UserWithRoles) {
    await RefreshToken.revokeAll(user.id, this.prisma);
    return null;
  }

  @Post('auth/refresh')
  async refresh(@Body() dto: RefreshDto) {
    return User.refreshTokens(
      BigInt(dto.userId),
      dto.refreshToken,
      this.prisma,
      this.jwtService,
      this.configService.getOrThrow<string>('JWT_SECRET'),
      this.configService.get<number>('JWT_EXPIRES_IN_SECONDS', 900),
      this.configService.get<number>('REFRESH_TOKEN_EXPIRES_DAYS', 7),
    );
  }

  @Get('auth/verify-email/:id')
  async verifyEmail(
    @Param('id') id: string,
    @Query('token') token: string,
  ) {
    await User.verifyEmail(
      BigInt(id),
      token,
      this.jwtService,
      this.configService.getOrThrow<string>('JWT_VERIFICATION_SECRET'),
      this.prisma,
    );
    return { message: 'Email verified successfully' };
  }

  @Post('auth/forgot-password')
  async forgotPassword(@Body() dto: ForgotPasswordDto) {
    await User.sendPasswordReset(
      dto.email,
      this.prisma,
      this.mailService,
      this.configService.getOrThrow<string>('APP_URL'),
    );
    return { message: 'If that email exists, a reset link has been sent' };
  }

  @Post('auth/reset-password')
  async resetPassword(@Body() dto: ResetPasswordDto) {
    await User.resetPassword(dto.email, dto.token, dto.password, this.prisma);
    return { message: 'Password reset successfully' };
  }

  @SkipEmailVerification()
  @UseGuards(JwtAuthGuard)
  @Get('user')
  async me(@CurrentUser() user: UserWithRoles) {
    return User.getMe(user.id, this.prisma);
  }

  @SkipEmailVerification()
  @UseGuards(JwtAuthGuard)
  @Post('resend-verification-email')
  async resendVerification(@CurrentUser() user: UserWithRoles) {
    await User.sendEmailVerification(
      user.id,
      user.email,
      this.jwtService,
      this.configService.getOrThrow<string>('JWT_VERIFICATION_SECRET'),
      this.configService.getOrThrow<string>('APP_URL'),
      this.mailService,
      this.prisma,
    );
    return { message: 'Verification email sent' };
  }

  @UseGuards(JwtAuthGuard)
  @Post('change-password')
  async changePassword(
    @CurrentUser() user: UserWithRoles,
    @Body() dto: ChangePasswordDto,
  ) {
    await User.changePassword(user.id, dto.currentPassword, dto.password, this.prisma);
    return { message: 'Password changed successfully' };
  }

  // ----------------------------------------------------------------
  // Google OAuth
  // ----------------------------------------------------------------

  @Get('auth/google')
  @UseGuards(AuthGuard('google'))
  googleLogin(): void {
    // Passport redirects to Google — no body needed
  }

  @Get('auth/google/callback')
  @UseGuards(AuthGuard('google'))
  async googleCallback(
    @Req() req: Request,
    @Res() res: Response,
  ): Promise<void> {
    const { accessToken, refreshToken } = req.user as OAuthTokenResult;
    const params = new URLSearchParams({
      access_token: accessToken,
      refresh_token: refreshToken,
    });
    res.redirect(
      `${this.configService.getOrThrow<string>('FRONTEND_URL')}?${params.toString()}`,
    );
  }

  // ----------------------------------------------------------------
  // Apple Sign In
  // ----------------------------------------------------------------

  @Get('auth/apple')
  @UseGuards(AuthGuard('apple'))
  appleLogin(): void {
    // Passport redirects to Apple — no body needed
  }

  // Apple sends a POST to the callback URL
  @Post('auth/apple/callback')
  @UseGuards(AuthGuard('apple'))
  async appleCallback(
    @Req() req: Request,
    @Res() res: Response,
  ): Promise<void> {
    const { accessToken, refreshToken } = req.user as OAuthTokenResult;
    const params = new URLSearchParams({
      access_token: accessToken,
      refresh_token: refreshToken,
    });
    res.redirect(
      `${this.configService.getOrThrow<string>('FRONTEND_URL')}?${params.toString()}`,
    );
  }

  // ----------------------------------------------------------------
  // Facebook OAuth
  // ----------------------------------------------------------------

  @Get('auth/facebook')
  @UseGuards(AuthGuard('facebook'))
  facebookLogin(): void {
    // Passport redirects to Facebook — no body needed
  }

  @Get('auth/facebook/callback')
  @UseGuards(AuthGuard('facebook'))
  async facebookCallback(
    @Req() req: Request,
    @Res() res: Response,
  ): Promise<void> {
    const { accessToken, refreshToken } = req.user as OAuthTokenResult;
    const params = new URLSearchParams({
      access_token: accessToken,
      refresh_token: refreshToken,
    });
    res.redirect(
      `${this.configService.getOrThrow<string>('FRONTEND_URL')}?${params.toString()}`,
    );
  }
}
