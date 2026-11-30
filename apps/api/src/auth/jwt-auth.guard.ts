import { CanActivate, ExecutionContext, ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import type { Request } from 'express';
import { IS_PUBLIC, PERMITE_CAMBIO_CLAVE } from '../common/roles.js';
import type { JwtPayload } from './jwt-payload.js';

/** Mensaje fijo: los clientes (web y móvil) lo reconocen para llevar a la pantalla de cambio. */
export const MENSAJE_DEBE_CAMBIAR_CLAVE = 'Debes cambiar tu contraseña antes de continuar.';

/**
 * Guard global: toda ruta exige token salvo las marcadas con @Public().
 * Un token con cc (entró con contraseña temporal) solo sirve en rutas con @PermiteCambioClave().
 */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwt: JwtService,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const objetivos = [ctx.getHandler(), ctx.getClass()];
    if (this.reflector.getAllAndOverride<boolean | undefined>(IS_PUBLIC, objetivos)) return true;

    const req = ctx.switchToHttp().getRequest<Request & { user?: JwtPayload }>();
    const [tipo, token] = req.headers.authorization?.split(' ') ?? [];
    if (tipo !== 'Bearer' || !token) throw new UnauthorizedException('Falta el token');

    try {
      req.user = await this.jwt.verifyAsync<JwtPayload>(token, { algorithms: ['HS256'] });
    } catch {
      throw new UnauthorizedException('Token inválido o expirado');
    }

    if (req.user.cc && !this.reflector.getAllAndOverride<boolean | undefined>(PERMITE_CAMBIO_CLAVE, objetivos)) {
      throw new ForbiddenException(MENSAJE_DEBE_CAMBIAR_CLAVE);
    }
    return true;
  }
}
