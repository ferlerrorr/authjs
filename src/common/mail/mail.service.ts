import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as nodemailer from 'nodemailer';
import type { PrismaService } from '../../database/prisma.service.js';

export interface SendMailOptions {
  readonly to: string;
  readonly subject: string;
  readonly html: string;
}

interface SmtpConfig {
  readonly host: string;
  readonly port: number;
  readonly user: string;
  readonly password: string;
  readonly from: string;
}

@Injectable()
export class MailService {
  constructor(private readonly config: ConfigService) {}

  async send(
    prisma: PrismaService,
    options: SendMailOptions,
  ): Promise<void> {
    const smtp = await this._resolveSmtp(prisma);

    const transporter = nodemailer.createTransport({
      host:   smtp.host,
      port:   smtp.port,
      secure: smtp.port === 465,
      auth:   smtp.user ? { user: smtp.user, pass: smtp.password } : undefined,
    });

    await transporter.sendMail({
      from:    smtp.from,
      to:      options.to,
      subject: options.subject,
      html:    options.html,
    });
  }

  private async _resolveSmtp(prisma: PrismaService): Promise<SmtpConfig> {
    try {
      const row = await prisma.setting.findUnique({ where: { key: 'smtp' } });
      if (row?.value) {
        const parsed = JSON.parse(row.value) as Partial<SmtpConfig>;
        if (parsed.host) {
          return {
            host:     parsed.host,
            port:     parsed.port ?? 587,
            user:     parsed.user ?? '',
            password: parsed.password ?? '',
            from:     parsed.from ?? parsed.user ?? 'no-reply@example.com',
          };
        }
      }
    } catch {
      // Table may not exist yet or value is invalid JSON -- fall through to env
    }

    return {
      host:     this.config.getOrThrow<string>('MAIL_HOST'),
      port:     this.config.get<number>('MAIL_PORT', 587),
      user:     this.config.get<string>('MAIL_USER', ''),
      password: this.config.get<string>('MAIL_PASSWORD', ''),
      from:     this.config.get<string>('MAIL_FROM', 'no-reply@example.com'),
    };
  }
}
