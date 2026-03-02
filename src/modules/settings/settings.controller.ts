import { Body, Controller, Get, Post, Put, UseGuards } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service.js';
import { MailService } from '../../common/mail/mail.service.js';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard.js';
import { Setting } from './entities/setting.entity.js';
import { UpdateSmtpDto } from './dto/update-smtp.dto.js';
import { TestSmtpDto } from './dto/test-smtp.dto.js';

@Controller('settings')
@UseGuards(JwtAuthGuard)
export class SettingsController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly mailService: MailService,
  ) {}

  @Get('smtp')
  async getSmtp() {
    return Setting.getSmtpConfig(this.prisma);
  }

  @Put('smtp')
  async updateSmtp(@Body() dto: UpdateSmtpDto) {
    return Setting.saveSmtpConfig(
      {
        host:     dto.host,
        port:     dto.port,
        user:     dto.user ?? '',
        password: dto.password ?? '',
        from:     dto.from,
      },
      this.prisma,
    );
  }

  @Post('smtp/test')
  async testSmtp(@Body() dto: TestSmtpDto) {
    await this.mailService.send(this.prisma, {
      to:      dto.to,
      subject: 'Test Email from AuthJS',
      html:    '<h2>SMTP is working!</h2><p>Your email configuration is set up correctly.</p>',
    });
    return { message: 'Test email sent to ' + dto.to };
  }
}
