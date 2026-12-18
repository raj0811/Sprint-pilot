import {
  ConflictException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHmac, randomBytes, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import type { HydratedDocument } from 'mongoose';
import { DatabaseService } from '../database/database.service.js';
import { User } from '../database/schema/user.schema.js';

const scrypt = promisify(scryptCallback);
const accessTokenLifetimeSeconds = 30 * 24 * 60 * 60;
type JwtClaims = { sub: string; email: string; iat: number; exp: number };

@Injectable()
export class AuthService {
  private readonly jwtSecret: string;

  constructor(
    private readonly databaseService: DatabaseService,
    config: ConfigService,
  ) {
    this.jwtSecret = config.getOrThrow<string>('JWT_SECRET');
  }

  async register(name: string, email: string, password: string) {
    const normalizedEmail = email.trim().toLowerCase();
    if (await this.databaseService.UserSchema.exists({ email: normalizedEmail })) {
      throw new ConflictException('An account with this email already exists.');
    }
    const passwordHash = await this.hashPassword(password);
    try {
      const user = await this.databaseService.UserSchema.create({
        name: name.trim(), email: normalizedEmail, passwordHash,
      });
      return { user: this.publicUser(user), accessToken: this.signToken(user) };
    } catch (error) {
      if (isDuplicateKeyError(error)) {
        throw new ConflictException('An account with this email already exists.');
      }
      throw error;
    }
  }

  async login(email: string, password: string) {
    const user = await this.databaseService.UserSchema.findOne({
      email: email.trim().toLowerCase(),
    }).select('+passwordHash').exec();
    if (!user?.passwordHash || !(await this.verifyPassword(password, user.passwordHash))) {
      throw new UnauthorizedException('Invalid email or password.');
    }
    return { user: this.publicUser(user), accessToken: this.signToken(user) };
  }

  async loginWithGoogle(subject: string, email: string, name: string) {
    const users = this.databaseService.UserSchema;
    const existing = await users.findOne({ googleSubject: subject });
    if (existing) return { user: this.publicUser(existing), accessToken: this.signToken(existing) };
    try {
      const user = await users.create({ name, email, googleSubject: subject });
      return { user: this.publicUser(user), accessToken: this.signToken(user) };
    } catch (error) {
      if (!isDuplicateKeyError(error)) throw error;
      const concurrent = await users.findOne({ googleSubject: subject });
      if (concurrent) return { user: this.publicUser(concurrent), accessToken: this.signToken(concurrent) };
      throw new ConflictException('Sign in with your password, then link Google from Connected apps.');
    }
  }

  verifyToken(token: string): JwtClaims {
    try {
      const [encodedHeader, encodedPayload, signature, extra] = token.split('.');
      if (!encodedHeader || !encodedPayload || !signature || extra !== undefined) throw new Error();
      const header = JSON.parse(Buffer.from(encodedHeader, 'base64url').toString()) as { alg?: string; typ?: string };
      if (header.alg !== 'HS256' || header.typ !== 'JWT') throw new Error();
      const expected = this.signature(`${encodedHeader}.${encodedPayload}`);
      const actualBuffer = Buffer.from(signature, 'base64url');
      const expectedBuffer = Buffer.from(expected, 'base64url');
      if (actualBuffer.length !== expectedBuffer.length || !timingSafeEqual(actualBuffer, expectedBuffer)) throw new Error();
      const claims = JSON.parse(Buffer.from(encodedPayload, 'base64url').toString()) as JwtClaims;
      if (typeof claims.sub !== 'string' || typeof claims.email !== 'string' ||
          typeof claims.exp !== 'number' || claims.exp <= Math.floor(Date.now() / 1000)) throw new Error();
      return claims;
    } catch {
      throw new UnauthorizedException('Invalid or expired access token.');
    }
  }

  private async hashPassword(password: string): Promise<string> {
    const salt = randomBytes(16);
    const derived = (await scrypt(password, salt, 64)) as Buffer;
    return `scrypt$${salt.toString('base64url')}$${derived.toString('base64url')}`;
  }

  private async verifyPassword(password: string, stored: string): Promise<boolean> {
    const [algorithm, saltText, hashText] = stored.split('$');
    if (algorithm !== 'scrypt' || !saltText || !hashText) return false;
    const expected = Buffer.from(hashText, 'base64url');
    const actual = (await scrypt(password, Buffer.from(saltText, 'base64url'), expected.length)) as Buffer;
    return expected.length === actual.length && timingSafeEqual(expected, actual);
  }

  private signToken(user: HydratedDocument<User>) {
    const now = Math.floor(Date.now() / 1000);
    const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
    const payload = Buffer.from(JSON.stringify({
      sub: user._id.toString(),
      email: user.email,
      iat: now,
      exp: now + accessTokenLifetimeSeconds,
    })).toString('base64url');
    const data = `${header}.${payload}`;
    return `${data}.${this.signature(data)}`;
  }

  private signature(value: string) {
    return createHmac('sha256', this.jwtSecret).update(value).digest('base64url');
  }

  private publicUser(user: HydratedDocument<User>) {
    return { id: user._id.toString(), name: user.name, email: user.email };
  }
}

function isDuplicateKeyError(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === 11000;
}
