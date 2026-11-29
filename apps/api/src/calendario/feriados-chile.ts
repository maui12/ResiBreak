/**
 * Feriados legales nacionales de Chile, calculados para cualquier año (sin base de datos ni internet).
 *
 * Reglas (Ley 2.977 y modificaciones, Código del Trabajo art. 35 bis y ter):
 *   - Fijos: 1 ene, 1 may, 21 may, 16 jul, 15 ago, 18 y 19 sep, 1 nov, 8 dic, 25 dic.
 *   - Viernes y Sábado Santo: según la fecha de Pascua.
 *   - Pueblos Indígenas (Ley 21.357): el día del solsticio de invierno (20 o 21 de junio, hora de Chile).
 *   - San Pedro y San Pablo (29 jun) y Encuentro de Dos Mundos (12 oct) (Ley 19.668): si caen martes,
 *     miércoles o jueves pasan al lunes de esa semana; si caen viernes, al lunes siguiente.
 *   - Iglesias Evangélicas (31 oct, Ley 20.299): si cae martes pasa al viernes anterior; si cae
 *     miércoles, al viernes siguiente.
 *   - 2 ene si el 1 ene es domingo, y viernes 17 sep si el 18 y 19 son sábado y domingo (Ley 20.983).
 *   - Lunes 17 sep si el 18 es martes, o viernes 20 sep si el 18 es miércoles (Ley 20.215).
 *
 * NO incluye (se agregan a mano desde el calendario): días de elecciones o plebiscitos, feriados
 * regionales (7 jun en Arica y Parinacota, 20 ago en Chillán) ni feriados nuevos que dicte una ley.
 */
import { formatearFecha } from '../common/fechas.js';
import { hoyChile, sumarDias } from '../common/fecha-chile.js';

export interface FeriadoLegal {
  fecha: string; // AAAA-MM-DD
  nombre: string;
}

/** 0 = domingo … 6 = sábado. */
function diaSemana(fecha: string): number {
  return new Date(`${fecha}T00:00:00Z`).getUTCDay();
}

/** Domingo de Pascua (algoritmo anónimo gregoriano / Meeus-Jones-Butcher). */
export function domingoDePascua(anio: number): string {
  const a = anio % 19;
  const b = Math.floor(anio / 100);
  const c = anio % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mes = Math.floor((h + l - 7 * m + 114) / 31);
  const dia = ((h + l - 7 * m + 114) % 31) + 1;
  return formatearFecha(anio, mes, dia);
}

// Términos periódicos de Meeus, "Astronomical Algorithms", tabla 27.C: [A, B (grados), C (grados)].
const TERMINOS_SOLSTICIO: ReadonlyArray<readonly [number, number, number]> = [
  [485, 324.96, 1934.136], [203, 337.23, 32964.467], [199, 342.08, 20.186], [182, 27.85, 445267.112],
  [156, 73.14, 45036.886], [136, 171.52, 22518.443], [77, 222.54, 65928.934], [74, 296.72, 3034.906],
  [70, 243.58, 9037.513], [58, 119.81, 33718.147], [52, 297.17, 150.678], [50, 21.02, 2281.226],
  [45, 247.54, 29929.562], [44, 325.15, 31555.956], [29, 60.93, 4443.417], [18, 155.12, 67555.328],
  [17, 288.79, 4562.452], [16, 198.04, 62894.029], [14, 199.76, 31436.921], [12, 95.39, 14577.848],
  [12, 287.11, 31931.756], [12, 320.81, 34777.259], [9, 227.73, 1222.114], [8, 15.45, 16859.074],
];

