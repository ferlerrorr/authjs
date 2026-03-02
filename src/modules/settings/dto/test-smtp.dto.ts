import { IsEmail, IsNotEmpty } from 'class-validator';

export class TestSmtpDto {
  @IsEmail({}, { message: 'A valid recipient email is required' })
  @IsNotEmpty()
  readonly to!: string;
}
