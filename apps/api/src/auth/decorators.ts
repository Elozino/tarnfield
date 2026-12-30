import {
  createParamDecorator,
  type ExecutionContext,
  SetMetadata,
  UnauthorizedException,
} from '@nestjs/common';
import type { Person, Role } from '@tarnfield/shared';
import type { Request } from 'express';

export type SignedInRequest = Request & { person?: Person };

export const IS_PUBLIC = 'auth:isPublic';
/** Routes need a signed-in person by default; this opts a route out. */
export const Public = () => SetMetadata(IS_PUBLIC, true);

export const ALLOWED_ROLES = 'auth:allowedRoles';
/** Only these roles can call the route. */
export const Roles = (...roles: Role[]) => SetMetadata(ALLOWED_ROLES, roles);

export const CurrentPerson = createParamDecorator((_: unknown, ctx: ExecutionContext): Person => {
  const { person } = ctx.switchToHttp().getRequest<SignedInRequest>();
  if (!person) throw new UnauthorizedException();
  return person;
});
