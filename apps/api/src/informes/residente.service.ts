import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Between, DataSource, In, IsNull, LessThan, MoreThanOrEqual, Not, Repository } from 'typeorm';
import { Becado } from '../becados/becado.entity.js';
import { CalendarioService } from '../calendario/calendario.service.js';
import { CAMPO_COSTO, TIPOS_COMIDA, type TipoComida } from '../common/comidas.js';
import type { MesQueryDto } from '../common/dto/mes-query.dto.js';
import {
  cumpleAnticipacion,
  esFechaValida,
  hoyChile,
  mensajePlazo,
  primerDiaPermitido,
  sumarDias,
  ultimoDiaDelMes,
} from '../common/fecha-chile.js';
import { pad, rangoMes } from '../common/fechas.js';
import type { Configuracion } from '../configuracion/configuracion.entity.js';
import { ConfiguracionService } from '../configuracion/configuracion.service.js';
import { Hospital } from '../hospitales/hospital.entity.js';
import { NotificacionesService } from '../notificaciones/notificaciones.service.js';
import { conciliar, sinMontos } from '../pedidos/conciliacion.js';
import { Pedido } from '../pedidos/pedido.entity.js';
import { Turno } from '../turnos/turno.entity.js';
import { motivoNoDisponible } from '../turnos-disponibles/disponibilidad.js';
import type { TurnoDisponible } from '../turnos-disponibles/turno-disponible.entity.js';
import { TurnosDisponiblesService } from '../turnos-disponibles/turnos-disponibles.service.js';
import type { AgendarPedidoDto, RecepcionesQueryDto, ReprogramarPedidoDto } from './dto/residente.dto.js';

const DIAS_TURNOS_ADELANTE = 14;
const MAX_DIAS_ANTICIPACION = 30;
/** El residente puede confirmar que recibió una comida hasta 7 días después (por si lo olvidó ese día). */
export const DIAS_PARA_CONFIRMAR = 7;

/**
 * Todo lo que hace el residente. El becadoId siempre viene del JWT, nunca del cliente.
 *
 * Reglas:
 *  - El residente agenda un turno disponible para su especialidad; las comidas salen de ese turno
 *    (no las elige). El día debe cumplir la vigencia y las restricciones del turno.
 *  - Toda escritura (agendar, cambiar, cancelar) exige la anticipación mínima en días de la
 *    configuración, en hora de Chile: con 1 día, se puede hasta las 23:59 del día anterior.
 *    No depende de la zona horaria del servidor (ver common/fecha-chile.ts).
 *  - Al cancelar, se avisa a administración (ver notificaciones/).
 *  - No se agenda más allá de MAX_DIAS_ANTICIPACION días.
 *  - Un pedido por día; el hospital de entrega se elige en cada pedido.
 *  - Un pedido con comidas ya entregadas no se puede cambiar ni cancelar.
 *  - El residente confirma en su cuenta cada comida que recibe (el mismo día o hasta
 *    DIAS_PARA_CONFIRMAR días después). Su confirmación es independiente de la del proveedor.
 */
@Injectable()
export class ResidenteService {
  private readonly logger = new Logger(ResidenteService.name);

  constructor(
    @InjectRepository(Hospital) private readonly hospitales: Repository<Hospital>,
    @InjectRepository(Turno) private readonly turnos: Repository<Turno>,
    @InjectRepository(Pedido) private readonly pedidos: Repository<Pedido>,
    @InjectRepository(Becado) private readonly becados: Repository<Becado>,
    private readonly configuracion: ConfiguracionService,
    private readonly calendarioService: CalendarioService,
    private readonly turnosDisponibles: TurnosDisponiblesService,
    private readonly dataSource: DataSource,
    private readonly notificaciones: NotificacionesService,
  ) {}

  /* ------------------------------- Lecturas ------------------------------- */

