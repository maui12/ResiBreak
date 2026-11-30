import { Body, Controller, Get, HttpCode, Patch, Post } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { PermiteCambioClave, Public, Roles, TODOS_LOS_ROLES } from '../common/roles.js';
import { UsuarioActual } from '../common/usuario-actual.js';
import { AuthService } from './auth.service.js';
import { ActualizarMiCuentaDto, CambiarClaveDto, LoginDto, OlvideClaveDto } from './dto/login.dto.js';
import type { JwtPayload } from './jwt-payload.js';

@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  /** Devuelve { accessToken, rol, becadoId, hospitalId, debeCambiarClave }. */
  @Public()
  @Throttle({ default: { limit: 5, ttl: 60_000 } }) // 5 intentos por minuto
  @HttpCode(200)
  @Post('login')
  login(@Body() dto: LoginDto) {
    return this.auth.login(dto.rut, dto.password);
  }

  /** "¿Olvidaste tu contraseña?": envía una contraseña temporal al correo de la cuenta. */
  @Public()
  @Throttle({ default: { limit: 3, ttl: 60_000 } })
  @HttpCode(200)
  @Post('olvide-clave')
  olvideClave(@Body() dto: OlvideClaveDto) {
    return this.auth.olvideClave(dto.rut);
  }

  /** "Mi cuenta": RUT, rol, nombre, especialidad (residentes) y correo de la propia cuenta. */
  @Roles(...TODOS_LOS_ROLES)
  @Get('mi-cuenta')
  miCuenta(@UsuarioActual() actual: JwtPayload) {
    return this.auth.miCuenta(actual);
  }

  /** Cambiar el correo propio { email, claveActual }. */
  @Roles(...TODOS_LOS_ROLES)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Patch('mi-cuenta')
  actualizarMiCuenta(@UsuarioActual() actual: JwtPayload, @Body() dto: ActualizarMiCuentaDto) {
    return this.auth.actualizarMiCuenta(actual, dto);
  }

  /** Elegir contraseña nueva (obligatorio tras entrar con una temporal). Devuelve una sesión nueva. */
  @Roles(...TODOS_LOS_ROLES)
  @PermiteCambioClave()
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @HttpCode(200)
  @Post('cambiar-clave')
  cambiarClave(@UsuarioActual() actual: JwtPayload, @Body() dto: CambiarClaveDto) {
    return this.auth.cambiarClave(actual, dto);
  }
}
