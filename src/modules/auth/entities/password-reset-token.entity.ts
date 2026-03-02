import * as bcryptjs from 'bcryptjs';
import { randomUUID } from 'crypto';
import type { PrismaService } from '../../../database/prisma.service.js';

export interface PasswordResetResult {
  readonly plainToken: string;
}

export class PasswordResetToken {
  static async createToken(
    email: string,
    prisma: PrismaService,
  ): Promise<PasswordResetResult> {
    return prisma.$transaction(async (tx) => {
      await tx.passwordResetToken.deleteMany({ where: { email } });

      const plain = randomUUID();
      const hashed = await bcryptjs.hash(plain, 10);

      await tx.passwordResetToken.create({ data: { email, token: hashed } });

      return { plainToken: plain };
    });
  }

  static async validate(
    email: string,
    plainToken: string,
    prisma: PrismaService,
  ): Promise<boolean> {
    const record = await prisma.passwordResetToken.findUnique({ where: { email } });
    if (!record) return false;

    const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000);
    if (record.createdAt < oneHourAgo) return false;

    return bcryptjs.compare(plainToken, record.token);
  }

  static async deleteByEmail(email: string, prisma: PrismaService): Promise<void> {
    await prisma.$transaction(async (tx) => {
      await tx.passwordResetToken.deleteMany({ where: { email } });
    });
  }
}