  async resumen(becadoId: number | null) {
    const becado = await this.becadoDe(becadoId);
    const hoy = hoyChile();

    const [turnoHoy, proximosTurnos, comidasHoy, config] = await Promise.all([
      this.turnos.findOneBy({ becadoId: becado.id, fecha: hoy }),
      this.turnos.find({
        where: { becadoId: becado.id, fecha: Between(sumarDias(hoy, 1), sumarDias(hoy, DIAS_TURNOS_ADELANTE)) },
        order: { fecha: 'ASC' },
      }),
      this.pedidos.find({
        where: { becadoId: becado.id, fecha: hoy, estado: Not('cancelado') },
        relations: { hospital: true, turnoDisponible: true },
      }),
      this.configuracion.obtener(),
    ]);

    return {
      hoy,
      becado: { nombre: becado.nombre, especialidad: becado.especialidad },
      reglas: {
        anticipacionMinimaDias: config.anticipacionMinimaDias,
        maxDiasAnticipacion: MAX_DIAS_ANTICIPACION,
        /** Primer día que se puede agendar, cambiar o cancelar en este momento (hora de Chile). */
        primerDiaPermitido: primerDiaPermitido(config.anticipacionMinimaDias),
        horaLimite: '23:59',
        /** Método de entrega: si el residente debe confirmar que recibió cada comida (si no, la opción se oculta). */
        confirmarRecepcion: config.requiereConfirmacionResidente,
      },
      turnoHoy: turnoHoy ? { fecha: turnoHoy.fecha, tipo: turnoHoy.tipo } : null,
      comidasHoy: this.ordenar(comidasHoy).map((p) => this.aRespuesta(p)),
      proximosTurnos: proximosTurnos.map((t) => ({ fecha: t.fecha, tipo: t.tipo })),
    };
  }

  /** Turnos que el residente puede agendar: activos, vigentes y para su especialidad. */
  async turnosDisponiblesDe(becadoId: number | null) {
    const becado = await this.becadoDe(becadoId);
    const turnos = await this.turnosDisponibles.disponiblesPara(becado.especialidad);
    return turnos.map((t) => ({
      id: t.id,
      nombre: t.nombre,
      fechaInicio: t.fechaInicio,
      fechaFin: t.fechaFin,
      horaInicio: t.horaInicio,
      horaFin: t.horaFin,
      comidas: t.comidas,
      diasNoDisponibles: t.diasNoDisponibles,
      excluirFeriados: t.excluirFeriados,
    }));
  }

  async listar(becadoId: number | null, vista: 'proximos' | 'historial' = 'proximos') {
    const becado = await this.becadoDe(becadoId);
    const hoy = hoyChile();

    const filas = await this.pedidos.find({
      where: {
        becadoId: becado.id,
        fecha: vista === 'historial' ? LessThan(hoy) : MoreThanOrEqual(hoy),
      },
      relations: { hospital: true, turnoDisponible: true },
      order: { fecha: vista === 'historial' ? 'DESC' : 'ASC' },
      take: 100,
    });

    return { hoy, vista, items: this.ordenar(filas).map((p) => this.aRespuesta(p)) };
  }

