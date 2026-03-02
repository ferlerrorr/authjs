import { IsEmail, IsInt, IsOptional, IsString, Max, Min, IsNotEmpty } from 'class-validator';

export class UpdateSmtpDto {
  @IsString()
  @IsNotEmpty({ message: 'Host is required' })
  readonly host!: string;

  @IsInt()
  @Min(1)
  @Max(65535)
  readonly port!: number;

  @IsString()
  @IsOptional()
  readonly user?: string;

  @IsString()
  @IsOptional()
  readonly password?: string;

  @IsString()
  @IsNotEmpty({ message: 'From address is required' })
  readonly from!: string;
}
