import type { Rol } from '../common/roles.js';

export interface JwtPayload {
  sub: number;
  rol: Rol;
  becadoId: number | null;
  hospitalId: number | null;
  /**
   * "Cambio de clave": true => entró con una contraseña temporal y debe elegir una propia. Con este
   * token solo puede usar las rutas marcadas con @PermiteCambioClave() (ver jwt-auth.guard.ts).
   */
  cc?: true;
}
