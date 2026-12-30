import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import {
  HttpException,
  HttpStatus,
  Injectable,
  type OnModuleInit,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Person } from '@tarnfield/shared';
import { eq } from 'drizzle-orm';
import { type Env, NodeEnv } from '../config/env.js';
import { type Database, InjectDb } from '../database/database.module.js';
import { people } from '../database/schema.js';
import { DEMO_PEOPLE } from './demo-people.js';

const COOKIE = 'tarnfield_session';
const HOURS = 12;
const MAX_TRIES = 10;
const TRIES_WINDOW_MS = 5 * 60_000;
const digest = (s: string) => createHash('sha256').update(s).digest();

@Injectable()
export class AuthService implements OnModuleInit {
  private readonly tries = new Map<string, { n: number; until: number }>();
  constructor(
    @InjectDb() private readonly db: Database,
    private readonly config: ConfigService<Env, true>,
  ) {}

  async onModuleInit() {
    await this.db.insert(people).values(DEMO_PEOPLE).onConflictDoNothing();
  }

  async signIn(
    personId: string,
    password: string,
    ip: string,
  ): Promise<{ person: Person; cookie: string }> {
    const now = Date.now();
    if (this.tries.size > 10_000) this.tries.clear();
    const t = this.tries.get(ip);
    const n = t && t.until > now ? t.n : 0;
    if (n >= MAX_TRIES)
      throw new HttpException('Too many tries. Wait a few minutes.', HttpStatus.TOO_MANY_REQUESTS);
    const [person] = await this.db.select().from(people).where(eq(people.id, personId));
    if (
      !timingSafeEqual(
        digest(password),
        digest(this.config.get('DEMO_PASSWORD', { infer: true })),
      ) ||
      !person
    ) {
      this.tries.set(ip, { n: n + 1, until: now + TRIES_WINDOW_MS });
      throw new UnauthorizedException('That password is not right.');
    }
    this.tries.delete(ip);
    const body = `${person.id}.${now + HOURS * 3_600_000}`;
    return { person, cookie: this.header(`${body}.${this.sign(body)}`, HOURS * 3600) };
  }
  signOutCookie = () => this.header('', 0);
  private header(value: string, maxAge: number) {
    const secure = this.config.get('NODE_ENV', { infer: true }) === NodeEnv.production;
    return `${COOKIE}=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${secure ? '; Secure' : ''}`;
  }
  private sign = (body: string) =>
    createHmac('sha256', this.config.get('SESSION_SECRET', { infer: true }))
      .update(body)
      .digest('base64url');

  async personFrom(cookies: string | undefined): Promise<Person | null> {
    const token = cookies
      ?.split(/;\s*/)
      .find((c) => c.startsWith(`${COOKIE}=`))
      ?.slice(COOKIE.length + 1);
    const [id, expires, mac] = token?.split('.') ?? [];
    if (!id || !expires || !mac) return null;
    if (
      !timingSafeEqual(digest(mac), digest(this.sign(`${id}.${expires}`))) ||
      Number(expires) < Date.now()
    )
      return null;
    const [person] = await this.db.select().from(people).where(eq(people.id, id));
    return person ?? null;
  }
}
