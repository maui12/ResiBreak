import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Revocación de sesiones: versión de los tokens de cada cuenta (ver Usuario.versionToken y
 * jwt-auth.guard.ts). Empieza en 0, que es también lo que vale un token antiguo sin versión:
 * las sesiones abiertas siguen funcionando hasta que algo las invalide. Idempotente, como las demás.
 */
export class VersionToken1796100000000 implements MigrationInterface {
  name = 'VersionToken1796100000000';

  public async up(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE IF EXISTS "usuarios" ADD COLUMN IF NOT EXISTS "versionToken" integer NOT NULL DEFAULT 0`);
  }

  public async down(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE IF EXISTS "usuarios" DROP COLUMN IF EXISTS "versionToken"`);
  }
}
