import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  OnModuleInit,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import bcrypt from 'bcryptjs';
import { Not, Repository } from 'typeorm';
import { Rol } from '../common/roles.js';
import { esRutValido, normalizarRut } from '../common/rut.js';
import { normalizarClaveTemporal } from './clave-temporal.js';
import { ClavesTemporalesService } from './claves-temporales.service.js';
import type { ActualizarMiCuentaDto, CambiarClaveDto } from './dto/login.dto.js';
import { LARGO_MINIMO_CLAVE } from './dto/usuario.dto.js';
import type { JwtPayload } from './jwt-payload.js';
import { Usuario } from './usuario.entity.js';

// Se compara contra este hash cuando el RUT no existe, para que el tiempo de respuesta
// no revele qué RUT están registrados.
const HASH_FALSO = bcrypt.hashSync('no-existe', 12);
const MAX_INTENTOS = 5;
const MINUTOS_BLOQUEO = 15;
const MENSAJE_FALLO = 'Credenciales inválidas o cuenta bloqueada temporalmente';
/** Siempre el mismo, exista o no el RUT: así no se puede averiguar quién está registrado. */
export const MENSAJE_OLVIDE_CLAVE =
  'Si el RUT está registrado y tiene un correo asociado, te enviamos una contraseña temporal. ' +
  'Revisa tu bandeja de entrada y la carpeta de spam. Si no te llega, pide ayuda al administrador.';

