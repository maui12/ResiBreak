import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import bcrypt from 'bcryptjs';
import { Repository } from 'typeorm';
import { CorreoService } from '../correo/correo.service.js';
import {
  COSTO_CLAVE_TEMPORAL,
  DIAS_BIENVENIDA,
  generarClaveTemporal,
  MINUTOS_RECUPERACION,
  normalizarClaveTemporal,
} from './clave-temporal.js';
import { Usuario } from './usuario.entity.js';

/** Resultado del correo de bienvenida al crear una cuenta (lo muestran las pantallas de alta). */
export interface EstadoBienvenida {
  estado: 'enviado' | 'fallido' | 'sin-correo';
  /** false => CORREO_PROVEEDOR no está configurado: el correo solo se escribió en el log del servidor. */
  correoConfigurado: boolean;
}

/**
 * Genera las contraseñas temporales, las guarda (solo el hash) y envía el correo.
 * Cada cuenta tiene a lo más una vigente: una nueva reemplaza a la anterior.
 */
@Injectable()
export class ClavesTemporalesService {
  private readonly logger = new Logger('ClavesTemporales');

  constructor(
    @InjectRepository(Usuario) private readonly usuarios: Repository<Usuario>,
    private readonly correo: CorreoService,
  ) {}

  /** false => los correos no salen (modo consola): las pantallas lo avisan. */
  get correoConfigurado(): boolean {
    return this.correo.proveedor !== 'consola';
  }

  /** Correo de bienvenida con una contraseña temporal de DIAS_BIENVENIDA días. Lanza 503 si no se pudo enviar. */
  async enviarBienvenida(usuarioId: number): Promise<void> {
    const u = await this.buscar(usuarioId);
    if (!u.activo) throw new BadRequestException('La cuenta está desactivada');
    if (!u.email) throw new BadRequestException('La cuenta no tiene correo');

    const claveTemporal = await this.asignar(u.id, DIAS_BIENVENIDA * 24 * 60);
    await this.correo.enviarInvitacion(u.email, {
      nombre: this.nombre(u),
      rut: formatearRut(u.rut),
      claveTemporal,
      venceEnDias: DIAS_BIENVENIDA,
      enlace: this.enlaceLogin(),
    });
    await this.usuarios.update(u.id, { bienvenidaEnviadaEn: new Date() });
  }

  /** Para las altas: no lanza; devuelve cómo le fue al correo para mostrarlo en pantalla. */
  async bienvenidaAlCrear(usuarioId: number, email: string | null): Promise<EstadoBienvenida> {
    const base = { correoConfigurado: this.correoConfigurado };
    if (!email) return { ...base, estado: 'sin-correo' };
    try {
      await this.enviarBienvenida(usuarioId);
      return { ...base, estado: 'enviado' };
    } catch {
      // El detalle ya quedó en el log (CorreoService). El admin puede reenviarlo desde "Editar usuario".
      return { ...base, estado: 'fallido' };
    }
  }

  /**
   * Bienvenida a muchas cuentas (importación desde Excel), en segundo plano y de a una: no hace
   * esperar al admin y no satura el servidor de correo. Los errores quedan en el log.
   */
  bienvenidaEnSegundoPlano(usuarioIds: number[]): void {
    if (usuarioIds.length === 0) return;
    void (async () => {
      let enviados = 0;
      for (const id of usuarioIds) {
        try {
          await this.enviarBienvenida(id);
          enviados++;
        } catch (e) {
          this.logger.warn(`No se envió la bienvenida al usuario id=${id}: ${(e as Error).message}`);
        }
      }
      this.logger.log(`Correos de bienvenida de la importación: ${enviados} de ${usuarioIds.length} enviados`);
    })();
  }

  /** "¿Olvidaste tu contraseña?": contraseña temporal de MINUTOS_RECUPERACION minutos. */
  async enviarRecuperacion(usuarioId: number): Promise<void> {
    const u = await this.buscar(usuarioId);
    if (!u.activo || !u.email) return;
    const claveTemporal = await this.asignar(u.id, MINUTOS_RECUPERACION);
    await this.correo.enviarRecuperacion(u.email, {
      nombre: this.nombre(u),
      claveTemporal,
      venceEnMinutos: MINUTOS_RECUPERACION,
      enlace: this.enlaceLogin(),
    });
  }

  /** Guarda el hash de una contraseña temporal nueva y la devuelve en claro (solo para el correo). */
  private async asignar(usuarioId: number, minutos: number): Promise<string> {
    const clave = generarClaveTemporal();
    await this.usuarios.update(usuarioId, {
      claveTemporalHash: await bcrypt.hash(normalizarClaveTemporal(clave), COSTO_CLAVE_TEMPORAL),
      claveTemporalVence: new Date(Date.now() + minutos * 60_000),
    });
    return clave;
  }

  private async buscar(id: number) {
    const u = await this.usuarios.findOne({ where: { id }, relations: { becado: true } });
    if (!u) throw new NotFoundException('Usuario no encontrado');
    return u;
  }

  private nombre(u: Usuario) {
    return u.becado?.nombre ?? u.nombre ?? 'usuario';
  }

  private enlaceLogin() {
    return this.correo.urlApp ? `${this.correo.urlApp}/login` : undefined;
  }
}

/** "12345678-5" => "12.345.678-5" (como lo escriben las personas). */
function formatearRut(rut: string) {
  const [cuerpo, dv] = rut.split('-');
  return `${cuerpo.replace(/\B(?=(\d{3})+(?!\d))/g, '.')}-${dv}`;
}
