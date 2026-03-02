import { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

type PermissionModule = Record<string, string[]>;

interface PermissionCategory {
  readonly permission: string;
  readonly module: PermissionModule;
}

function slugify(name: string): string {
  return name.toLowerCase().replace(/[\s_]+/g, '-');
}

// ---------------------------------------------------------------------------
// Auth / user management permissions only
// ---------------------------------------------------------------------------

const permissionsData: readonly PermissionCategory[] = [
  {
    permission: 'user_management',
    module: {
      users: [
        'users.view',
        'users.create',
        'users.edit',
        'users.update',
        'users.delete',
      ],
      roles: ['roles.view', 'roles.manage'],
    },
  },
  {
    permission: 'settings',
    module: {
      system: ['settings.view', 'settings.update', 'settings.manage'],
    },
  },
];

const roleNames = ['admin', 'manager', 'user'] as const;

// ---------------------------------------------------------------------------
// Seed steps
// ---------------------------------------------------------------------------

async function truncateRbacTables(): Promise<void> {
  await prisma.userRole.deleteMany();
  await prisma.rolePermission.deleteMany();
  await prisma.permission.deleteMany();
  await prisma.role.deleteMany();
  console.log('Truncated all RBAC-related tables.');
}

async function createPermissions(): Promise<void> {
  for (const category of permissionsData) {
    await prisma.permission.create({
      data: { permission: category.permission, module: category.module },
    });
  }
  console.log(`Created ${permissionsData.length} permission categories.`);
}

async function createRoles(): Promise<void> {
  for (const name of roleNames) {
    await prisma.role.create({ data: { name, slug: slugify(name) } });
  }
  console.log(`Created ${roleNames.length} roles: ${roleNames.join(', ')}.`);
}

async function assignPermissionsToRoles(): Promise<void> {
  const allPermissionRecords = await prisma.permission.findMany();

  const allPermissions: PermissionModule = {};
  for (const record of allPermissionRecords) {
    Object.assign(allPermissions, record.module as PermissionModule);
  }

  const findRole = async (name: string) =>
    prisma.role.findFirstOrThrow({ where: { name } });

  // Admin: all permissions
  const adminRole = await findRole('admin');
  await prisma.rolePermission.create({
    data: { roleId: adminRole.id, permissions: allPermissions },
  });
  console.log("Assigned all permissions to 'admin' role.");

  // Manager: view + manage users and roles, view settings
  const managerRole = await findRole('manager');
  await prisma.rolePermission.create({
    data: {
      roleId: managerRole.id,
      permissions: {
        users: ['users.view', 'users.create', 'users.edit', 'users.update'],
        roles: ['roles.view'],
        system: ['settings.view'],
      } satisfies PermissionModule,
    },
  });
  console.log("Assigned permissions to 'manager' role.");

  // User: view only
  const userRole = await findRole('user');
  await prisma.rolePermission.create({
    data: {
      roleId: userRole.id,
      permissions: {
        users: ['users.view'],
        roles: ['roles.view'],
        system: ['settings.view'],
      } satisfies PermissionModule,
    },
  });
  console.log("Assigned permissions to 'user' role.");
}

async function createAdminUser(): Promise<void> {
  // Default password: Admin@123 -- change after first login
  const hashedPassword = await bcrypt.hash('Admin@123', 12);

  const adminUser = await prisma.user.upsert({
    where: { email: 'admin@socia.com' },
    update: { name: 'Admin', password: hashedPassword, emailVerifiedAt: new Date(), isActive: true },
    create: { name: 'Admin', email: 'admin@socia.com', password: hashedPassword, emailVerifiedAt: new Date(), isActive: true },
  });

  const adminRole = await prisma.role.findFirstOrThrow({ where: { name: 'admin' } });

  await prisma.userRole.upsert({
    where: { userId_roleId: { userId: adminUser.id, roleId: adminRole.id } },
    update: {},
    create: { userId: adminUser.id, roleId: adminRole.id },
  });

  console.log(`Admin user created/updated: ${adminUser.email}`);
}

// ---------------------------------------------------------------------------
// Entry point
// ---------------------------------------------------------------------------

async function main(): Promise<void> {
  console.log('Starting auth seeder...');

  await truncateRbacTables();
  await createPermissions();
  await createRoles();
  await assignPermissionsToRoles();
  await createAdminUser();

  console.log('Auth seeding completed successfully.');
}

main()
  .catch((error: unknown) => {
    console.error(error);
    process.exit(1);
  })
  .finally(() => {
    void prisma.$disconnect();
  });