@Injectable()
export class AuthService implements OnModuleInit {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    @InjectRepository(Usuario) private readonly usuarios: Repository<Usuario>,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
    private readonly claves: ClavesTemporalesService,
  ) {}

  /** Crea el primer administrador con ADMIN_RUT / ADMIN_PASSWORD si no hay usuarios. */
  async onModuleInit() {
    if ((await this.usuarios.count()) > 0) return;
    const rutEnv = this.config.get<string>('ADMIN_RUT');
    const password = this.config.get<string>('ADMIN_PASSWORD');
    if (!rutEnv || !password) {
      this.logger.warn('No hay usuarios y faltan ADMIN_RUT / ADMIN_PASSWORD: nadie podrá iniciar sesión.');
      return;
    }
    if (!esRutValido(rutEnv)) {
      this.logger.error('ADMIN_RUT no es un RUT válido. No se creó el administrador.');
      return;
    }
    if (password.length < LARGO_MINIMO_CLAVE) {
      this.logger.error(`ADMIN_PASSWORD debe tener al menos ${LARGO_MINIMO_CLAVE} caracteres. No se creó el administrador.`);
      return;
    }
    const rut = normalizarRut(rutEnv);
    await this.usuarios.save(
      this.usuarios.create({ rut, passwordHash: await bcrypt.hash(password, 12), rol: Rol.ADMIN }),
    );
    this.logger.log('Administrador inicial creado');
  }

  /**
   * Entra con la contraseña real o con la temporal del correo (si está vigente). La temporal sirve
   * una sola vez: al usarla se borra y la persona debe elegir una contraseña nueva.
   */
  async login(rutIngresado: string, password: string) {
    // El DTO ya normaliza ("12.345.678-5" -> "12345678-5"); se repite aquí por si se llama sin pasar por el DTO.
    const rut = normalizarRut(rutIngresado);
    const usuario = await this.usuarios
      .createQueryBuilder('u')
      .addSelect('u.passwordHash')
      .addSelect('u.claveTemporalHash')
      .where('u.rut = :rut AND u.activo = true', { rut })
      .getOne();

    const bloqueado = !!usuario?.bloqueadoHasta && usuario.bloqueadoHasta > new Date();
    // Una cuenta sin contraseña todavía (CLAVE_PENDIENTE, no es un hash bcrypt) nunca coincide, pero
    // igual se compara contra HASH_FALSO para que el tiempo de respuesta sea el mismo.
    const hashReal = usuario?.passwordHash?.startsWith('$2') ? usuario.passwordHash : null;
    const coincideReal = (await bcrypt.compare(password, hashReal ?? HASH_FALSO)) && hashReal !== null;

    let conTemporal = false;
    if (!coincideReal && !bloqueado && usuario?.claveTemporalHash && usuario.claveTemporalVence! > new Date()) {
      conTemporal = await bcrypt.compare(normalizarClaveTemporal(password), usuario.claveTemporalHash);
      // Un solo uso: solo la "gana" quien la borra primero (dos ingresos a la vez no la reutilizan).
      if (conTemporal) conTemporal = await this.consumirTemporal(usuario.id, usuario.claveTemporalHash);
    }

    if (!usuario || bloqueado || !(coincideReal || conTemporal)) {
      if (usuario && !bloqueado) await this.registrarFallo(usuario);
      throw new UnauthorizedException(MENSAJE_FALLO);
    }

    await this.usuarios.update(usuario.id, {
      intentosFallidos: 0,
      bloqueadoHasta: null,
      ultimoLoginEn: new Date(),
    });
    return this.sesion(usuario, usuario.debeCambiarClave || conTemporal);
  }

  /** Envía una contraseña temporal al correo de la cuenta. La respuesta no revela si el RUT existe. */
  async olvideClave(rut: string) {
    const usuario = await this.usuarios.findOne({ where: { rut, activo: true }, select: { id: true, email: true } });
    if (usuario?.email) {
      // Sin esperar el envío: así el tiempo de respuesta tampoco delata si la cuenta existe.
      this.claves.enviarRecuperacion(usuario.id).catch((e: Error) => {
        this.logger.warn(`No se pudo enviar la recuperación (usuario id=${usuario.id}): ${e.message}`);
      });
    }
    return { mensaje: MENSAJE_OLVIDE_CLAVE };
  }

  /**
   * Cambia la contraseña. Pide la actual, salvo justo después de entrar con una temporal (token cc)
   * o con la que asignó el admin. Devuelve una sesión nueva, ya sin la marca de cambio obligatorio.
   */
  async cambiarClave(actual: JwtPayload, dto: CambiarClaveDto) {
    const usuario = await this.usuarios
      .createQueryBuilder('u')
      .addSelect('u.passwordHash')
      .where('u.id = :id AND u.activo = true', { id: actual.sub })
      .getOne();
    if (!usuario) throw new UnauthorizedException('La cuenta no existe o está desactivada');

    const hashReal = usuario.passwordHash.startsWith('$2') ? usuario.passwordHash : null;
    const obligatorio = !!actual.cc && usuario.debeCambiarClave;
    if (!obligatorio) {
      if (!dto.claveActual) throw new BadRequestException('Ingresa tu contraseña actual');
      if (!hashReal || !(await bcrypt.compare(dto.claveActual, hashReal))) {
        throw new BadRequestException('La contraseña actual no es correcta');
      }
    }
    if (hashReal && (await bcrypt.compare(dto.claveNueva, hashReal))) {
      throw new BadRequestException('La contraseña nueva debe ser distinta de la actual');
    }

    // Se sube la versión de sesión: las demás sesiones abiertas (por ejemplo, una robada) dejan de servir.
    const versionToken = usuario.versionToken + 1;
    await this.usuarios.update(usuario.id, {
      passwordHash: await bcrypt.hash(dto.claveNueva, 12),
      debeCambiarClave: false,
      claveTemporalHash: null,
      claveTemporalVence: null,
      intentosFallidos: 0,
      bloqueadoHasta: null,
      versionToken,
    });
    this.logger.log(`Contraseña cambiada (usuario id=${usuario.id}); sesiones anteriores revocadas`);
    return this.sesion({ ...usuario, versionToken }, false);
  }

  /** "Mi cuenta": los datos de la propia cuenta (nunca el hash de la contraseña). */
  async miCuenta(actual: JwtPayload) {
    const u = await this.usuarios.findOne({ where: { id: actual.sub, activo: true }, relations: { becado: true } });
    if (!u) throw new UnauthorizedException('La cuenta no existe o está desactivada');
    return {
      rut: u.rut,
      rol: u.rol,
      nombre: u.becado?.nombre ?? u.nombre,
      especialidad: u.becado?.especialidad ?? null,
      email: u.email,
      ultimoLoginEn: u.ultimoLoginEn,
    };
  }

  /**
   * Cambia el correo propio. Pide la contraseña actual: el correo es el que recibe la recuperación de
   * contraseña, y así alguien con una sesión abierta ajena no puede poner el suyo y quedarse con la cuenta.
   */
  async actualizarMiCuenta(actual: JwtPayload, dto: ActualizarMiCuentaDto) {
    const u = await this.usuarios
      .createQueryBuilder('u')
      .addSelect('u.passwordHash')
      .where('u.id = :id AND u.activo = true', { id: actual.sub })
      .getOne();
    if (!u) throw new UnauthorizedException('La cuenta no existe o está desactivada');

    const hashReal = u.passwordHash.startsWith('$2') ? u.passwordHash : null;
    if (!hashReal || !(await bcrypt.compare(dto.claveActual, hashReal))) {
      throw new BadRequestException('La contraseña actual no es correcta');
    }
    if (dto.email !== u.email) {
      if (await this.usuarios.existsBy({ email: dto.email, id: Not(u.id) })) {
        throw new ConflictException('Ese correo ya lo usa otra cuenta');
      }
      // Si igual choca (dos cambios a la vez), el UNIQUE de la BD responde 409 (QueryFailedFilter).
      await this.usuarios.update(u.id, { email: dto.email });
      this.logger.log(`Correo de la cuenta actualizado (usuario id=${u.id})`);
    }
    return this.miCuenta(actual);
  }

  private async sesion(usuario: Usuario, debeCambiarClave: boolean) {
    const payload: JwtPayload = {
      sub: usuario.id,
      rol: usuario.rol,
      becadoId: usuario.becadoId,
      hospitalId: usuario.hospitalId,
      v: usuario.versionToken,
      ...(debeCambiarClave ? { cc: true as const } : {}),
    };
    const accessToken = await this.jwt.signAsync(payload);
    return { accessToken, rol: usuario.rol, becadoId: usuario.becadoId, hospitalId: usuario.hospitalId, debeCambiarClave };
  }

  /** Borra la temporal y marca el cambio obligatorio. false si otra petición ya la había usado. */
  private async consumirTemporal(id: number, hash: string) {
    const r = await this.usuarios
      .createQueryBuilder()
      .update(Usuario)
      .set({ claveTemporalHash: null, claveTemporalVence: null, debeCambiarClave: true })
      .where('id = :id AND "claveTemporalHash" = :hash', { id, hash })
      .execute();
    return !!r.affected;
  }

  /**
   * Suma un intento fallido con un UPDATE atómico (intentosFallidos + 1 en la propia BD).
   * Así, varias peticiones simultáneas no pueden "pisar" el contador y saltarse el bloqueo.
   * Al llegar a MAX_INTENTOS se bloquea la cuenta MINUTOS_BLOQUEO minutos y se reinicia el contador.
   */
  private async registrarFallo(usuario: Usuario) {
    const resultado = await this.usuarios
      .createQueryBuilder()
      .update(Usuario)
      .set({ intentosFallidos: () => '"intentosFallidos" + 1' })
      .where('id = :id', { id: usuario.id })
      .returning(['intentosFallidos'])
      .execute();

    const intentos = Number((resultado.raw as { intentosFallidos: number }[])[0]?.intentosFallidos ?? 0);
    if (intentos < MAX_INTENTOS) return;

    // Solo bloquea quien llega primero al tope (la condición evita bloqueos dobles).
    const bloqueo = await this.usuarios
      .createQueryBuilder()
      .update(Usuario)
      .set({ intentosFallidos: 0, bloqueadoHasta: () => `now() + interval '${MINUTOS_BLOQUEO} minutes'` })
      .where('id = :id AND "intentosFallidos" >= :max', { id: usuario.id, max: MAX_INTENTOS })
      .execute();
    if (bloqueo.affected) {
      this.logger.warn(`Cuenta bloqueada ${MINUTOS_BLOQUEO} min por intentos fallidos (usuario id=${usuario.id})`);
    }
  }
}
