import { ConflictException } from '@nestjs/common';
import type { PrismaService } from '../../../database/prisma.service.js';

export interface RoleData {
  readonly id: bigint;
  readonly name: string;
  readonly slug: string;
  readonly description: string | null;
  readonly permissions: Record<string, Record<string, string[]>>;
}

export interface CreateRoleDto {
  readonly name: string;
  readonly slug: string;
  readonly description?: string;
  readonly permission_ids: string[];
}

export class Role {
  readonly id!: bigint;
  readonly name!: string;
  readonly slug!: string;
  readonly description!: string | null;
  readonly createdAt!: Date;
  readonly updatedAt!: Date;

  static async getAllWithPermissions(prisma: PrismaService): Promise<RoleData[]> {
    const roles = await prisma.role.findMany();

    if (roles.length === 0) return [];

    const roleIds = roles.map((r) => r.id);

    const rolePermissions = await prisma.rolePermission.findMany({
      where: { roleId: { in: roleIds } },
    });

    const permMap = new Map<bigint, Record<string, string[]>>();
    for (const rp of rolePermissions) {
      permMap.set(rp.roleId, rp.permissions as Record<string, string[]>);
    }

    const moduleToCategory = await Role.buildModuleToCategoryMap(prisma);

    return roles.map((role) => {
      const modulePerm = permMap.get(role.id) ?? {};
      return {
        id: role.id,
        name: role.name,
        slug: role.slug,
        description: role.description,
        permissions: Role.transformPermissions(modulePerm, moduleToCategory),
      };
    });
  }

  static async createRole(
    dto: CreateRoleDto,
    prisma: PrismaService,
  ): Promise<RoleData> {
    return prisma.$transaction(async (tx) => {
      const existing = await tx.role.findUnique({ where: { name: dto.name } });
      if (existing) {
        throw new ConflictException('Role name already exists');
      }

      const existingSlug = await tx.role.findUnique({ where: { slug: dto.slug } });
      if (existingSlug) {
        throw new ConflictException('Role slug already exists');
      }

      const saved = await tx.role.create({
        data: {
          name: dto.name,
          slug: dto.slug,
          description: dto.description ?? null,
        },
      });

      const modulePermissions = Role.buildModulePermissions(dto.permission_ids);

      await tx.rolePermission.create({
        data: { roleId: saved.id, permissions: modulePermissions },
      });

      const moduleToCategory = await Role.buildModuleToCategoryMap(prisma);

      return {
        id: saved.id,
        name: saved.name,
        slug: saved.slug,
        description: saved.description,
        permissions: Role.transformPermissions(modulePermissions, moduleToCategory),
      };
    });
  }

  static buildModulePermissions(slugs: string[]): Record<string, string[]> {
    const result: Record<string, string[]> = {};
    for (const slug of slugs) {
      if (!slug) continue;
      const module = slug.split('.')[0] ?? 'other';
      if (!result[module]) result[module] = [];
      if (!result[module]!.includes(slug)) {
        result[module]!.push(slug);
      }
    }
    return result;
  }

  static async buildModuleToCategoryMap(
    prisma: PrismaService,
  ): Promise<Record<string, string>> {
    const permissions = await prisma.permission.findMany();
    const map: Record<string, string> = {};
    for (const perm of permissions) {
      const moduleObj =
        typeof perm.module === 'string'
          ? (JSON.parse(perm.module) as Record<string, unknown>)
          : (perm.module as Record<string, unknown>);
      for (const moduleName of Object.keys(moduleObj)) {
        map[moduleName] = perm.permission;
      }
    }
    return map;
  }

  static transformPermissions(
    modulePermissions: Record<string, string[]>,
    moduleToCategory: Record<string, string>,
  ): Record<string, Record<string, string[]>> {
    const result: Record<string, Record<string, string[]>> = {};
    for (const [module, slugs] of Object.entries(modulePermissions)) {
      const category = moduleToCategory[module] ?? 'other';
      if (!result[category]) result[category] = {};
      result[category]![module] = slugs;
    }
    return result;
  }
}
