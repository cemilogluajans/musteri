import {
  BadRequestException, CanActivate, ExecutionContext, ForbiddenException, Global, Injectable, Module,
  SetMetadata, UnauthorizedException, createParamDecorator,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import jwt from 'jsonwebtoken';
import { z, ZodTypeAny } from 'zod';
import { config } from './config';
import { PrismaService } from './prisma.service';

export const SESSION_COOKIE = 'mk_session';

export interface SessionUser {
  id: string;
  email: string;
  role: string;
  permissions: string[];
}

export const IS_PUBLIC = 'isPublic';
export const Public = () => SetMetadata(IS_PUBLIC, true);
export const PERMISSION = 'permission';
export const RequirePermission = (p: string) => SetMetadata(PERMISSION, p);

export const CurrentUser = createParamDecorator((_: unknown, ctx: ExecutionContext): SessionUser => {
  return ctx.switchToHttp().getRequest().user;
});

export function hasPermission(perms: string[], needed: string): boolean {
  if (perms.includes('*')) return true;
  if (perms.includes(needed)) return true;
  const [area] = needed.split(':');
  return perms.includes(`${area}:*`);
}

/** Her istekte oturum çerezini doğrular; @Public olmayan uç noktalar girişsiz kullanılamaz. */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(private reflector: Reflector, private prisma: PrismaService) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const targets = [ctx.getHandler(), ctx.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, targets)) return true;
    const req = ctx.switchToHttp().getRequest<Request & { user?: SessionUser }>();
    const token = req.cookies?.[SESSION_COOKIE];
    if (!token) throw new UnauthorizedException('Giriş gerekli');
    let payload: { sub: string; stage: string };
    try {
      payload = jwt.verify(token, config.jwtSecret) as { sub: string; stage: string };
    } catch {
      throw new UnauthorizedException('Oturum geçersiz');
    }
    if (payload.stage !== 'full') throw new UnauthorizedException('İki faktörlü doğrulama gerekli');
    const user = await this.prisma.user.findUnique({ where: { id: payload.sub }, include: { role: true } });
    if (!user || !user.isActive) throw new UnauthorizedException('Kullanıcı bulunamadı');
    req.user = { id: user.id, email: user.email, role: user.role.name, permissions: user.role.permissions };
    const needed = this.reflector.getAllAndOverride<string>(PERMISSION, targets);
    if (needed && !hasPermission(user.role.permissions, needed)) throw new ForbiddenException('Yetkiniz yok');
    return true;
  }
}

export function parse<S extends ZodTypeAny>(schema: S, data: unknown): z.infer<S> {
  const r = schema.safeParse(data);
  if (!r.success) throw new BadRequestException(r.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '));
  return r.data;
}

@Injectable()
export class AuditService {
  constructor(private prisma: PrismaService) {}
  async log(userId: string | null, action: string, entity: string, entityId: string | null, before?: unknown, after?: unknown, ip?: string): Promise<void> {
    await this.prisma.auditLog.create({
      data: {
        userId, action, entity, entityId, ip,
        before: before === undefined ? undefined : JSON.parse(JSON.stringify(before)),
        after: after === undefined ? undefined : JSON.parse(JSON.stringify(after)),
      },
    });
  }
}

@Global()
@Module({ providers: [AuditService], exports: [AuditService] })
export class CommonModule {}
