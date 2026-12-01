import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Becado } from './../becados/becado.entity.js';
import { CAMPO_COSTO, TIPOS_COMIDA, type EstadoPedido, type TipoComida } from './../common/comidas.js';
import type { MesQueryDto } from './../common/dto/mes-query.dto.js';
import { rangoMes } from './../common/fechas.js';
import { ConfiguracionService } from './../configuracion/configuracion.service.js';
import { Hospital } from './../hospitales/hospital.entity.js';
import type { CambiarEstadoDto, CrearPedidoDto, ListarPedidosQueryDto } from './dto/pedidos.dto.js';
import { Pedido } from './pedido.entity.js';

/**
 * Estado del reparto de un día según las confirmaciones y el método de entrega:
 *  - con confirmación del residente: programado = nadie confirmó; parcial = falta alguna;
 *    repartido = proveedor y residente confirmaron todas las comidas;
 *  - sin ella: solo cuenta el proveedor (parcial = entregó algunas de las comidas del día).
 */
export type EstadoReparto = 'programado' | 'parcial' | 'repartido';

export function estadoReparto(
  total: number,
  proveedor: number,
  residente: number,
  requiereConfirmacionResidente = true,
): EstadoReparto {
  const res = requiereConfirmacionResidente ? residente : total; // sin exigirla, el residente "no falta"
  if (proveedor === total && res === total) return 'repartido';
  if (proveedor === 0 && (requiereConfirmacionResidente ? residente === 0 : true)) return 'programado';
  return 'parcial';
}

/** Una fila de la pantalla "Pedidos": todas las comidas de un becado en un día. */
export interface PedidoDelDia {
  becadoId: number;
  becado: string;
  hospital: string;
  hospitalId: number;
  /** Turno agendado por el residente; null si el pedido lo cargó administración. */
  turno: { id: number; nombre: string; horaInicio: string; horaFin: string } | null;
  fecha: string;
  dia: number;
  /** En el orden de TIPOS_COMIDA. */
  comidas: TipoComida[];
  /** Estado guardado (marca del proveedor): basta una comida pendiente para que el día esté pendiente. */
  estado: EstadoPedido;
  estadoReparto: EstadoReparto;
  /** Cuántas de las comidas del día confirmó cada parte. */
  confirmaciones: { proveedor: number; residente: number };
}

@Injectable()
export class PedidosService {
  constructor(
    @InjectRepository(Pedido) private readonly repo: Repository<Pedido>,
    @InjectRepository(Becado) private readonly becados: Repository<Becado>,
    private readonly configuracion: ConfiguracionService,
  ) {}

  async crear(dto: CrearPedidoDto) {
    if (!(await this.becados.existsBy({ id: dto.becadoId, activo: true }))) {
      throw new NotFoundException('Becado no encontrado o inactivo');
    }
    if (!(await this.repo.manager.existsBy(Hospital, { id: dto.hospitalId }))) {
      throw new NotFoundException('Hospital no encontrado');
    }
    const config = await this.configuracion.obtener();
    const filas = [...new Set(dto.comidas)].map((tipo) =>
      this.repo.create({
        becadoId: dto.becadoId,
        hospitalId: dto.hospitalId,
        fecha: dto.fecha,
        tipoComida: tipo,
        valorUnitario: config[CAMPO_COSTO[tipo]],
      }),
    );
    return this.repo.save(filas); // un arreglo se guarda en una sola transacción
  }

