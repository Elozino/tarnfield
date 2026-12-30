import {
  createParamDecorator,
  type ExecutionContext,
  SetMetadata,
  UnauthorizedException,
} from '@nestjs/common';
import type { Permission, Person } from '@tarnfield/shared';
import type { Request } from 'express';

export type SignedInRequest = Request & { person?: Person };

export const IS_PUBLIC = 'auth:isPublic';
/** Routes need a signed-in person by default; this opts a route out. */
export const Public = () => SetMetadata(IS_PUBLIC, true);

export const NEEDS = 'auth:needs';
/** Only roles with this permission can call the route. */
export const Needs = (permission: Permission) => SetMetadata(NEEDS, permission);

export const CurrentPerson = createParamDecorator((_: unknown, ctx: ExecutionContext): Person => {
  const { person } = ctx.switchToHttp().getRequest<SignedInRequest>();
  if (!person) throw new UnauthorizedException();
  return person;
});
