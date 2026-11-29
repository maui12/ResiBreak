import { Injectable, Logger, NotFoundException, type OnApplicationBootstrap, type OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import type { MesQueryDto } from '../common/dto/mes-query.dto.js';
import { hoyChile } from '../common/fecha-chile.js';
import { rangoMes } from '../common/fechas.js';
import { Turno } from '../turnos/turno.entity.js';
import { construirMes, esFinDeSemana, type TipoDia } from './calendario.util.js';
import type { CrearFeriadoDto } from './dto/crear-feriado.dto.js';
import { Feriado } from './feriado.entity.js';
import { feriadosLegalesChile } from './feriados-chile.js';

const UN_DIA_MS = 24 * 60 * 60 * 1000;

@Injectable()
export class CalendarioService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(CalendarioService.name);
  private temporizador?: NodeJS.Timeout;

  constructor(
    @InjectRepository(Feriado) private readonly feriados: Repository<Feriado>,
    @InjectRepository(Turno) private readonly turnos: Repository<Turno>,
    private readonly config: ConfigService,
  ) {}

  /**
   * Al iniciar (y luego una vez al día) se asegura de que el año actual y el siguiente tengan
   * feriados. Solo carga un año si está vacío, para no volver a crear un feriado que el admin borró.
   * Se desactiva con FERIADOS_AUTOCARGA=false (lo usan los tests).
   */
  async onApplicationBootstrap() {
    if (this.config.get<string>('FERIADOS_AUTOCARGA') === 'false') return;
    await this.asegurarFeriadosProximos();
    this.temporizador = setInterval(() => void this.asegurarFeriadosProximos(), UN_DIA_MS);
    this.temporizador.unref(); // no impide que el proceso termine
  }

  onModuleDestroy() {
    clearInterval(this.temporizador);
  }

  async asegurarFeriadosProximos() {
    const anio = Number(hoyChile().slice(0, 4));
    for (const a of [anio, anio + 1]) {
      try {
        if ((await this.listarFeriados(a)).length > 0) continue;
        const { agregados } = await this.cargarFeriadosLegales(a);
        this.logger.log(`Feriados legales ${a} cargados automáticamente (${agregados})`);
      } catch (e) {
        this.logger.error(`No se pudieron cargar los feriados de ${a}: ${(e as Error).message}`);
      }
    }
  }

  /**
   * Agrega los feriados legales de Chile del año. Es idempotente: las fechas que ya existen
   * (cargadas antes o a mano) no se tocan. Elecciones y feriados regionales se agregan a mano.
   */
  async cargarFeriadosLegales(anio: number) {
    const legales = feriadosLegalesChile(anio);
    const r = await this.feriados
      .createQueryBuilder()
      .insert()
      .into(Feriado)
      .values(legales)
      .orIgnore() // ON CONFLICT DO NOTHING (fecha es única)
      .returning(['id'])
      .execute();
    const agregados = r.raw.length as number;
    return { anio, agregados, existentes: legales.length - agregados, feriados: await this.listarFeriados(anio) };
  }

  async obtenerMes(q: MesQueryDto) {
    const { desde, hasta } = rangoMes(q.anio, q.mes);

    const [feriados, filas] = await Promise.all([
      this.feriados
        .createQueryBuilder('f')
        .where('f.fecha >= :desde AND f.fecha < :hasta', { desde, hasta })
        .getMany(),
      this.turnos
        .createQueryBuilder('t')
        .select(`TO_CHAR(t.fecha, 'YYYY-MM-DD')`, 'fecha')
        .addSelect('COUNT(*)', 'n')
        .where('t.fecha >= :desde AND t.fecha < :hasta', { desde, hasta })
        .groupBy('t.fecha')
        .getRawMany<{ fecha: string; n: string }>(),
    ]);

    const turnosPorFecha = Object.fromEntries(filas.map((f) => [f.fecha, Number(f.n)]));
    return construirMes(q.anio, q.mes, new Set(feriados.map((f) => f.fecha)), turnosPorFecha);
  }

  /** Tipo de un día puntual (lo usa el módulo de turnos). */
  async tipoDia(fecha: string): Promise<TipoDia> {
    const [anio, mes, dia] = fecha.split('-').map(Number);
    if (esFinDeSemana(anio, mes, dia)) return '24h';
    return (await this.feriados.existsBy({ fecha })) ? '24h' : 'normal';
  }

  esFeriado(fecha: string): Promise<boolean> {
    return this.feriados.existsBy({ fecha });
  }

  listarFeriados(anio: number) {
    return this.feriados
      .createQueryBuilder('f')
      .where('f.fecha >= :desde AND f.fecha < :hasta', { desde: `${anio}-01-01`, hasta: `${anio + 1}-01-01` })
      .orderBy('f.fecha', 'ASC')
      .getMany();
  }

  crearFeriado(dto: CrearFeriadoDto) {
    return this.feriados.save(this.feriados.create(dto));
  }

  async eliminarFeriado(id: number) {
    const r = await this.feriados.delete({ id });
    if (!r.affected) throw new NotFoundException('Feriado no encontrado');
  }
}
