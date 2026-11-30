import { base, boton, codigo, type CorreoArmado, nota, parrafo, textoPlano } from './base.js';
import { escapar } from './escapar.js';

export interface DatosInvitacion {
  nombre: string;
  rut: string;
  /** Contraseña temporal: sirve para un solo ingreso y vence. */
  claveTemporal: string;
  venceEnDias: number;
  /** Enlace a la app (opcional: si no hay CORREO_URL_APP no se muestra el botón). */
  enlace?: string;
}

/** Al crear una cuenta: RUT y contraseña temporal; en el primer ingreso se elige una propia. */
export function invitacion(d: DatosInvitacion): CorreoArmado {
  const titulo = 'Te damos la bienvenida a ResiBreak';
  return {
    asunto: titulo,
    html: base(
      titulo,
      parrafo(`Hola, ${escapar(d.nombre)}:`) +
        parrafo('Se creó tu cuenta en ResiBreak, el sistema de alimentación de residentes. Para ingresar usa:') +
        parrafo(`<strong>RUT:</strong> ${escapar(d.rut)}<br><strong>Contraseña temporal:</strong>`) +
        codigo(d.claveTemporal) +
        parrafo(
          `La contraseña temporal sirve para un solo ingreso y vence en ${escapar(d.venceEnDias)} días. Al entrar, la app te pedirá elegir tu propia contraseña.`,
        ) +
        (d.enlace ? boton('Ingresar a ResiBreak', d.enlace) : '') +
        nota('Si no esperabas este correo, puedes ignorarlo. Nadie de ResiBreak te pedirá tu contraseña.'),
    ),
    texto: textoPlano([
      `Hola, ${d.nombre}:`,
      '',
      'Se creó tu cuenta en ResiBreak, el sistema de alimentación de residentes. Para ingresar usa:',
      `RUT: ${d.rut}`,
      `Contraseña temporal: ${d.claveTemporal}`,
      '',
      `La contraseña temporal sirve para un solo ingreso y vence en ${d.venceEnDias} días.`,
      'Al entrar, la app te pedirá elegir tu propia contraseña.',
      ...(d.enlace ? ['', `Ingresar: ${d.enlace}`] : []),
      '',
      'Si no esperabas este correo, puedes ignorarlo. Nadie de ResiBreak te pedirá tu contraseña.',
    ]),
  };
}
