/**
 * Sesión del usuario en el navegador. El token dura como máximo 8 horas (lo decide el backend).
 * Se guarda en sessionStorage: se borra al cerrar la pestaña y no queda en el equipo.
 */
import type { Rol } from './roles';

const CLAVE_TOKEN = 'resibreak_token';
const CLAVE_ROL = 'resibreak_rol';

function almacen(): Storage | null {
  try {
    return window.sessionStorage;
  } catch {
    return null; // navegación privada estricta o almacenamiento bloqueado
  }
}

export function guardarSesion(token: string, rol: string) {
  almacen()?.setItem(CLAVE_TOKEN, token);
  almacen()?.setItem(CLAVE_ROL, rol.toLowerCase());
}

export const obtenerToken = () => almacen()?.getItem(CLAVE_TOKEN) ?? null;
export const obtenerRol = () => (almacen()?.getItem(CLAVE_ROL) ?? null) as Rol | null;

/** Datos del token (sin verificar la firma: eso lo hace el backend). null si no hay o está mal formado. */
function cuerpoToken(): { exp?: number; cc?: boolean; sub?: number } | null {
  const token = obtenerToken();
  if (!token) return null;
  try {
    const cuerpo = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    return JSON.parse(atob(cuerpo)) as { exp?: number; cc?: boolean; sub?: number };
  } catch {
    return null;
  }
}

/** Hay sesión si hay token y no está vencido. */
export function haySesion(): boolean {
  const cuerpo = cuerpoToken();
  if (!cuerpo || (cuerpo.exp && cuerpo.exp * 1000 <= Date.now())) {
    cerrarSesion();
    return false;
  }
  return true;
}

/**
 * true => entró con una contraseña temporal (o la que puso el admin) y debe elegir una propia antes
 * de usar la app. El backend rechaza cualquier otra acción con ese token.
 */
export const debeCambiarClave = () => cuerpoToken()?.cc === true;

/** Id de la cuenta con sesión (para, por ejemplo, no ofrecer eliminar la propia cuenta). */
export const idSesion = () => cuerpoToken()?.sub ?? null;

export function cerrarSesion() {
  almacen()?.removeItem(CLAVE_TOKEN);
  almacen()?.removeItem(CLAVE_ROL);
}