/** Instante del solsticio de junio (precisión de ~1 minuto entre los años 1000 y 3000). */
export function instanteSolsticioJunio(anio: number): Date {
  const rad = Math.PI / 180;
  const y = (anio - 2000) / 1000;
  const jde0 = 2451716.56767 + 365241.62603 * y + 0.00325 * y ** 2 + 0.00888 * y ** 3 - 0.0003 * y ** 4;
  const t = (jde0 - 2451545.0) / 36525;
  const w = (35999.373 * t - 2.47) * rad;
  const deltaLambda = 1 + 0.0334 * Math.cos(w) + 0.0007 * Math.cos(2 * w);
  const s = TERMINOS_SOLSTICIO.reduce((suma, [a, b, c]) => suma + a * Math.cos((b + c * t) * rad), 0);
  const jde = jde0 + (0.00001 * s) / deltaLambda; // Tiempo Terrestre
  const DELTA_T_SEGUNDOS = 69; // TT − UTC, aproximado para este siglo
  return new Date((jde - 2440587.5) * 86_400_000 - DELTA_T_SEGUNDOS * 1000);
}

/** Ley 19.668: martes/miércoles/jueves → lunes de esa semana; viernes → lunes siguiente. */
function trasladarAlLunes(fecha: string): string {
  const d = diaSemana(fecha);
  if (d >= 2 && d <= 4) return sumarDias(fecha, 1 - d);
  if (d === 5) return sumarDias(fecha, 3);
  return fecha;
}

/** Ley 20.299: martes → viernes anterior; miércoles → viernes siguiente. */
function trasladarAlViernes(fecha: string): string {
  const d = diaSemana(fecha);
  if (d === 2) return sumarDias(fecha, -4);
  if (d === 3) return sumarDias(fecha, 2);
  return fecha;
}

/** Feriados legales nacionales del año, ordenados por fecha. */
export function feriadosLegalesChile(anio: number): FeriadoLegal[] {
  const f = (mes: number, dia: number) => formatearFecha(anio, mes, dia);
  const pascua = domingoDePascua(anio);

  const lista: FeriadoLegal[] = [
    { fecha: f(1, 1), nombre: 'Año Nuevo' },
    { fecha: sumarDias(pascua, -2), nombre: 'Viernes Santo' },
    { fecha: sumarDias(pascua, -1), nombre: 'Sábado Santo' },
    { fecha: f(5, 1), nombre: 'Día Nacional del Trabajo' },
    { fecha: f(5, 21), nombre: 'Día de las Glorias Navales' },
    { fecha: hoyChile(instanteSolsticioJunio(anio)), nombre: 'Día Nacional de los Pueblos Indígenas' },
    { fecha: trasladarAlLunes(f(6, 29)), nombre: 'San Pedro y San Pablo' },
    { fecha: f(7, 16), nombre: 'Día de la Virgen del Carmen' },
    { fecha: f(8, 15), nombre: 'Asunción de la Virgen' },
    { fecha: f(9, 18), nombre: 'Independencia Nacional' },
    { fecha: f(9, 19), nombre: 'Día de las Glorias del Ejército' },
    { fecha: trasladarAlLunes(f(10, 12)), nombre: 'Encuentro de Dos Mundos' },
    { fecha: trasladarAlViernes(f(10, 31)), nombre: 'Día de las Iglesias Evangélicas y Protestantes' },
    { fecha: f(11, 1), nombre: 'Día de Todos los Santos' },
    { fecha: f(12, 8), nombre: 'Inmaculada Concepción' },
    { fecha: f(12, 25), nombre: 'Navidad' },
  ];

  if (diaSemana(f(1, 1)) === 0) lista.push({ fecha: f(1, 2), nombre: 'Feriado adicional de Año Nuevo' });

  const dia18 = diaSemana(f(9, 18));
  if (dia18 === 6 || dia18 === 2) lista.push({ fecha: f(9, 17), nombre: 'Feriado adicional de Fiestas Patrias' });
  if (dia18 === 3) lista.push({ fecha: f(9, 20), nombre: 'Feriado adicional de Fiestas Patrias' });

  return lista.sort((a, b) => a.fecha.localeCompare(b.fecha));
}
