import { IsNotEmpty, IsNumber, IsString } from 'class-validator';

export class RefreshDto {
  @IsNumber()
  @IsNotEmpty({ message: 'User ID is required' })
  readonly userId!: number;

  @IsString()
  @IsNotEmpty({ message: 'Refresh token is required' })
  readonly refreshToken!: string;
}
