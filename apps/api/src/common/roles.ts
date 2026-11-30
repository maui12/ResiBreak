import { SetMetadata } from '@nestjs/common';

export enum Rol {
  ADMIN = 'admin',
  CONSULTA = 'consulta',
  PROVEEDOR = 'proveedor',
  RESIDENTE = 'residente',
}

/** Todos los roles (para rutas que puede usar cualquier persona con sesión). */
export const TODOS_LOS_ROLES = Object.values(Rol);

export const IS_PUBLIC = 'isPublic';
/** Marca una ruta como pública (sin token). Todo lo demás exige login. */
export const Public = () => SetMetadata(IS_PUBLIC, true);

export const ROLES_KEY = 'roles';
/** Restringe una ruta a ciertos roles. Sin @Roles, solo entra el ADMIN. */
export const Roles = (...roles: Rol[]) => SetMetadata(ROLES_KEY, roles);

export const PERMITE_CAMBIO_CLAVE = 'permiteCambioClave';
/**
 * Ruta que se puede usar con un token de "debe cambiar la contraseña" (cc). Todas las demás
 * responden 403 hasta que la persona elija su contraseña.
 */
export const PermiteCambioClave = () => SetMetadata(PERMITE_CAMBIO_CLAVE, true);
