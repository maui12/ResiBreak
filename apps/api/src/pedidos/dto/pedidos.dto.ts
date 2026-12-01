import { Type } from 'class-transformer';
import { ArrayNotEmpty, IsArray, IsIn, IsInt, IsOptional, Min } from 'class-validator';
import { ESTADOS_PEDIDO, TIPOS_COMIDA } from './../../common/comidas.js';
import type { EstadoPedido, TipoComida } from './../../common/comidas.js';
import { MesQueryDto } from '../../common/dto/mes-query.dto.js';
import { FechaISO } from '../../common/validators.js';

export class CrearPedidoDto {
  @IsInt() @Min(1)
  becadoId: number;

  @FechaISO()
  fecha: string;

  @IsArray() @ArrayNotEmpty() @IsIn([...TIPOS_COMIDA], { each: true })
  comidas: TipoComida[];

  /** Hospital de entrega (los becados no tienen hospital fijo). */
  @IsInt() @Min(1)
  hospitalId: number;
}

/**
 * Corrección de administración: marca como entregadas (o vuelve a pendientes) todas las comidas no
 * canceladas de un becado en un día. Para cancelar se usa el flujo del residente (libera el turno y avisa).
 */
export class CambiarEstadoDto {
  @IsInt() @Min(1)
  becadoId: number;

  @FechaISO()
  fecha: string;

  @IsIn(['pendiente', 'entregado'], { message: 'estado debe ser "pendiente" o "entregado"' })
  estado: Exclude<EstadoPedido, 'cancelado'>;
}

export class ListarPedidosQueryDto extends MesQueryDto {
  @IsOptional() @Type(() => Number) @IsInt() @Min(1)
  hospitalId?: number;

  @IsOptional() @IsIn([...ESTADOS_PEDIDO])
  estado?: EstadoPedido;
}