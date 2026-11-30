// Respuestas de POST /api/becados/importar/* (ver apps/api/src/importacion/README.md).

export interface ResidenteNuevo {
  fila: number;
  rut: string;
  nombre: string;
  especialidad: string;
  correo: string | null;
  especialidadNueva: boolean;
  aviso?: string;
}

export interface ErrorFila {
  fila: number;
  motivo: string;
}

export interface VistaPrevia {
  hoja: string;
  tieneColumnaCorreo: boolean;
  totalFilas: number;
  nuevos: ResidenteNuevo[];
  especialidadesNuevas: { nombre: string; residentes: number }[];
  especialidadesExistentes: string[];
  yaRegistrados: { total: number; inactivos: { rut: string; nombre: string }[] };
  errores: ErrorFila[];
}

export interface ResultadoImportacion {
  creados: number;
  sinCorreo: number;
  /** Correos de bienvenida que la API está enviando en segundo plano. */
  correosEnProceso: number;
  /** false => el servidor no tiene configurado el envío de correos (modo consola). */
  correoConfigurado: boolean;
  residentes: { becadoId: number; rut: string; nombre: string; especialidad: string; correo: string | null }[];
}
