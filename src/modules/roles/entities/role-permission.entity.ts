// RolePermission is accessed exclusively via PrismaService.
// This file is kept as a type-only reference.
export class RolePermission {
  readonly id!: bigint;
  readonly roleId!: bigint;
  readonly permissions!: Record<string, string[]>;
  readonly createdAt!: Date;
  readonly updatedAt!: Date;
}
