import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Request } from 'express';
import { PERMISSION_KEY } from '../decorators/require-permission.decorator.js';
import { User } from '../../modules/users/entities/user.entity.js';

type UserWithRoles = NonNullable<Awaited<ReturnType<typeof User.loadWithRolesById>>>;

@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const required = this.reflector.getAllAndOverride<string | undefined>(
      PERMISSION_KEY,
      [context.getHandler(), context.getClass()],
    );

    if (!required) return true;

    const request = context
      .switchToHttp()
      .getRequest<Request & { user: UserWithRoles }>();
    const user = request.user;

    if (!user || !User.hasPermission(user, required)) {
      throw new ForbiddenException('Insufficient permissions');
    }

    return true;
  }
}
