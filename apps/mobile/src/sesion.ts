/**
 * Sesión del usuario en memoria.
 *
 * La llena el login con lo que devuelve POST /api/auth/login. El backend identifica al
 * residente por su token (el token trae su becadoId), así que la app no necesita guardar
 * ni enviar el id del residente.
 *
 * Vive solo en memoria: al cerrar la app hay que volver a iniciar sesión.
 */
export type Rol = 'admin' | 'consulta' | 'proveedor' | 'residente';

export interface Sesion {
  token: string;
  rol: Rol;
  /** Ficha del becado vinculada a la cuenta (solo residentes). */
  becadoId: number | null;
  /**
   * true => entró con una contraseña temporal (o la que puso el admin): debe elegir una propia antes
   * de usar la app. El backend rechaza cualquier otra acción con este token.
   */
  debeCambiarClave: boolean;
}

let sesion: Sesion | null = null;

export function iniciarSesion(datos: Sesion) {
  sesion = datos;
}

/** Después de cambiar la contraseña: el backend entrega un token nuevo, ya sin el cambio obligatorio. */
export function actualizarToken(token: string) {
  if (sesion) sesion = { ...sesion, token, debeCambiarClave: false };
}

export function cerrarSesion() {
  sesion = null;
}

export function obtenerSesion(): Sesion | null {
  return sesion;
}

export function obtenerToken(): string | null {
  return sesion?.token ?? null;
}

/** Id de la cuenta con sesión, leído del token (sin verificar la firma: eso lo hace el backend). */
export function idUsuarioSesion(): number | null {
  try {
    const cuerpo = sesion?.token.split('.')[1]?.replace(/-/g, '+').replace(/_/g, '/');
    return cuerpo ? ((JSON.parse(atob(cuerpo)) as { sub?: number }).sub ?? null) : null;
  } catch {
    return null;
  }
}
