// Social account is accessed exclusively via PrismaService in user.entity.ts.
// This file is kept as a type-only reference for consumers that import SocialAccount.
export class SocialAccount {
  readonly id!: bigint;
  readonly userId!: bigint;
  readonly provider!: string;
  readonly providerUserId!: string;
  readonly createdAt!: Date;
}
