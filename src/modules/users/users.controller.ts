import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service.js';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard.js';
import { PermissionsGuard } from '../../common/guards/permissions.guard.js';
import { RequirePermission } from '../../common/decorators/require-permission.decorator.js';
import { User } from './entities/user.entity.js';
import { CreateUserDto } from './dto/create-user.dto.js';
import { UpdateUserDto } from './dto/update-user.dto.js';
import { AssignRolesDto } from './dto/assign-roles.dto.js';
import { ListUsersDto } from './dto/list-users.dto.js';

@Controller('users')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class UsersController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  @RequirePermission('users.view')
  async index(@Query() query: ListUsersDto) {
    return User.getUsers(query.search, query.page ?? 1, query.per_page ?? 15, this.prisma);
  }

  @Get(':id')
  @RequirePermission('users.view')
  async show(@Param('id') id: string) {
    return User.getUserById(BigInt(id), this.prisma);
  }

  @Post()
  @RequirePermission('users.create')
  async store(@Body() dto: CreateUserDto) {
    return User.createUser(
      { ...dto, role_ids: dto.role_ids?.map(BigInt) },
      this.prisma,
    );
  }

  @Put(':id')
  @RequirePermission('users.update')
  async update(@Param('id') id: string, @Body() dto: UpdateUserDto) {
    return User.updateUserById(
      BigInt(id),
      { ...dto, role_ids: dto.role_ids?.map(BigInt) },
      this.prisma,
    );
  }

  @Delete(':id')
  @RequirePermission('users.delete')
  async destroy(@Param('id') id: string) {
    await User.deleteUserById(BigInt(id), this.prisma);
    return null;
  }

  @Post(':id/roles')
  @RequirePermission('users.update')
  async assignRoles(@Param('id') id: string, @Body() dto: AssignRolesDto) {
    return User.assignRolesToUser(BigInt(id), dto.role_ids.map(BigInt), this.prisma);
  }
}
