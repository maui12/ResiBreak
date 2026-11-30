/**
 * Inicio de sesión y contraseñas contra el backend:
 *   POST /api/auth/login          { rut, password }
 *   POST /api/auth/olvide-clave   { rut }                    -> envía una contraseña temporal al correo
 *   POST /api/auth/cambiar-clave  { claveActual?, claveNueva }
 *
 * El backend normaliza el RUT (acepta "12.345.678-5" o "12345678-5"), bloquea la cuenta
 * unos minutos tras varios intentos fallidos y entrega un token que ya trae el rol y,
 * en los residentes, el id de su ficha de becado.
 */
import type { Href } from 'expo-router';

import { mensajeDeError, peticion } from '../api';
import { actualizarToken, cerrarSesion, iniciarSesion, obtenerSesion, type Rol } from '../sesion';

interface RespuestaLogin {
  accessToken: string;
  rol: Rol;
  becadoId: number | null;
  hospitalId: number | null;
  /** true => entró con una contraseña temporal: debe elegir una propia antes de seguir. */
  debeCambiarClave?: boolean;
}

/** Pantalla de inicio de cada rol. */
export const RUTA_INICIAL: Record<Rol, Href> = {
  residente: '/becado/panelBecado',
  admin: '/admin/panelAdmin',
  consulta: '/admin/panelAdmin',
  proveedor: '/proveedor/panelProveedor',
};

export const RUTA_CAMBIAR_CLAVE: Href = '/cambiarClave';

/** Debe coincidir con LARGO_MINIMO_CLAVE de la API (apps/api/src/auth/dto/usuario.dto.ts). */
export const LARGO_MINIMO_CLAVE = 12;

/** Error del login que no viene del servidor (por ejemplo, una cuenta mal configurada). */
export class LoginError extends Error {}

/** Inicia sesión y devuelve la ruta a la que hay que ir. */
export async function iniciarSesionConRut(rut: string, password: string): Promise<Href> {
  cerrarSesion();
  const respuesta = await peticion<RespuestaLogin>('/auth/login', {
    metodo: 'POST',
    cuerpo: { rut: rut.trim(), password },
  });

  const ruta = RUTA_INICIAL[respuesta.rol];
  if (!ruta) throw new LoginError('Tu cuenta tiene un rol que la app no reconoce.');
  if (respuesta.rol === 'residente' && respuesta.becadoId === null) {
    throw new LoginError('Tu cuenta no está vinculada a una ficha de residente. Contacta a administración.');
  }

  const debeCambiarClave = respuesta.debeCambiarClave === true;
  iniciarSesion({ token: respuesta.accessToken, rol: respuesta.rol, becadoId: respuesta.becadoId, debeCambiarClave });
  return debeCambiarClave ? RUTA_CAMBIAR_CLAVE : ruta;
}

/** "¿Olvidaste tu contraseña?". Devuelve el mensaje del servidor (siempre el mismo, exista o no el RUT). */
export async function solicitarClaveTemporal(rut: string): Promise<string> {
  const r = await peticion<{ mensaje: string }>('/auth/olvide-clave', { metodo: 'POST', cuerpo: { rut: rut.trim() } });
  return r.mensaje;
}

/**
 * Cambia la contraseña. `claveActual` se omite solo cuando el cambio es obligatorio (recién entró
 * con una temporal). Guarda el token nuevo y devuelve la pantalla de inicio del rol.
 */
export async function cambiarClave(claveNueva: string, claveActual?: string): Promise<Href> {
  const r = await peticion<RespuestaLogin>('/auth/cambiar-clave', {
    metodo: 'POST',
    cuerpo: { ...(claveActual !== undefined ? { claveActual } : {}), claveNueva },
  });
  actualizarToken(r.accessToken);
  return RUTA_INICIAL[r.rol] ?? '/login';
}

/** true si la sesión actual debe cambiar la contraseña antes de seguir. */
export const debeCambiarClave = () => obtenerSesion()?.debeCambiarClave === true;

/** Texto para mostrar en pantalla si el inicio de sesión falla. */
export function mensajeDeLogin(error: unknown): string {
  return error instanceof LoginError ? error.message : mensajeDeError(error);
}
