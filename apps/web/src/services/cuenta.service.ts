/**
 * "Mi cuenta" (cualquier rol):
 *   GET   /auth/mi-cuenta   datos de la propia cuenta
 *   PATCH /auth/mi-cuenta   { email, claveActual }: cambia el correo (pide la contraseña actual)
 */
import { api } from '../utils/api';
import type { Rol } from '../utils/roles';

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

export const obtenerMiCuenta = () => api<MiCuenta>('/auth/mi-cuenta');

export const actualizarCorreo = (email: string, claveActual: string) =>
  api<MiCuenta>('/auth/mi-cuenta', { method: 'PATCH', body: JSON.stringify({ email, claveActual }) });

/** "12345678-5" -> "12.345.678-5" */
export function formatoRut(rut: string): string {
  const [cuerpo, dv] = rut.split('-');
  return dv ? `${cuerpo.replace(/\B(?=(\d{3})+(?!\d))/g, '.')}-${dv}` : rut;
}
