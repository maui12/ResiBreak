import { CanActivate, ExecutionContext, ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import type { Request } from 'express';
import { Repository } from 'typeorm';
import { IS_PUBLIC, PERMITE_CAMBIO_CLAVE } from '../common/roles.js';
import type { JwtPayload } from './jwt-payload.js';
import { Usuario } from './usuario.entity.js';

/** Mensaje fijo: los clientes (web y móvil) lo reconocen para llevar a la pantalla de cambio. */
export const MENSAJE_DEBE_CAMBIAR_CLAVE = 'Debes cambiar tu contraseña antes de continuar.';
export const MENSAJE_SESION_REVOCADA = 'Tu sesión ya no es válida. Vuelve a iniciar sesión.';

/**
 * Guard global: toda ruta exige token salvo las marcadas con @Public().
 *
 * Además de la firma, revisa la cuenta en la BD (una consulta por clave primaria): si fue eliminada o
 * desactivada, si cambió su rol o si subió su versión de sesión (por ejemplo, al cambiar la
 * contraseña), el token deja de servir aunque no haya vencido.
 *
 * Un token con cc (entró con contraseña temporal) solo sirve en rutas con @PermiteCambioClave().
 */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwt: JwtService,
    @InjectRepository(Usuario) private readonly usuarios: Repository<Usuario>,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const objetivos = [ctx.getHandler(), ctx.getClass()];
    if (this.reflector.getAllAndOverride<boolean | undefined>(IS_PUBLIC, objetivos)) return true;

    const req = ctx.switchToHttp().getRequest<Request & { user?: JwtPayload }>();
    const [tipo, token] = req.headers.authorization?.split(' ') ?? [];
    if (tipo !== 'Bearer' || !token) throw new UnauthorizedException('Falta el token');

    let payload: JwtPayload;
    try {
      payload = await this.jwt.verifyAsync<JwtPayload>(token, { algorithms: ['HS256'] });
    } catch {
      throw new UnauthorizedException('Token inválido o expirado');
    }

    const cuenta = await this.usuarios.findOne({
      where: { id: payload.sub },
      select: { id: true, activo: true, rol: true, versionToken: true },
    });
    if (!cuenta || !cuenta.activo || cuenta.rol !== payload.rol || cuenta.versionToken !== (payload.v ?? 0)) {
      throw new UnauthorizedException(MENSAJE_SESION_REVOCADA);
    }
    req.user = payload;

    if (payload.cc && !this.reflector.getAllAndOverride<boolean | undefined>(PERMITE_CAMBIO_CLAVE, objetivos)) {
      throw new ForbiddenException(MENSAJE_DEBE_CAMBIAR_CLAVE);
    }
    return true;
  }
}