  /** Días del mes con su tipo, si son feriado y si el residente ya tiene turno o pedido ese día. */
  async calendario(becadoId: number | null, q: MesQueryDto) {
    const becado = await this.becadoDe(becadoId);
    const { desde, hasta } = rangoMes(q.anio, q.mes);
    const prefijoMes = `${q.anio}-${pad(q.mes)}-`;

    const [mes, feriados, turnos, pedidos] = await Promise.all([
      this.calendarioService.obtenerMes(q),
      this.calendarioService.listarFeriados(q.anio),
      this.turnos
        .createQueryBuilder('t')
        .where('t.becadoId = :id', { id: becado.id })
        .andWhere('t.fecha >= :desde AND t.fecha < :hasta', { desde, hasta })
        .getMany(),
      this.pedidos
        .createQueryBuilder('p')
        .where('p.becadoId = :id', { id: becado.id })
        .andWhere('p.fecha >= :desde AND p.fecha < :hasta', { desde, hasta })
        .andWhere('p.estado <> :cancelado', { cancelado: 'cancelado' })
        .getMany(),
    ]);

    const fechasFeriado = new Set(feriados.map((f) => f.fecha).filter((f) => f.startsWith(prefijoMes)));
    const turnoPorFecha = new Map(turnos.map((t) => [t.fecha, t.tipo]));
    const conPedido = new Set(pedidos.map((p) => p.fecha));

    return {
      anio: mes.anio,
      mes: mes.mes,
      // No se devuelve el total de turnos de otros becados que trae el calendario del administrador.
      dias: mes.dias.map((d) => ({
        fecha: d.fecha,
        dia: d.dia,
        tipo: d.tipo,
        feriado: fechasFeriado.has(d.fecha),
        turno: turnoPorFecha.get(d.fecha) ?? null,
        conPedido: conPedido.has(d.fecha),
      })),
    };
  }

  /* ------------------------------- Escrituras ------------------------------- */

  /**
   * Agenda un día con un turno disponible: registra el turno del becado ese día (si no lo tiene)
   * y las comidas del turno, todo o nada.
   */
  async agendar(becadoId: number | null, dto: AgendarPedidoDto) {
    const becado = await this.becadoDe(becadoId);
    const config = await this.configuracion.obtener();
    this.validarFechaNueva(dto.fecha, config.anticipacionMinimaDias);
    await this.hospitalDe(dto.hospitalId);
    const turnoDisponible = await this.turnoParaFecha(becado, dto.turnoDisponibleId, dto.fecha);

    // sábado, domingo o feriado => guardia de 24 h (lo decide el servidor, no el cliente)
    const tipo = await this.calendarioService.tipoDia(dto.fecha);

    const resultado = await this.dataSource.transaction(async (em) => {
      const turnos = em.getRepository(Turno);
      const pedidos = em.getRepository(Pedido);

      if (await pedidos.existsBy({ becadoId: becado.id, fecha: dto.fecha, estado: Not('cancelado') })) {
        throw new ConflictException('Ya tienes un pedido ese día. Para modificarlo usa "Cambiar un pedido".');
      }

      // Si administración ya le registró turno ese día, se usa; si no, se crea.
      if (!(await turnos.existsBy({ becadoId: becado.id, fecha: dto.fecha }))) {
        await turnos.save(turnos.create({ becadoId: becado.id, fecha: dto.fecha, tipo }));
      }
      const filas = await this.guardarComidas(
        pedidos,
        { becadoId: becado.id, fecha: dto.fecha, hospitalId: dto.hospitalId, turnoDisponibleId: turnoDisponible.id },
        turnoDisponible.comidas,
        config,
      );

      return {
        fecha: dto.fecha,
        hospitalId: dto.hospitalId,
        turnoDisponibleId: turnoDisponible.id,
        comidas: this.tiposOrdenados(filas),
      };
    });

    this.logger.log(`Becado ${becado.id} agendó el turno ${turnoDisponible.id} para ${dto.fecha}`);
    return resultado;
  }

