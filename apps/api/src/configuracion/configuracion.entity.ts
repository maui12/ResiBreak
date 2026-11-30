import { Column, Entity, PrimaryColumn, UpdateDateColumn } from 'typeorm';

/**
 * Configuración del sistema: una sola fila (id = 1). Cada valor se lee en el momento en que se usa,
 * así que un cambio se aplica de inmediato en todo el sistema.
 *
 * Para agregar una configuración nueva:
 *   1. Agregar la columna aquí, con un `default` (así la fila existente la recibe sola).
 *   2. Agregar el campo, con sus validaciones, en dto/actualizar-configuracion.dto.ts.
 *   3. Usarla donde corresponda leyendo ConfiguracionService.obtener().
 *   4. En la app móvil, agregar su entrada en src/constants/configuracion.ts (la pantalla se arma sola).
 */
@Entity('configuracion')
export class Configuracion {
  @PrimaryColumn({ type: 'int' })
  id: number;

  /** Alerta del panel: becados con más turnos que esto en el mes. No bloquea. */
  @Column({ type: 'int', default: 6 })
  maxTurnosMes: number;

  /**
   * Días de anticipación para agendar, cambiar o cancelar un pedido, en hora de Chile.
   * 1 (por defecto) = se puede hasta las 23:59 del día anterior; 0 = hasta las 23:59 del mismo día.
   */
  @Column({ type: 'int', default: 1 })
  anticipacionMinimaDias: number;

  /** Sin uso por ahora (los hospitales se eligen en cada pedido). Se conserva por compatibilidad. */
  @Column({ type: 'varchar', length: 80, default: 'Ovalle' })
  hospitalActivo: string;

  // Costos en pesos chilenos (enteros, CLP no usa decimales). Se copian al pedido al crearlo:
  // cambiarlos solo afecta a los pedidos futuros.
  @Column({ type: 'int', default: 4200 })
  costoDesayuno: number;

  @Column({ type: 'int', default: 6500 })
  costoAlmuerzo: number;

  @Column({ type: 'int', default: 3800 })
  costoOnce: number;

  @Column({ type: 'int', default: 6200 })
  costoCena: number;

  /**
   * Método de entrega:
   *  - true (por defecto): una comida queda "repartida" cuando la marca el proveedor Y el residente
   *    confirma que la recibió (con una sola confirmación queda "parcialmente repartida");
   *  - false: basta con que el proveedor la marque como entregada. Los residentes no ven la opción
   *    de confirmar recepción.
   * Se aplica al leer: cambiarla recalcula también los estados y totales de los días anteriores.
   */
  @Column({ type: 'boolean', default: true })
  requiereConfirmacionResidente: boolean;

  @UpdateDateColumn()
  actualizadoEn: Date;
}
