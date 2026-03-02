import { IsArray, IsNumber } from 'class-validator';

export class AssignRolesDto {
  @IsArray()
  @IsNumber({}, { each: true })
  readonly role_ids!: number[];
}