  /**
   * Cambia un pedido ya agendado: el día, el hospital, el turno o varias a la vez, en una sola
   * transacción. Si algo falla, el pedido original queda como estaba.
   */
  async reprogramar(becadoId: number | null, dto: ReprogramarPedidoDto) {
    const becado = await this.becadoDe(becadoId);
    const config = await this.configuracion.obtener();
    const dias = config.anticipacionMinimaDias;
    const { fechaActual } = dto;
    const fechaNueva = dto.fechaNueva !== undefined && dto.fechaNueva !== fechaActual ? dto.fechaNueva : null;
    const fechaFinal = fechaNueva ?? fechaActual;

    if (!esFechaValida(fechaActual)) throw new BadRequestException('Fecha inválida');
    if (!cumpleAnticipacion(fechaActual, dias)) {
      throw new BadRequestException(`El pedido del ${fechaActual} solo se podía cambiar ${mensajePlazo(fechaActual, dias)}`);
    }
    if (fechaNueva) this.validarFechaNueva(fechaNueva, dias);
    if (dto.hospitalId !== undefined) await this.hospitalDe(dto.hospitalId);

    const actuales = await this.pedidos.findBy({ becadoId: becado.id, fecha: fechaActual, estado: Not('cancelado') });
    if (actuales.length === 0) throw new NotFoundException('No tienes un pedido agendado en esa fecha');
    if (actuales.some((p) => p.estado === 'entregado')) {
      throw new BadRequestException('Un pedido con comidas ya entregadas no se puede cambiar');
    }

    const hospitalActual = actuales[0].hospitalId;
    const hospitalFinal = dto.hospitalId ?? hospitalActual;
    const turnoActualId = actuales[0].turnoDisponibleId;
    const turnoFinalId = dto.turnoDisponibleId ?? turnoActualId;
    const cambiaTurno = turnoFinalId !== turnoActualId;

    if (!fechaNueva && hospitalFinal === hospitalActual && !cambiaTurno) {
      throw new BadRequestException('No hay nada que cambiar: elige otra fecha, otro hospital u otro turno');
    }
    // Si cambia el día o el turno, el turno tiene que servir para el día final.
    if ((fechaNueva || cambiaTurno) && turnoFinalId === null) {
      throw new BadRequestException('Elige un turno para este pedido');
    }
    const turnoDisponible =
      fechaNueva || cambiaTurno ? await this.turnoParaFecha(becado, turnoFinalId!, fechaFinal) : null;
    const comidasFinales = turnoDisponible?.comidas ?? actuales.map((p) => p.tipoComida);
    const tipoNuevo = fechaNueva ? await this.calendarioService.tipoDia(fechaNueva) : null;

    const resultado = await this.dataSource.transaction(async (em) => {
      const turnos = em.getRepository(Turno);
      const pedidos = em.getRepository(Pedido);
      const destino = { becadoId: becado.id, fecha: fechaFinal, hospitalId: hospitalFinal, turnoDisponibleId: turnoFinalId };

      // Se vuelve a leer dentro de la transacción por si cambió entre medio.
      const vigentes = await pedidos.findBy({ becadoId: becado.id, fecha: fechaActual, estado: 'pendiente' });
      if (vigentes.length !== actuales.length) {
        throw new ConflictException('El pedido cambió mientras lo editabas. Vuelve a intentarlo.');
      }

      if (fechaNueva && tipoNuevo) {
        if (await pedidos.existsBy({ becadoId: becado.id, fecha: fechaNueva, estado: Not('cancelado') })) {
          throw new ConflictException('Ya tienes un pedido agendado en la nueva fecha');
        }
        await pedidos.delete({ id: In(vigentes.map((p) => p.id)) });

        // El turno del becado pasa al día nuevo (o se usa el que ya tenía registrado ese día).
        const turnoViejo = await turnos.findOneBy({ becadoId: becado.id, fecha: fechaActual });
        const turnoEnDestino = await turnos.existsBy({ becadoId: becado.id, fecha: fechaNueva });
        if (turnoEnDestino) {
          if (turnoViejo) await turnos.delete({ id: turnoViejo.id });
        } else if (turnoViejo) {
          await turnos.update({ id: turnoViejo.id }, { fecha: fechaNueva, tipo: tipoNuevo });
        } else {
          await turnos.save(turnos.create({ becadoId: becado.id, fecha: fechaNueva, tipo: tipoNuevo }));
        }

        await this.guardarComidas(pedidos, destino, comidasFinales, config);
      } else {
        // Mismo día: se cancelan las comidas que el turno nuevo no incluye y se agregan las que faltan.
        const aCancelar = vigentes.filter((p) => !comidasFinales.includes(p.tipoComida));
        if (aCancelar.length > 0) {
          await pedidos.update({ id: In(aCancelar.map((p) => p.id)) }, { estado: 'cancelado' });
        }
        await pedidos.update(
          { becadoId: becado.id, fecha: fechaActual, estado: 'pendiente' },
          { hospitalId: hospitalFinal, turnoDisponibleId: turnoFinalId },
        );
        const tiposVigentes = vigentes.map((p) => p.tipoComida);
        const aAgregar = comidasFinales.filter((t) => !tiposVigentes.includes(t));
        if (aAgregar.length > 0) await this.guardarComidas(pedidos, destino, aAgregar, config);
      }

      return {
        fecha: fechaFinal,
        hospitalId: hospitalFinal,
        turnoDisponibleId: turnoFinalId,
        comidas: TIPOS_COMIDA.filter((t) => comidasFinales.includes(t)),
      };
    });

    this.logger.log(`Becado ${becado.id} cambió su pedido del ${fechaActual}`);
    return resultado;
  }

