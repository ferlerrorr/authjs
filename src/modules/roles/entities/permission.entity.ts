// Permission is accessed exclusively via PrismaService.
// This file is kept as a type-only reference.
export class Permission {
  readonly id!: bigint;
  readonly permission!: string;
  readonly module!: Record<string, string[]>;
  readonly createdAt!: Date;
  readonly updatedAt!: Date;
}
