import * as bcryptjs from 'bcryptjs';
import { randomUUID } from 'crypto';
import type { PrismaService } from '../../../database/prisma.service.js';

export interface RefreshTokenPair {
  readonly plainToken: string;
  readonly tokenId: bigint;
}

export class RefreshToken {
  static async generate(
    userId: bigint,
    prisma: PrismaService,
    expiryDays: number = 7,
  ): Promise<RefreshTokenPair> {
    return prisma.$transaction(async (tx) => {
      const plain = randomUUID();
      const hashed = await bcryptjs.hash(plain, 10);
      const expiresAt = new Date();
      expiresAt.setDate(expiresAt.getDate() + expiryDays);

      const saved = await tx.refreshToken.create({
        data: { userId, token: hashed, expiresAt },
      });

      return { plainToken: plain, tokenId: saved.id };
    });
  }

  static async validate(
    userId: bigint,
    plainToken: string,
    prisma: PrismaService,
  ): Promise<{ id: bigint } | null> {
    const tokens = await prisma.refreshToken.findMany({ where: { userId } });

    const now = new Date();
    for (const rt of tokens) {
      if (rt.expiresAt < now) continue;
      const matches = await bcryptjs.compare(plainToken, rt.token);
      if (matches) return { id: rt.id };
    }

    return null;
  }

  static async revokeAll(userId: bigint, prisma: PrismaService): Promise<void> {
    await prisma.refreshToken.deleteMany({ where: { userId } });
  }

  static async revokeOne(id: bigint, prisma: PrismaService): Promise<void> {
    await prisma.refreshToken.delete({ where: { id } });
  }
}