  /**
   * Cancela el pedido completo de un día (todas sus comidas), libera el día y avisa a administración.
   * Mismo plazo que agendar: con 1 día de anticipación, hasta las 23:59 del día anterior.
   */
  async cancelar(becadoId: number | null, fecha: string, motivo?: string) {
    const becado = await this.becadoDe(becadoId);
    if (!esFechaValida(fecha)) throw new BadRequestException('Fecha inválida');

    const actuales = await this.pedidos.find({
      where: { becadoId: becado.id, fecha, estado: Not('cancelado') },
      relations: { hospital: true, turnoDisponible: true },
    });
    if (actuales.length === 0) throw new NotFoundException('No tienes un pedido agendado en esa fecha');
    if (actuales.some((p) => p.estado === 'entregado')) {
      throw new BadRequestException('Un pedido con comidas ya entregadas no se puede cancelar');
    }

    const { anticipacionMinimaDias: dias } = await this.configuracion.obtener();
    if (!cumpleAnticipacion(fecha, dias)) {
      throw new BadRequestException(`El pedido del ${fecha} solo se podía cancelar ${mensajePlazo(fecha, dias)}`);
    }

    const comidas = this.tiposOrdenados(actuales);
    await this.dataSource.transaction(async (em) => {
      const resultado = await em
        .getRepository(Pedido)
        .update({ id: In(actuales.map((p) => p.id)), estado: 'pendiente' }, { estado: 'cancelado' });
      if (resultado.affected !== actuales.length) {
        throw new ConflictException('El pedido cambió mientras lo cancelabas. Vuelve a intentarlo.');
      }
      await em.getRepository(Turno).delete({ becadoId: becado.id, fecha });

      // El aviso se guarda en la misma transacción: o se cancela y se avisa, o no pasa nada.
      await this.notificaciones.registrarCancelacion(em, {
        becado,
        fecha,
        comidas,
        hospital: actuales[0].hospital?.nombre ?? null,
        turno: actuales[0].turnoDisponible?.nombre ?? null,
        motivo: motivo?.trim() || null,
      });
    });

    this.logger.log(`Becado ${becado.id} canceló su pedido del ${fecha}`);
    return { fecha, estado: 'cancelado' as const, comidas, administracionNotificada: true };
  }

  /* --------------------------- Confirmación de recepción --------------------------- */

