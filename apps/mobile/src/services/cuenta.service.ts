/**
 * "Mi cuenta" (cualquier rol):
 *   GET   /auth/mi-cuenta   datos de la propia cuenta
 *   PATCH /auth/mi-cuenta   { email, claveActual }: cambia el correo (pide la contraseña actual)
 */
import { peticion } from '@/api';
import type { Rol } from '@/sesion';

export interface MiCuenta {
  rut: string;
  rol: Rol;
  nombre: string | null;
  /** Solo residentes. */
  especialidad: string | null;
  email: string | null;
  ultimoLoginEn: string | null;
}

export const NOMBRE_ROL: Record<Rol, string> = {
  admin: 'Administrador',
  consulta: 'Solo consulta',
  proveedor: 'Proveedor',
  residente: 'Residente',
};

export const obtenerMiCuenta = () => peticion<MiCuenta>('/auth/mi-cuenta');

export const actualizarCorreo = (email: string, claveActual: string) =>
  peticion<MiCuenta>('/auth/mi-cuenta', { metodo: 'PATCH', cuerpo: { email, claveActual } });
