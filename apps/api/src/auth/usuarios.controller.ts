import { Body, Controller, Delete, Get, HttpCode, Param, ParseIntPipe, Patch, Post, Query } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { Rol, Roles } from '../common/roles.js';
import { UsuarioActual } from '../common/usuario-actual.js';
import { ActualizarUsuarioDto, CrearResidenteDto, CrearUsuarioDto, ListarUsuariosQueryDto } from './dto/usuario.dto.js';
import type { JwtPayload } from './jwt-payload.js';
import { UsuariosService } from './usuarios.service.js';

/** Administrar usuarios (solo admin). Pantallas: web /admin/usuarios y móvil admin/usuarios. */
@Roles(Rol.ADMIN)
@Controller('usuarios')
export class UsuariosController {
  constructor(private readonly usuarios: UsuariosService) {}

  /** Crea una cuenta de administrador, consulta o proveedor (o la de un residente con ficha ya creada). */
  @Post()
  crear(@Body() dto: CrearUsuarioDto) {
    return this.usuarios.crear(dto);
  }

  /** Alta manual de un residente: { nombre, rut, especialidad, email } => ficha + cuenta. */
  @Post('residentes')
  crearResidente(@Body() dto: CrearResidenteDto) {
    return this.usuarios.crearResidente(dto);
  }

  /** ?tipo=residentes | administradores (incluye consulta) | proveedores. Sin tipo: todas. */
  @Get()
  listar(@Query() q: ListarUsuariosQueryDto) {
    return this.usuarios.listar(q.tipo);
  }

  @Get(':id')
  obtener(@Param('id', ParseIntPipe) id: number) {
    return this.usuarios.obtener(id);
  }

  /** Envía (o reenvía) el correo de bienvenida con una contraseña temporal nueva. */
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @HttpCode(200)
  @Post(':id/bienvenida')
  enviarBienvenida(@Param('id', ParseIntPipe) id: number) {
    return this.usuarios.enviarBienvenida(id);
  }

  /**
   * Elimina la cuenta. Los pedidos y registros anteriores se conservan a nombre de la persona
   * (en residentes, la ficha queda desactivada). No se puede eliminar la propia cuenta.
   */
  @HttpCode(204)
  @Delete(':id')
  eliminar(@Param('id', ParseIntPipe) id: number, @UsuarioActual() actual: JwtPayload) {
    return this.usuarios.eliminar(id, actual.sub);
  }

  /** Editar nombre, correo, especialidad (residentes), rol (admin <-> consulta), activo o contraseña. */
  @Patch(':id')
  actualizar(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: ActualizarUsuarioDto,
    @UsuarioActual() actual: JwtPayload,
  ) {
    return this.usuarios.actualizar(id, dto, actual.sub);
  }
}
