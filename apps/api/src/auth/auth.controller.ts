import { Body, Controller, Delete, Get, HttpCode, Post, Req, Res } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { type Session, type SignInInput, SignInSchema } from '@tarnfield/shared';
import type { Request, Response } from 'express';
import { ZodValidationPipe } from '../common/zod-validation.pipe.js';
import { AgentMode, type Env } from '../config/env.js';
import { AuthService } from './auth.service.js';
import { Public } from './decorators.js';
import { DEMO_PEOPLE } from './demo-people.js';

const SET_COOKIE = 'Set-Cookie';

@Controller()
@Public()
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  @Get('people')
  people() {
    return DEMO_PEOPLE;
  }

  @Get('session')
  async session(@Req() request: Request): Promise<Session> {
    const scripted = this.config.get('AGENT_MODE', { infer: true }) === AgentMode.scripted;
    return {
      person: await this.auth.personFrom(request.headers.cookie),
      scripted,
      aiReady: scripted || !!this.config.get('ANTHROPIC_API_KEY', { infer: true }),
    };
  }

  @Post('session')
  @HttpCode(204)
  async signIn(
    @Body(new ZodValidationPipe(SignInSchema)) body: SignInInput,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    const { cookie } = await this.auth.signIn(body.personId, body.password, request.ip ?? '');
    response.setHeader(SET_COOKIE, cookie);
  }

  @Delete('session')
  @HttpCode(204)
  signOut(@Res({ passthrough: true }) response: Response) {
    response.setHeader(SET_COOKIE, this.auth.signOutCookie());
  }
}
