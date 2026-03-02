import {
  IsArray,
  IsNotEmpty,
  IsOptional,
  IsString,
  MinLength,
} from 'class-validator';

export class CreateRoleDto {
  @IsString()
  @IsNotEmpty({ message: 'Role name is required' })
  readonly name!: string;

  @IsString()
  @IsNotEmpty({ message: 'Role slug is required' })
  readonly slug!: string;

  @IsOptional()
  @IsString()
  readonly description?: string;

  @IsArray()
  @MinLength(1, { each: true })
  @IsString({ each: true })
  readonly permission_ids!: string[];
}
