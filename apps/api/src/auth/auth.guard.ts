import {
  type CanActivate,
  type ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { can, type Permission } from '@tarnfield/shared';
import { AuthService } from './auth.service.js';
import { IS_PUBLIC, NEEDS, type SignedInRequest } from './decorators.js';

/** Applied to every route. A route is private unless it is marked `@Public()`. */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly auth: AuthService,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(ctx: ExecutionContext) {
    const targets = [ctx.getHandler(), ctx.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, targets)) return true;

    const request = ctx.switchToHttp().getRequest<SignedInRequest>();
    const person = await this.auth.personFrom(request.headers.cookie);
    if (!person) throw new UnauthorizedException('Sign in to continue.');

    const needed = this.reflector.getAllAndOverride<Permission | undefined>(NEEDS, targets);
    if (needed && !can(person.role, needed)) {
      throw new ForbiddenException('Your role cannot do this.');
    }
    request.person = person;
    return true;
  }
}