  /**
   * El residente confirma que recibió una comida. Un solo UPDATE con todas las condiciones:
   * que sea suya, que no esté cancelada, que no la haya confirmado antes y que sea de hoy o de
   * los últimos DIAS_PARA_CONFIRMAR días (no se confirma algo que aún no debía llegar).
   */
  async confirmarRecepcion(becadoId: number | null, pedidoId: number) {
    const becado = await this.becadoDe(becadoId);
    if (!(await this.configuracion.obtener()).requiereConfirmacionResidente) {
      throw new BadRequestException(
        'La confirmación de recepción está desactivada: las comidas quedan repartidas cuando el proveedor las entrega',
      );
    }
    const hoy = hoyChile();
    const resultado = await this.pedidos.update(
      {
        id: pedidoId,
        becadoId: becado.id,
        estado: Not('cancelado'),
        recibidoEn: IsNull(),
        fecha: Between(sumarDias(hoy, -DIAS_PARA_CONFIRMAR), hoy),
      },
      { recibidoEn: new Date() },
    );

    if (!resultado.affected) {
      const pedido = await this.pedidos.findOneBy({ id: pedidoId, becadoId: becado.id });
      if (!pedido) throw new NotFoundException('Pedido no encontrado');
      if (pedido.estado === 'cancelado') throw new BadRequestException('La comida está cancelada');
      if (pedido.recibidoEn) throw new ConflictException('Ya confirmaste esta comida');
      if (pedido.fecha > hoy) throw new BadRequestException('Solo puedes confirmar comidas de hoy o de días anteriores');
      throw new BadRequestException(`Solo se pueden confirmar comidas de los últimos ${DIAS_PARA_CONFIRMAR} días`);
    }

    const pedido = await this.pedidos.findOneOrFail({ where: { id: pedidoId }, relations: { hospital: true, turnoDisponible: true } });
    this.logger.log(`Becado ${becado.id} confirmó la recepción del pedido ${pedidoId}`);
    return this.aRespuesta(pedido);
  }

  /**
   * Lo que el residente tiene por confirmar (hoy y los últimos días) y sus totales del mes por
   * tipo de comida: cuántas confirmó él, cuántas el proveedor y cuántas ambos. Sin montos: el
   * residente no ve precios.
   */
  async recepciones(becadoId: number | null, q: RecepcionesQueryDto) {
    const becado = await this.becadoDe(becadoId);
    const hoy = hoyChile();
    const anio = q.anio ?? Number(hoy.slice(0, 4));
    const mes = q.mes ?? Number(hoy.slice(5, 7));
    const desde = `${anio}-${pad(mes)}-01`;
    const hasta = `${anio}-${pad(mes)}-${pad(ultimoDiaDelMes(anio, mes))}`;

    const { requiereConfirmacionResidente } = await this.configuracion.obtener();
    const [porConfirmar, totales] = await Promise.all([
      // Si no se exige la confirmación, no hay nada que confirmar.
      requiereConfirmacionResidente
        ? this.pedidos.find({
            where: {
              becadoId: becado.id,
              estado: Not('cancelado'),
              recibidoEn: IsNull(),
              fecha: Between(sumarDias(hoy, -DIAS_PARA_CONFIRMAR), hoy),
            },
            relations: { hospital: true, turnoDisponible: true },
          })
        : [],
      conciliar(this.pedidos, desde, hasta, requiereConfirmacionResidente, becado.id),
    ]);

    return {
      hoy,
      /** false => la confirmación está desactivada: la pantalla lo explica y no muestra la lista. */
      requiereConfirmacion: requiereConfirmacionResidente,
      diasParaConfirmar: DIAS_PARA_CONFIRMAR,
      porConfirmar: this.ordenar(porConfirmar).map((p) => this.aRespuesta(p)),
      totales: sinMontos(totales),
    };
  }

  /* ------------------------------- Ayudantes ------------------------------- */

  /** El becadoId viene del JWT. Igual se confirma en BD que la ficha siga activa. */
  private async becadoDe(becadoId: number | null | undefined): Promise<Becado> {
    if (!becadoId) throw new ForbiddenException('Tu cuenta no está vinculada a un becado');
    const becado = await this.becados.findOneBy({ id: becadoId, activo: true });
    if (!becado) throw new ForbiddenException('Tu ficha de becado está inactiva');
    return becado;
  }

