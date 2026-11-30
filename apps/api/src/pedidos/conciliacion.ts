import type { Repository } from 'typeorm';
import { TIPOS_COMIDA, type TipoComida } from '../common/comidas.js';
import type { Pedido } from './pedido.entity.js';

/**
 * Conciliación de entregas: cuántas comidas de cada tipo confirmó el proveedor, cuántas confirmó
 * el residente y cuántas tienen las dos confirmaciones, con sus montos.
 *
 * Cada tipo de comida se suma por separado y con el precio que quedó guardado en cada pedido
 * (valorUnitario), porque desayuno, almuerzo, once y cena tienen precios distintos y el precio
 * puede cambiar en la configuración sin alterar lo ya pedido.
 */
export interface TotalComida {
  tipoComida: TipoComida;
  /** Comidas pedidas (sin canceladas). */
  programadas: number;
  /** Confirmadas por el proveedor (estado 'entregado'). */
  entregadasProveedor: number;
  /** Confirmadas por el residente en su cuenta. */
  confirmadasResidente: number;
  /**
   * Repartidas: con las dos confirmaciones (proveedor y residente). Si la configuración no exige la
   * confirmación del residente, basta la del proveedor (= entregadasProveedor).
   */
  conciliadas: number;
  /** El proveedor la marcó, pero el residente aún no la confirma (0 si no se exige al residente). */
  soloProveedor: number;
  /** El residente la confirmó, pero el proveedor no la marcó (0 si no se exige al residente). */
  soloResidente: number;
  montoProgramado: number;
  montoEntregadoProveedor: number;
  montoConciliado: number;
}

export interface Conciliacion {
  desde: string;
  hasta: string;
  /** Método de entrega vigente (configuración): si se exige la confirmación del residente. */
  requiereConfirmacionResidente: boolean;
  porTipo: TotalComida[];
  total: Omit<TotalComida, 'tipoComida'>;
}

const CAMPOS = [
  'programadas',
  'entregadasProveedor',
  'confirmadasResidente',
  'conciliadas',
  'soloProveedor',
  'soloResidente',
  'montoProgramado',
  'montoEntregadoProveedor',
  'montoConciliado',
] as const;

/**
 * Condición SQL de "repartida" según el método de entrega. `param` es el parámetro booleano con
 * requiereConfirmacionResidente: si es false, basta la marca del proveedor.
 */
export const sqlRepartida = (param: string) =>
  `(p.estado = 'entregado' AND (NOT ${param}::boolean OR p."recibidoEn" IS NOT NULL))`;

const SQL = `
  SELECT p."tipoComida" AS "tipoComida",
         COUNT(*)                                                                   AS "programadas",
         COUNT(*) FILTER (WHERE p.estado = 'entregado')                             AS "entregadasProveedor",
         COUNT(*) FILTER (WHERE p."recibidoEn" IS NOT NULL)                         AS "confirmadasResidente",
         COUNT(*) FILTER (WHERE ${sqlRepartida('$4')})                              AS "conciliadas",
         COUNT(*) FILTER (WHERE $4::boolean AND p.estado = 'entregado' AND p."recibidoEn" IS NULL) AS "soloProveedor",
         COUNT(*) FILTER (WHERE $4::boolean AND p.estado = 'pendiente' AND p."recibidoEn" IS NOT NULL) AS "soloResidente",
         COALESCE(SUM(p."valorUnitario"), 0)                                        AS "montoProgramado",
         COALESCE(SUM(p."valorUnitario") FILTER (WHERE p.estado = 'entregado'), 0)  AS "montoEntregadoProveedor",
         COALESCE(SUM(p."valorUnitario") FILTER (WHERE ${sqlRepartida('$4')}), 0)   AS "montoConciliado"
  FROM pedidos p
  WHERE p.estado <> 'cancelado'
    AND p.fecha >= $1 AND p.fecha <= $2
    AND ($3::int IS NULL OR p."becadoId" = $3)
  GROUP BY p."tipoComida"`;

const MONTOS = ['montoProgramado', 'montoEntregadoProveedor', 'montoConciliado'] as const;
type Monto = (typeof MONTOS)[number];
export type TotalComidaSinMontos = Omit<TotalComida, Monto>;

/** Los mismos totales, solo con cantidades: el residente no ve precios ni montos. */
export function sinMontos(c: Conciliacion) {
  const quitar = <T extends Partial<TotalComida>>(t: T) =>
    Object.fromEntries(Object.entries(t).filter(([k]) => !(MONTOS as readonly string[]).includes(k))) as Omit<T, Monto>;
  return {
    desde: c.desde,
    hasta: c.hasta,
    requiereConfirmacionResidente: c.requiereConfirmacionResidente,
    porTipo: c.porTipo.map(quitar),
    total: quitar(c.total),
  };
}

/**
 * Totales por tipo de comida entre dos fechas (incluidas). Con `becadoId`, solo los de ese residente.
 * `requiereConfirmacionResidente` es el método de entrega de la configuración.
 */
export async function conciliar(
  pedidos: Repository<Pedido>,
  desde: string,
  hasta: string,
  requiereConfirmacionResidente: boolean,
  becadoId: number | null = null,
): Promise<Conciliacion> {
  const filas = (await pedidos.query(SQL, [desde, hasta, becadoId, requiereConfirmacionResidente])) as Record<string, string>[];
  const porTipo: TotalComida[] = TIPOS_COMIDA.map((tipoComida) => {
    const fila = filas.find((f) => f.tipoComida === tipoComida);
    const total = { tipoComida } as TotalComida;
    for (const c of CAMPOS) total[c] = Number(fila?.[c] ?? 0);
    return total;
  });
  const total = Object.fromEntries(CAMPOS.map((c) => [c, porTipo.reduce((s, t) => s + t[c], 0)])) as Conciliacion['total'];
  return { desde, hasta, requiereConfirmacionResidente, porTipo, total };
}
