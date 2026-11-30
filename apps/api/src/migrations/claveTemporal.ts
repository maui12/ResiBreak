import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Contraseña temporal (correo de bienvenida y "¿Olvidaste tu contraseña?"): su hash, cuándo vence y
 * cuándo se envió el último correo de bienvenida. Idempotente, como las demás.
 */
export class ClaveTemporal1795900000000 implements MigrationInterface {
  name = 'ClaveTemporal1795900000000';

  public async up(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE IF EXISTS "usuarios" ADD COLUMN IF NOT EXISTS "claveTemporalHash" character varying(100)`);
    await q.query(`ALTER TABLE IF EXISTS "usuarios" ADD COLUMN IF NOT EXISTS "claveTemporalVence" TIMESTAMP WITH TIME ZONE`);
    await q.query(`ALTER TABLE IF EXISTS "usuarios" ADD COLUMN IF NOT EXISTS "bienvenidaEnviadaEn" TIMESTAMP WITH TIME ZONE`);
  }

  public async down(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE IF EXISTS "usuarios" DROP COLUMN IF EXISTS "bienvenidaEnviadaEn"`);
    await q.query(`ALTER TABLE IF EXISTS "usuarios" DROP COLUMN IF EXISTS "claveTemporalVence"`);
    await q.query(`ALTER TABLE IF EXISTS "usuarios" DROP COLUMN IF EXISTS "claveTemporalHash"`);
  }
}
