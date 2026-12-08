import { Body, Controller, Get, HttpCode, Post, Req, Res, UnauthorizedException } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { authenticator } from 'otplib';
import { z } from 'zod';
import { decrypt, encrypt, verifyPassword } from '@mk/shared';
import { AuditService, CurrentUser, Public, SESSION_COOKIE, SessionUser, parse } from './common';
import { config } from './config';
import { PrismaService } from './prisma.service';

const loginSchema = z.object({ email: z.string().email(), password: z.string().min(1) });
const codeSchema = z.object({ code: z.string().regex(/^\d{6}$/) });

@Controller('auth')
export class AuthController {
  constructor(private prisma: PrismaService, private audit: AuditService) {}

  private setSession(res: Response, userId: string, stage: 'full' | 'totp') {
    const token = jwt.sign({ sub: userId, stage }, config.jwtSecret, { expiresIn: stage === 'full' ? '12h' : '5m' });
    res.cookie(SESSION_COOKIE, token, {
      httpOnly: true, sameSite: 'strict', secure: config.cookieSecure, path: '/',
      maxAge: stage === 'full' ? 12 * 3600_000 : 5 * 60_000,
    });
  }

  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('login')
  @HttpCode(200)
  async login(@Body() body: unknown, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const { email, password } = parse(loginSchema, body);
    const user = await this.prisma.user.findUnique({ where: { email: email.toLowerCase() } });
    if (!user || !user.isActive || !verifyPassword(password, user.passwordHash)) {
      await this.audit.log(null, 'login_failed', 'user', null, undefined, { email }, req.ip);
      throw new UnauthorizedException('E-posta veya parola hatalı');
    }
    if (user.totpEnabled) {
      this.setSession(res, user.id, 'totp');
      return { requires2fa: true };
    }
    this.setSession(res, user.id, 'full');
    await this.prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
    await this.audit.log(user.id, 'login', 'user', user.id, undefined, undefined, req.ip);
    return { requires2fa: false };
  }

  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('2fa/verify')
  @HttpCode(200)
  async verify2fa(@Body() body: unknown, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const { code } = parse(codeSchema, body);
    const token = req.cookies?.[SESSION_COOKIE];
    if (!token) throw new UnauthorizedException();
    let payload: { sub: string; stage: string };
    try { payload = jwt.verify(token, config.jwtSecret) as { sub: string; stage: string }; } catch { throw new UnauthorizedException(); }
    if (payload.stage !== 'totp') throw new UnauthorizedException();
    const user = await this.prisma.user.findUnique({ where: { id: payload.sub } });
    if (!user?.totpSecretEnc || !authenticator.check(code, decrypt(user.totpSecretEnc, config.encryptionKey))) {
      throw new UnauthorizedException('Kod hatalı');
    }
    this.setSession(res, user.id, 'full');
    await this.audit.log(user.id, 'login', 'user', user.id, undefined, { twoFactor: true }, req.ip);
    return { ok: true };
  }

  @Post('logout')
  @HttpCode(200)
  logout(@Res({ passthrough: true }) res: Response) {
    res.clearCookie(SESSION_COOKIE, { path: '/' });
    return { ok: true };
  }

  @Get('me')
  me(@CurrentUser() user: SessionUser) {
    return user;
  }

  @Post('2fa/setup')
  async setup2fa(@CurrentUser() user: SessionUser) {
    const secret = authenticator.generateSecret();
    await this.prisma.user.update({ where: { id: user.id }, data: { totpSecretEnc: encrypt(secret, config.encryptionKey), totpEnabled: false } });
    return { secret, otpauthUrl: authenticator.keyuri(user.email, 'Musteri Kazanim', secret) };
  }

  @Post('2fa/enable')
  @HttpCode(200)
  async enable2fa(@CurrentUser() user: SessionUser, @Body() body: unknown) {
    const { code } = parse(codeSchema, body);
    const u = await this.prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    if (!u.totpSecretEnc || !authenticator.check(code, decrypt(u.totpSecretEnc, config.encryptionKey))) {
      throw new UnauthorizedException('Kod hatalı');
    }
    await this.prisma.user.update({ where: { id: user.id }, data: { totpEnabled: true } });
    await this.audit.log(user.id, 'enable_2fa', 'user', user.id);
    return { ok: true };
  }
}
