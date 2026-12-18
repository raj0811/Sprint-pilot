import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { Request } from 'express';
import { AuthService } from './auth.service.js';
import { JwtAuthGuard } from './jwt-auth.guard.js';

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('register')
  register(
    @Body() body: { name?: unknown; email?: unknown; password?: unknown },
  ) {
    const name = requiredString(body.name, 'name');
    const email = requiredString(body.email, 'email');
    const password = requiredString(body.password, 'password');
    if (
      name.trim().length > 100 ||
      !/^\S+@\S+\.\S+$/.test(email) ||
      password.length < 12 ||
      password.length > 128
    ) {
      throw new BadRequestException(
        'Provide a valid name and email and a password between 12 and 128 characters.',
      );
    }
    return this.authService.register(name, email, password);
  }

  @Post('login')
  login(@Body() body: { email?: unknown; password?: unknown }) {
    return this.authService.login(
      requiredString(body.email, 'email'),
      requiredString(body.password, 'password'),
    );
  }

  @Get('me')
  @UseGuards(JwtAuthGuard)
  me(@Req() request: Request & { user?: { sub: string; email: string } }) {
    return { id: request.user!.sub, email: request.user!.email };
  }
}

function requiredString(value: unknown, field: string): string {
  if (typeof value !== 'string' || !value.trim())
    throw new BadRequestException(`${field} is required.`);
  return value;
}
