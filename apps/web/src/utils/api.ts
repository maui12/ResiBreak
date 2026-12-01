import { cerrarSesion, obtenerToken } from './sesion';

/** URL base de la API, con el prefijo /api. Se configura en apps/web/.env (VITE_API_URL). */
export const API_URL = (import.meta.env.VITE_API_URL ?? 'http://localhost:3000/api').replace(/\/+$/, '');

export class ApiError extends Error {
  status: number;
  constructor(status: number, mensaje: string) {
    super(mensaje);
    this.name = 'ApiError';
    this.status = status;
  }
}

type ValorConsulta = string | number | boolean | undefined | null;

/** Arma "?a=1&b=2" omitiendo los valores vacíos. */
export function consulta(parametros: Record<string, ValorConsulta>): string {
  const pares = Object.entries(parametros).filter(([, v]) => v !== undefined && v !== null && v !== '');
  return pares.length ? `?${new URLSearchParams(pares.map(([k, v]) => [k, String(v)])).toString()}` : '';
}

function mensajeSegunEstado(status: number, datos: unknown): string {
  const message = (datos as { message?: string | string[] } | null)?.message;
  if (Array.isArray(message) && message.length) return message.join('. ');
  if (typeof message === 'string' && message) return message;
  if (status === 429) return 'Demasiados intentos seguidos. Espera un minuto e inténtalo de nuevo.';
  if (status === 403) return 'Tu usuario no tiene permiso para realizar esta acción.';
  if (status === 413) return 'La información enviada es demasiado grande.';
  return `El servidor respondió con un error (${status}).`;
}

/**
 * Tiempo máximo de espera por respuesta. Sin esto, una red caída o un servidor colgado dejan la
 * pantalla "Cargando…" para siempre. 30 s cubre el arranque en frío de un servidor dormido.
 */
const TIEMPO_MAXIMO_MS = 30_000;

export async function api<T>(ruta: string, opciones: RequestInit = {}): Promise<T> {
  const token = obtenerToken();
  const headers = new Headers(opciones.headers);
  headers.set('Accept', 'application/json');
  // Con FormData (subida de archivos) el navegador pone el Content-Type multipart con su "boundary".
  if (opciones.body && !(opciones.body instanceof FormData)) headers.set('Content-Type', 'application/json');
  if (token) headers.set('Authorization', `Bearer ${token}`);

  let respuesta: Response;
  try {
    respuesta = await fetch(`${API_URL}${ruta}`, {
      ...opciones,
      headers,
      signal: opciones.signal ?? AbortSignal.timeout(TIEMPO_MAXIMO_MS),
    });
  } catch (e) {
    if (e instanceof DOMException && (e.name === 'TimeoutError' || e.name === 'AbortError')) {
      throw new ApiError(0, 'El servidor tardó demasiado en responder. Revisa tu conexión e inténtalo de nuevo.');
    }
    throw new ApiError(0, 'No se pudo conectar con el servidor');
  }

  // Token vencido o inválido: limpiar y volver al login (el login mismo no cuenta)
  if (respuesta.status === 401 && token && ruta !== '/auth/login') {
    cerrarSesion();
    window.location.assign('/login');
  }

  if (respuesta.status === 204) return undefined as T;
  const datos: unknown = await respuesta.json().catch(() => null);
  if (!respuesta.ok) throw new ApiError(respuesta.status, mensajeSegunEstado(respuesta.status, datos));
  return datos as T;
}
