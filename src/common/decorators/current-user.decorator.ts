import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import { Request } from 'express';
import { User } from '../../modules/users/entities/user.entity.js';

type UserWithRoles = NonNullable<Awaited<ReturnType<typeof User.loadWithRolesById>>>;

export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): UserWithRoles => {
    const request = ctx.switchToHttp().getRequest<Request & { user: UserWithRoles }>();
    return request.user;
  },
);