  private async hospitalDe(id: number): Promise<Hospital> {
    const hospital = await this.hospitales.findOneBy({ id });
    if (!hospital) throw new NotFoundException('Hospital no encontrado');
    return hospital;
  }

  /** Un turno disponible para la especialidad del becado y que se pueda agendar ese día. */
  private async turnoParaFecha(becado: Becado, turnoId: number, fecha: string): Promise<TurnoDisponible> {
    const turno = await this.turnosDisponibles.paraResidente(turnoId, becado.especialidad);
    const motivo = motivoNoDisponible(turno, fecha, await this.calendarioService.esFeriado(fecha));
    if (motivo) throw new BadRequestException(motivo);
    return turno;
  }

  /** Fecha para un pedido nuevo (o la nueva fecha de un cambio): plazo de las 23:59 y tope de días. */
  private validarFechaNueva(fecha: string, dias: number) {
    if (!esFechaValida(fecha)) throw new BadRequestException('Fecha inválida');
    if (!cumpleAnticipacion(fecha, dias)) {
      throw new BadRequestException(`Para el ${fecha} solo se podía agendar ${mensajePlazo(fecha, dias)}`);
    }
    if (fecha > sumarDias(hoyChile(), MAX_DIAS_ANTICIPACION)) {
      throw new BadRequestException(`Solo puedes agendar con hasta ${MAX_DIAS_ANTICIPACION} días de anticipación`);
    }
  }

  /**
   * Registra comidas con el precio vigente (queda congelado en el pedido). La combinación
   * becado + fecha + comida es única: si estaba cancelada, se reactiva en vez de crear otra fila.
   */
  private async guardarComidas(
    pedidos: Repository<Pedido>,
    destino: { becadoId: number; fecha: string; hospitalId: number; turnoDisponibleId: number | null },
    tipos: TipoComida[],
    config: Configuracion,
  ): Promise<Pedido[]> {
    const { becadoId, fecha } = destino;
    const existentes = await pedidos.findBy({ becadoId, fecha, tipoComida: In(tipos) });
    const filas = tipos.map((tipoComida) => {
      const valorUnitario = config[CAMPO_COSTO[tipoComida]];
      const existente = existentes.find((p) => p.tipoComida === tipoComida);
      if (existente && existente.estado !== 'cancelado') {
        throw new ConflictException(`Ya tienes ${tipoComida} ese día`);
      }
      const datos = {
        estado: 'pendiente' as const,
        entregadoEn: null,
        entregadoPorId: null,
        recibidoEn: null,
        hospitalId: destino.hospitalId,
        turnoDisponibleId: destino.turnoDisponibleId,
        valorUnitario,
      };
      return existente ? Object.assign(existente, datos) : pedidos.create({ becadoId, fecha, tipoComida, ...datos });
    });
    return pedidos.save(filas);
  }

  private tiposOrdenados(filas: Pedido[]): TipoComida[] {
    return this.ordenar(filas).map((f) => f.tipoComida);
  }

  private ordenar(filas: Pedido[]) {
    return [...filas].sort(
      (a, b) =>
        a.fecha.localeCompare(b.fecha) || TIPOS_COMIDA.indexOf(a.tipoComida) - TIPOS_COMIDA.indexOf(b.tipoComida),
    );
  }

  private aRespuesta(p: Pedido) {
    const turno = p.turnoDisponible;
    return {
      id: p.id,
      fecha: p.fecha,
      tipoComida: p.tipoComida,
      estado: p.estado,
      /** Confirmación del proveedor (la comida se marcó como entregada). */
      entregadoProveedor: p.estado === 'entregado',
      /** Confirmación del propio residente. */
      recibido: p.recibidoEn !== null,
      recibidoEn: p.recibidoEn,
      hospitalId: p.hospitalId,
      hospital: p.hospital?.nombre ?? null,
      turnoDisponible: turno
        ? { id: turno.id, nombre: turno.nombre, horaInicio: turno.horaInicio, horaFin: turno.horaFin }
        : null,
    };
  }
}
