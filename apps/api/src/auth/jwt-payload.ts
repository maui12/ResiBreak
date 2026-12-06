import type { Rol } from '../common/roles.js';

export interface JwtPayload {
  sub: number;
  rol: Rol;
  becadoId: number | null;
  hospitalId: number | null;
  /**
   * Versión de las sesiones de la cuenta (Usuario.versionToken). Si no coincide con la de la BD, el
   * token fue revocado. Los tokens anteriores a este campo no la traen y cuentan como versión 0.
   */
  v?: number;
  /**
   * "Cambio de clave": true => entró con una contraseña temporal y debe elegir una propia. Con este
   * token solo puede usar las rutas marcadas con @PermiteCambioClave() (ver jwt-auth.guard.ts).
   */
  cc?: true;
}
