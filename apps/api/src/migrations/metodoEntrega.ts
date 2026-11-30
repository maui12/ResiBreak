import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Método de entrega: si para que una comida quede "repartida" basta la marca del proveedor o
 * también se exige la confirmación del residente. Por defecto se exige (como hasta ahora).
 * Idempotente, como las demás.
 */
export class MetodoEntrega1796000000000 implements MigrationInterface {
  name = 'MetodoEntrega1796000000000';

  public async up(q: QueryRunner): Promise<void> {
    await q.query(
      `ALTER TABLE IF EXISTS "configuracion" ADD COLUMN IF NOT EXISTS "requiereConfirmacionResidente" boolean NOT NULL DEFAULT true`,
    );
  }

  public async down(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE IF EXISTS "configuracion" DROP COLUMN IF EXISTS "requiereConfirmacionResidente"`);
  }
}
