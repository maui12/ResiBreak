import { randomInt } from 'node:crypto';

/**
 * Contraseñas temporales (correo de bienvenida y "¿Olvidaste tu contraseña?").
 *
 * - 10 caracteres de un alfabeto sin caracteres que se confunden (sin 0/O, 1/I/L): ~50 bits de azar,
 *   generados con crypto.randomInt. Con el bloqueo tras 5 intentos y el vencimiento, adivinarla no es viable.
 * - Se muestran en dos grupos ("ABCDE-FGH23") y al ingresarla no importan mayúsculas, espacios ni guiones.
 */
const ALFABETO = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const LARGO = 10;

/** Costo de bcrypt: menor que el de las contraseñas reales (12) porque es aleatoria y vence pronto. */
export const COSTO_CLAVE_TEMPORAL = 10;

export const DIAS_BIENVENIDA = 7;
export const MINUTOS_RECUPERACION = 60;

export function generarClaveTemporal(): string {
  let clave = '';
  for (let i = 0; i < LARGO; i++) clave += ALFABETO[randomInt(ALFABETO.length)];
  return `${clave.slice(0, 5)}-${clave.slice(5)}`;
}

/** Forma con la que se guarda y se compara: sin espacios ni guiones, en mayúsculas. */
export const normalizarClaveTemporal = (valor: string) => valor.replace(/[\s-]/g, '').toUpperCase();
