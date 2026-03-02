import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { MailService } from '../../../common/mail/mail.service.js';
import * as bcryptjs from 'bcryptjs';
import { randomUUID } from 'crypto';
import type { PrismaService } from '../../../database/prisma.service.js';
import { Role } from '../../roles/entities/role.entity.js';
import { RefreshToken } from '../../auth/entities/refresh-token.entity.js';
import { PasswordResetToken } from '../../auth/entities/password-reset-token.entity.js';

export interface AuthObject {
  readonly id: bigint;
  readonly name: string;
  readonly email: string;
  readonly emailVerifiedAt: Date | null;
  readonly lastLoginAt: Date | null;
  readonly isActive: boolean;
  readonly failedLoginAttempts: number;
  readonly lockedAt: Date | null;
  readonly roles: string[];
  readonly permissions: Record<string, Record<string, string[]>>;
}

export interface LoginResult {
  readonly user: AuthObject;
  readonly accessToken: string;
  readonly refreshToken: string;
}

export interface PaginatedUsers {
  readonly users: UserListItem[];
  readonly pagination: {
    readonly currentPage: number;
    readonly lastPage: number;
    readonly perPage: number;
    readonly total: number;
  };
}

export interface UserListItem {
  readonly id: bigint;
  readonly name: string;
  readonly email: string;
  readonly emailVerifiedAt: Date | null;
  readonly createdAt: Date;
  readonly updatedAt: Date;
  readonly roles: RoleItem[];
}

export interface RoleItem {
  readonly id: bigint;
  readonly name: string;
  readonly permissions: Record<string, Record<string, string[]>>;
}

export interface UserDetail {
  readonly id: bigint;
  readonly name: string;
  readonly email: string;
  readonly emailVerifiedAt: Date | null;
  readonly createdAt: Date;
  readonly updatedAt: Date;
  readonly roles: string[];
  readonly permissions: Record<string, Record<string, string[]>>;
}

type UserWithRoles = {
  id: bigint;
  name: string;
  email: string;
  password: string;
  emailVerifiedAt: Date | null;
  lastLoginAt: Date | null;
  isActive: boolean;
  failedLoginAttempts: number;
  lockedAt: Date | null;
  rememberToken: string | null;
  createdAt: Date;
  updatedAt: Date;
  roles: {
    role: {
      id: bigint;
      name: string;
      slug: string;
      description: string | null;
      rolePermissions: { permissions: unknown }[];
    };
  }[];
};

export class User {
  // ----------------------------------------------------------------
  // Static helpers (operate on a plain UserWithRoles object)
  // ----------------------------------------------------------------

  static hasRole(user: UserWithRoles, name: string): boolean {
    return user.roles.some((r) => r.role.name === name);
  }

  static hasPermission(user: UserWithRoles, permission: string): boolean {
    if (User.hasRole(user, 'super-admin')) return true;
    const perms = User.getPermissions(user);
    for (const slugs of Object.values(perms)) {
      if (slugs.includes(permission)) return true;
    }
    return false;
  }

  static getPermissions(user: UserWithRoles): Record<string, string[]> {
    const merged: Record<string, string[]> = {};
    for (const ur of user.roles) {
      for (const rp of ur.role.rolePermissions) {
        const perms =
          typeof rp.permissions === 'string'
            ? (JSON.parse(rp.permissions) as Record<string, string[]>)
            : (rp.permissions as Record<string, string[]>);
        for (const [mod, slugs] of Object.entries(perms)) {
          if (!merged[mod]) merged[mod] = [];
          merged[mod] = [...new Set([...merged[mod]!, ...slugs])];
        }
      }
    }
    return merged;
  }

