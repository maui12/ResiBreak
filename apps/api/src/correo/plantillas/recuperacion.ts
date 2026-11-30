import { base, boton, codigo, type CorreoArmado, nota, parrafo, textoPlano } from './base.js';
import { escapar } from './escapar.js';

export interface DatosRecuperacion {
  nombre: string;
  /** Contraseña temporal de un solo uso. No reemplaza a la actual. */
  claveTemporal: string;
  venceEnMinutos: number;
  enlace?: string;
}

/** "¿Olvidaste tu contraseña?": una contraseña temporal que vence y sirve para elegir una nueva. */
export function recuperacion(d: DatosRecuperacion): CorreoArmado {
  const titulo = 'Restablece tu contraseña';
  return {
    asunto: 'Restablece tu contraseña de ResiBreak',
    html: base(
      titulo,
      parrafo(`Hola, ${escapar(d.nombre)}:`) +
        parrafo('Recibimos una solicitud para restablecer la contraseña de tu cuenta. Ingresa con tu RUT y esta contraseña temporal:') +
        codigo(d.claveTemporal) +
        parrafo(
          `Vence en ${escapar(d.venceEnMinutos)} minutos y sirve para un solo ingreso. Al entrar, la app te pedirá elegir una contraseña nueva.`,
        ) +
        (d.enlace ? boton('Ingresar a ResiBreak', d.enlace) : '') +
        nota('Si no lo pediste tú, ignora este correo: tu contraseña actual sigue funcionando.'),
    ),
    texto: textoPlano([
      `Hola, ${d.nombre}:`,
      '',
      'Recibimos una solicitud para restablecer la contraseña de tu cuenta de ResiBreak.',
      `Ingresa con tu RUT y esta contraseña temporal: ${d.claveTemporal}`,
      `Vence en ${d.venceEnMinutos} minutos y sirve para un solo ingreso. Al entrar, elegirás una contraseña nueva.`,
      ...(d.enlace ? ['', `Ingresar: ${d.enlace}`] : []),
      '',
      'Si no lo pediste tú, ignora este correo: tu contraseña actual sigue funcionando.',
    ]),
  };
}