  /**
   * Pedidos del mes agrupados por becado y día (la lista de reparto de la pantalla "Pedidos").
   * Las comidas canceladas no se reparten: solo aparecen si se piden con `estado=cancelado`.
   */
  async listar(q: ListarPedidosQueryDto) {
    const { desde, hasta } = rangoMes(q.anio, q.mes);
    const qb = this.repo
      .createQueryBuilder('p')
      .innerJoinAndSelect('p.becado', 'b')
      .innerJoinAndSelect('p.hospital', 'h')
      .leftJoinAndSelect('p.turnoDisponible', 'td')
      .where('p.fecha >= :desde AND p.fecha < :hasta', { desde, hasta });
    if (q.hospitalId) qb.andWhere('p.hospitalId = :hospitalId', { hospitalId: q.hospitalId });
    if (q.estado) qb.andWhere('p.estado = :estado', { estado: q.estado });
    else qb.andWhere('p.estado <> :cancelado', { cancelado: 'cancelado' });
    const [filas, config] = await Promise.all([
      qb.orderBy('p.fecha', 'ASC').addOrderBy('b.nombre', 'ASC').getMany(),
      this.configuracion.obtener(),
    ]);

    const PRIORIDAD: Record<EstadoPedido, number> = { pendiente: 3, entregado: 2, cancelado: 1 };
    const grupos = new Map<string, PedidoDelDia>();
    for (const f of filas) {
      // Todas las comidas de un becado en un día van al mismo hospital (lo garantiza el flujo del residente).
      const clave = `${f.becadoId}|${f.fecha}`;
      const grupo: PedidoDelDia = grupos.get(clave) ?? {
        becadoId: f.becadoId,
        becado: f.becado.nombre,
        hospital: f.hospital.nombre,
        hospitalId: f.hospitalId,
        turno: f.turnoDisponible
          ? {
              id: f.turnoDisponible.id,
              nombre: f.turnoDisponible.nombre,
              horaInicio: f.turnoDisponible.horaInicio,
              horaFin: f.turnoDisponible.horaFin,
            }
          : null,
        fecha: f.fecha,
        dia: Number(f.fecha.slice(8, 10)),
        comidas: [],
        estado: f.estado,
        estadoReparto: 'programado',
        confirmaciones: { proveedor: 0, residente: 0 },
      };
      grupo.comidas.push(f.tipoComida);
      grupo.comidas.sort((a, b) => TIPOS_COMIDA.indexOf(a) - TIPOS_COMIDA.indexOf(b));
      // el día se muestra con el estado "más pendiente": basta una pendiente para que el día esté pendiente
      if (PRIORIDAD[f.estado] > PRIORIDAD[grupo.estado]) grupo.estado = f.estado;
      if (f.estado === 'entregado') grupo.confirmaciones.proveedor++;
      if (f.recibidoEn) grupo.confirmaciones.residente++;
      grupos.set(clave, grupo);
    }
    for (const g of grupos.values()) {
      g.estadoReparto = estadoReparto(
        g.comidas.length,
        g.confirmaciones.proveedor,
        g.confirmaciones.residente,
        config.requiereConfirmacionResidente,
      );
    }
    return [...grupos.values()];
  }

  /**
   * Corrección de administración. Respeta las mismas reglas que la entrega del proveedor: "entregado"
   * registra cuándo y quién; volver a "pendiente" limpia esos datos. Nunca toca las canceladas.
   */
  async cambiarEstado(dto: CambiarEstadoDto, usuarioId: number) {
    const r =
      dto.estado === 'entregado'
        ? await this.repo.update(
            { becadoId: dto.becadoId, fecha: dto.fecha, estado: 'pendiente' },
            { estado: 'entregado', entregadoEn: new Date(), entregadoPorId: usuarioId },
          )
        : await this.repo.update(
            { becadoId: dto.becadoId, fecha: dto.fecha, estado: 'entregado' },
            { estado: 'pendiente', entregadoEn: null, entregadoPorId: null },
          );
    if (!r.affected) {
      throw new NotFoundException(
        dto.estado === 'entregado'
          ? 'No hay comidas pendientes para ese becado y fecha'
          : 'No hay comidas entregadas para ese becado y fecha',
      );
    }
  }

  async eliminar(id: number) {
    const r = await this.repo.delete({ id });
    if (!r.affected) throw new NotFoundException('Pedido no encontrado');
  }

  /** Cantidad y total en pesos por tipo de comida, sin los cancelados (siempre devuelve los cuatro tipos). */
  async contabilidad(q: MesQueryDto) {
    const { desde, hasta } = rangoMes(q.anio, q.mes);
    const filas = await this.repo
      .createQueryBuilder('p')
      .select('p.tipoComida', 'tipo')
      .addSelect('COUNT(*)', 'cantidad')
      .addSelect('COALESCE(SUM(p.valorUnitario), 0)', 'total')
      .where('p.fecha >= :desde AND p.fecha < :hasta', { desde, hasta })
      .andWhere('p.estado <> :cancelado', { cancelado: 'cancelado' })
      .groupBy('p.tipoComida')
      .getRawMany<{ tipo: TipoComida; cantidad: string; total: string }>();

    return TIPOS_COMIDA.map((tipo) => {
      const f = filas.find((x) => x.tipo === tipo);
      return { tipo, cantidad: Number(f?.cantidad ?? 0), total: Number(f?.total ?? 0) };
    });
  }
}