  static toAuthObject(
    user: UserWithRoles,
    categoryPermissions: Record<string, Record<string, string[]>>,
  ): AuthObject {
    return {
      id: user.id,
      name: user.name,
      email: user.email,
      emailVerifiedAt: user.emailVerifiedAt,
      lastLoginAt: user.lastLoginAt,
      isActive: user.isActive,
      failedLoginAttempts: user.failedLoginAttempts,
      lockedAt: user.lockedAt,
      roles: user.roles.map((r) => r.role.name),
      permissions: categoryPermissions,
    };
  }

  // ----------------------------------------------------------------
  // Auth
  // ----------------------------------------------------------------

  static async login(
    credentials: { email: string; password: string },
    prisma: PrismaService,
    jwtService: JwtService,
    jwtSecret: string,
    jwtExpiresInSeconds: number,
    refreshTokenDays: number,
  ): Promise<LoginResult> {
    const user = await User.loadWithRoles(credentials.email, prisma);

    if (!user) {
      throw new UnauthorizedException('Invalid credentials');
    }

    if (!user.isActive) {
      throw new UnauthorizedException(
        'Account is deactivated. Please contact your administrator.',
      );
    }

    if (user.lockedAt) {
      throw new UnauthorizedException(
        'Account is locked due to multiple failed login attempts. Please contact your administrator.',
      );
    }

    const passwordValid = await bcryptjs.compare(credentials.password, user.password);

    if (!passwordValid) {
      await prisma.$transaction(async (tx) => {
        const attempts = user.failedLoginAttempts + 1;
        await tx.user.update({
          where: { id: user.id },
          data: {
            failedLoginAttempts: attempts,
            lockedAt: attempts >= 5 ? new Date() : null,
          },
        });
      });
      throw new UnauthorizedException('Invalid credentials');
    }

    await prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: user.id },
        data: { failedLoginAttempts: 0, lockedAt: null, lastLoginAt: new Date() },
      });
    });

    const modulePermissions = User.loadModulePermissionsFromRoles(user.roles);
    const moduleToCategory = await Role.buildModuleToCategoryMap(prisma);
    const categoryPermissions = Role.transformPermissions(modulePermissions, moduleToCategory);

    const accessToken = jwtService.sign(
      { sub: user.id.toString(), email: user.email },
      { secret: jwtSecret, expiresIn: jwtExpiresInSeconds },
    );

    const { plainToken: refreshToken } = await RefreshToken.generate(
      user.id,
      prisma,
      refreshTokenDays,
    );

    return {
      user: User.toAuthObject(user, categoryPermissions),
      accessToken,
      refreshToken,
    };
  }

  static async register(
    data: { name: string; email: string; password: string },
    prisma: PrismaService,
    jwtService: JwtService,
    jwtSecret: string,
    jwtExpiresInSeconds: number,
    refreshTokenDays: number,
    verificationSecret: string,
    appUrl: string,
    mailService: MailService,
    prisma: PrismaService,
  ): Promise<LoginResult> {
    const existing = await prisma.user.findUnique({ where: { email: data.email } });
    if (existing) {
      throw new ConflictException('Email already in use');
    }

    const hashed = await bcryptjs.hash(data.password, 12);

    const user = await prisma.user.create({
      data: {
        name: data.name,
        email: data.email,
        password: hashed,
        isActive: true,
        failedLoginAttempts: 0,
      },
      include: {
        roles: { include: { role: { include: { rolePermissions: true } } } },
      },
    });

    const accessToken = jwtService.sign(
      { sub: user.id.toString(), email: user.email },
      { secret: jwtSecret, expiresIn: jwtExpiresInSeconds },
    );

    const { plainToken: refreshToken } = await RefreshToken.generate(
      user.id,
      prisma,
      refreshTokenDays,
    );

    try {
      await User.sendEmailVerification(
        user.id,
        user.email,
        jwtService,
        verificationSecret,
        appUrl,
        mailService,
        prisma,
      );
    } catch {
      // Email delivery failure must not block registration
    }

    const modulePermissions = User.loadModulePermissionsFromRoles(user.roles);
    const moduleToCategory = await Role.buildModuleToCategoryMap(prisma);
    const categoryPermissions = Role.transformPermissions(modulePermissions, moduleToCategory);

    return {
      user: User.toAuthObject(user, categoryPermissions),
      accessToken,
      refreshToken,
    };
  }

  static async refreshTokens(
    userId: bigint,
    plainRefreshToken: string,
    prisma: PrismaService,
    jwtService: JwtService,
    jwtSecret: string,
    jwtExpiresInSeconds: number,
    refreshTokenDays: number,
  ): Promise<{ accessToken: string; refreshToken: string }> {
    const rt = await RefreshToken.validate(userId, plainRefreshToken, prisma);
    if (!rt) {
      throw new UnauthorizedException('Invalid or expired refresh token');
    }

    await RefreshToken.revokeOne(rt.id, prisma);

    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user || !user.isActive) {
      throw new UnauthorizedException('User not found or inactive');
    }

    const accessToken = jwtService.sign(
      { sub: userId.toString(), email: user.email },
      { secret: jwtSecret, expiresIn: jwtExpiresInSeconds },
    );

    const { plainToken: refreshToken } = await RefreshToken.generate(
      userId,
      prisma,
      refreshTokenDays,
    );

    return { accessToken, refreshToken };
  }

  // ----------------------------------------------------------------
  // Social (OAuth) sign-in
  // ----------------------------------------------------------------

  static async findOrCreateSocialUser(
    provider: string,
    providerUserId: string,
    email: string | null,
    name: string,
    prisma: PrismaService,
    jwtService: JwtService,
    jwtSecret: string,
    jwtExpiresInSeconds: number,
    refreshTokenDays: number,
  ): Promise<{ accessToken: string; refreshToken: string }> {
    const userId = await prisma.$transaction(async (tx) => {
      const existing = await tx.socialAccount.findFirst({
        where: { provider, providerUserId },
      });

      if (existing) {
        return existing.userId;
      }

      let resolvedUserId: bigint | null = null;

      if (email) {
        const found = await tx.user.findUnique({ where: { email } });
        if (found) resolvedUserId = found.id;
      }

      if (!resolvedUserId) {
        const newUser = await tx.user.create({
          data: {
            name,
            email: email ?? `${provider}.${providerUserId}@social.local`,
            password: `oauth_${randomUUID()}`,
            emailVerifiedAt: new Date(),
            isActive: true,
            failedLoginAttempts: 0,
          },
        });
        resolvedUserId = newUser.id;
      }

      await tx.socialAccount.create({
        data: { userId: resolvedUserId, provider, providerUserId },
      });

      return resolvedUserId;
    });

    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user || !user.isActive) {
      throw new UnauthorizedException(
        'Account is deactivated. Please contact your administrator.',
      );
    }

    const accessToken = jwtService.sign(
      { sub: userId.toString(), email: user.email },
      { secret: jwtSecret, expiresIn: jwtExpiresInSeconds },
    );

    const { plainToken: refreshToken } = await RefreshToken.generate(
      userId,
      prisma,
      refreshTokenDays,
    );

    return { accessToken, refreshToken };
  }

  // ----------------------------------------------------------------
  // Email verification
  // ----------------------------------------------------------------

  static async sendEmailVerification(
    userId: bigint,
    email: string,
    jwtService: JwtService,
    verificationSecret: string,
    appUrl: string,
    mailService: MailService,
    prisma: PrismaService,
  ): Promise<void> {
    const token = jwtService.sign(
      { sub: userId.toString(), email, type: 'email-verification' },
      { secret: verificationSecret, expiresIn: 86400 },
    );

    const link = `${appUrl}/api/auth/verify-email/${userId.toString()}?token=${token}`;

    await mailService.send(prisma, {
      to:      email,
      subject: 'Verify your email address',
      html:    `<p>Click the link below to verify your email address:</p><p><a href="${link}">${link}</a></p><p>This link expires in 24 hours.</p>`,
    });
  }

  static async verifyEmail(
    id: bigint,
    token: string,
    jwtService: JwtService,
    verificationSecret: string,
    prisma: PrismaService,
  ): Promise<void> {
    let payload: { sub: string; email: string; type: string };
    try {
      payload = jwtService.verify(token, { secret: verificationSecret });
    } catch {
      throw new BadRequestException('Invalid or expired verification link');
    }

    if (payload.type !== 'email-verification' || BigInt(payload.sub) !== id) {
      throw new BadRequestException('Invalid verification link');
    }

    const user = await prisma.user.findUnique({ where: { id } });
    if (!user) {
      throw new NotFoundException('User not found');
    }

    if (user.emailVerifiedAt) {
      throw new BadRequestException('Email already verified');
    }

    await prisma.user.update({ where: { id }, data: { emailVerifiedAt: new Date() } });
  }

  // ----------------------------------------------------------------
  // Password reset
  // ----------------------------------------------------------------

  static async sendPasswordReset(
    email: string,
    prisma: PrismaService,
    mailService: MailService,
    appUrl: string,
  ): Promise<void> {
    const user = await prisma.user.findUnique({ where: { email } });
    if (!user) return;

    const { plainToken } = await PasswordResetToken.createToken(email, prisma);
    const link = `${appUrl}/reset-password?email=${encodeURIComponent(email)}&token=${plainToken}`;

    await mailService.send(prisma, {
      to:      email,
      subject: 'Reset your password',
      html:    `<p>Click the link below to reset your password:</p><p><a href="${link}">${link}</a></p><p>This link expires in 1 hour.</p>`,
    });
  }

  static async resetPassword(
    email: string,
    token: string,
    newPassword: string,
    prisma: PrismaService,
  ): Promise<void> {
    const valid = await PasswordResetToken.validate(email, token, prisma);
    if (!valid) {
      throw new BadRequestException('Invalid or expired password reset token');
    }

    const user = await prisma.user.findUnique({ where: { email } });
    if (!user) {
      throw new NotFoundException('User not found');
    }

    await prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { email },
        data: {
          password: await bcryptjs.hash(newPassword, 12),
          failedLoginAttempts: 0,
          lockedAt: null,
        },
      });
      await tx.passwordResetToken.deleteMany({ where: { email } });
    });
  }

  static async changePassword(
    userId: bigint,
    currentPassword: string,
    newPassword: string,
    prisma: PrismaService,
  ): Promise<void> {
    const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
    const valid = await bcryptjs.compare(currentPassword, user.password);
    if (!valid) {
      throw new BadRequestException('Current password is incorrect');
    }
    await prisma.user.update({
      where: { id: userId },
      data: { password: await bcryptjs.hash(newPassword, 12) },
    });
  }

  // ----------------------------------------------------------------
  // User CRUD
  // ----------------------------------------------------------------

  static async getUsers(
    search: string | undefined,
    page: number,
    perPage: number,
    prisma: PrismaService,
  ): Promise<PaginatedUsers> {
    const where = search
      ? { OR: [{ name: { contains: search } }, { email: { contains: search } }] }
      : {};

    const [users, total] = await prisma.$transaction([
      prisma.user.findMany({
        where,
        skip: (page - 1) * perPage,
        take: perPage,
        include: {
          roles: {
            include: { role: { include: { rolePermissions: true } } },
          },
        },
      }),
      prisma.user.count({ where }),
    ]);

    const moduleToCategory = await Role.buildModuleToCategoryMap(prisma);
    const lastPage = Math.max(1, Math.ceil(total / perPage));

    return {
      users: users.map((u) => ({
        id: u.id,
        name: u.name,
        email: u.email,
        emailVerifiedAt: u.emailVerifiedAt,
        createdAt: u.createdAt,
        updatedAt: u.updatedAt,
        roles: u.roles.map((ur) => {
          const modPerms = User.loadModulePermissionsFromRoles([ur]);
          return {
            id: ur.role.id,
            name: ur.role.name,
            permissions: Role.transformPermissions(modPerms, moduleToCategory),
          };
        }),
      })),
      pagination: { currentPage: page, lastPage, perPage, total },
    };
  }

  static async getUserById(id: bigint, prisma: PrismaService): Promise<UserDetail> {
    const user = await prisma.user.findUnique({
      where: { id },
      include: {
        roles: { include: { role: { include: { rolePermissions: true } } } },
      },
    });

    if (!user) throw new NotFoundException('User not found');

    const modulePermissions = User.loadModulePermissionsFromRoles(user.roles);
    const moduleToCategory = await Role.buildModuleToCategoryMap(prisma);

    return {
      id: user.id,
      name: user.name,
      email: user.email,
      emailVerifiedAt: user.emailVerifiedAt,
      createdAt: user.createdAt,
      updatedAt: user.updatedAt,
      roles: user.roles.map((r) => r.role.name),
      permissions: Role.transformPermissions(modulePermissions, moduleToCategory),
    };
  }

  static async createUser(
    data: {
      name: string;
      email: string;
      password: string;
      role_ids?: bigint[];
    },
    prisma: PrismaService,
  ): Promise<UserDetail> {
    const existing = await prisma.user.findUnique({ where: { email: data.email } });
    if (existing) {
      throw new ConflictException('Email already in use');
    }

    return prisma.$transaction(async (tx) => {
      const hashed = await bcryptjs.hash(data.password, 12);
      const saved = await tx.user.create({
        data: {
          name: data.name,
          email: data.email,
          password: hashed,
          isActive: true,
          failedLoginAttempts: 0,
          roles:
            data.role_ids && data.role_ids.length > 0
              ? { create: data.role_ids.map((roleId) => ({ roleId })) }
              : undefined,
        },
        include: {
          roles: { include: { role: { include: { rolePermissions: true } } } },
        },
      });

      const modulePermissions = User.loadModulePermissionsFromRoles(saved.roles);
      const moduleToCategory = await Role.buildModuleToCategoryMap(prisma);

      return {
        id: saved.id,
        name: saved.name,
        email: saved.email,
        emailVerifiedAt: saved.emailVerifiedAt,
        createdAt: saved.createdAt,
        updatedAt: saved.updatedAt,
        roles: saved.roles.map((r) => r.role.name),
        permissions: Role.transformPermissions(modulePermissions, moduleToCategory),
      };
    });
  }

  static async updateUserById(
    id: bigint,
    data: {
      name: string;
      email: string;
      password?: string | null;
      role_ids?: bigint[];
    },
    prisma: PrismaService,
  ): Promise<UserDetail> {
    const user = await prisma.user.findUnique({ where: { id } });
    if (!user) throw new NotFoundException('User not found');

    return prisma.$transaction(async (tx) => {
      const updateData: { name: string; email: string; password?: string } = {
        name: data.name,
        email: data.email,
      };

      if (data.password) {
        updateData.password = await bcryptjs.hash(data.password, 12);
      }

      if (data.role_ids !== undefined) {
        await tx.userRole.deleteMany({ where: { userId: id } });
        if (data.role_ids.length > 0) {
          await tx.userRole.createMany({
            data: data.role_ids.map((roleId) => ({ userId: id, roleId })),
          });
        }
      }

      const saved = await tx.user.update({
        where: { id },
        data: updateData,
        include: {
          roles: { include: { role: { include: { rolePermissions: true } } } },
        },
      });

      const modulePermissions = User.loadModulePermissionsFromRoles(saved.roles);
      const moduleToCategory = await Role.buildModuleToCategoryMap(prisma);

      return {
        id: saved.id,
        name: saved.name,
        email: saved.email,
        emailVerifiedAt: saved.emailVerifiedAt,
        createdAt: saved.createdAt,
        updatedAt: saved.updatedAt,
        roles: saved.roles.map((r) => r.role.name),
        permissions: Role.transformPermissions(modulePermissions, moduleToCategory),
      };
    });
  }

  static async deleteUserById(id: bigint, prisma: PrismaService): Promise<void> {
    const user = await prisma.user.findUnique({
      where: { id },
      include: { roles: { include: { role: true } } },
    });
    if (!user) throw new NotFoundException('User not found');

    if (user.roles.some((r) => r.role.name === 'super-admin')) {
      throw new ForbiddenException('Cannot delete super-admin user');
    }

    await prisma.user.delete({ where: { id } });
  }

  static async assignRolesToUser(
    userId: bigint,
    roleIds: bigint[],
    prisma: PrismaService,
  ): Promise<UserDetail> {
    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundException('User not found');

    return prisma.$transaction(async (tx) => {
      await tx.userRole.deleteMany({ where: { userId } });
      if (roleIds.length > 0) {
        await tx.userRole.createMany({
          data: roleIds.map((roleId) => ({ userId, roleId })),
        });
      }

      const saved = await tx.user.findUniqueOrThrow({
        where: { id: userId },
        include: {
          roles: { include: { role: { include: { rolePermissions: true } } } },
        },
      });

      const modulePermissions = User.loadModulePermissionsFromRoles(saved.roles);
      const moduleToCategory = await Role.buildModuleToCategoryMap(prisma);

      return {
        id: saved.id,
        name: saved.name,
        email: saved.email,
        emailVerifiedAt: saved.emailVerifiedAt,
        createdAt: saved.createdAt,
        updatedAt: saved.updatedAt,
        roles: saved.roles.map((r) => r.role.name),
        permissions: Role.transformPermissions(modulePermissions, moduleToCategory),
      };
    });
  }

  static async getMe(userId: bigint, prisma: PrismaService): Promise<AuthObject> {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      include: {
        roles: { include: { role: { include: { rolePermissions: true } } } },
      },
    });
    if (!user) throw new UnauthorizedException('User not found');

    const modulePermissions = User.loadModulePermissionsFromRoles(user.roles);
    const moduleToCategory = await Role.buildModuleToCategoryMap(prisma);
    const categoryPermissions = Role.transformPermissions(modulePermissions, moduleToCategory);

    return User.toAuthObject(user, categoryPermissions);
  }

  // ----------------------------------------------------------------
  // Internal helpers
  // ----------------------------------------------------------------

  static async loadWithRoles(
    email: string,
    prisma: PrismaService,
  ): Promise<UserWithRoles | null> {
    return prisma.user.findUnique({
      where: { email },
      include: {
        roles: { include: { role: { include: { rolePermissions: true } } } },
      },
    });
  }

  static async loadWithRolesById(
    id: bigint,
    prisma: PrismaService,
  ): Promise<UserWithRoles | null> {
    return prisma.user.findUnique({
      where: { id },
      include: {
        roles: { include: { role: { include: { rolePermissions: true } } } },
      },
    });
  }

  private static loadModulePermissionsFromRoles(
    roles: { role: { rolePermissions: { permissions: unknown }[] } }[],
  ): Record<string, string[]> {
    const merged: Record<string, string[]> = {};
    for (const ur of roles) {
      for (const rp of ur.role.rolePermissions) {
        const perms =
          typeof rp.permissions === 'string'
            ? (JSON.parse(rp.permissions) as Record<string, string[]>)
            : (rp.permissions as Record<string, string[]>);
        for (const [mod, slugs] of Object.entries(perms)) {
          if (!merged[mod]) merged[mod] = [];
          merged[mod] = [...new Set([...merged[mod]!, ...slugs])];
        }
      }
    }
    return merged;
  }
}
