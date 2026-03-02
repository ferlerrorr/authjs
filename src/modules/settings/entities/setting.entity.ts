import type { PrismaService } from '../../../database/prisma.service.js';

export interface SmtpConfig {
  readonly host: string;
  readonly port: number;
  readonly user: string;
  readonly password: string;
  readonly from: string;
}

export interface SmtpConfigPublic {
  readonly host: string;
  readonly port: number;
  readonly user: string;
  readonly from: string;
  // password intentionally omitted from public read
}

export class Setting {
  static async getSmtpConfig(prisma: PrismaService): Promise<SmtpConfigPublic | null> {
    const row = await prisma.setting.findUnique({ where: { key: 'smtp' } });
    if (!row?.value) return null;

    const parsed = JSON.parse(row.value) as Partial<SmtpConfig>;
    if (!parsed.host) return null;

    return {
      host: parsed.host,
      port: parsed.port ?? 587,
      user: parsed.user ?? '',
      from: parsed.from ?? parsed.user ?? '',
    };
  }

  static async saveSmtpConfig(config: SmtpConfig, prisma: PrismaService): Promise<SmtpConfigPublic> {
    const value = JSON.stringify(config);

    await prisma.setting.upsert({
      where:  { key: 'smtp' },
      create: { key: 'smtp', value },
      update: { value },
    });

    return {
      host: config.host,
      port: config.port,
      user: config.user,
      from: config.from,
    };
  }
}
