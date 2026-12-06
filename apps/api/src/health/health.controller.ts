import { Controller, Get, Logger, ServiceUnavailableException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { SkipThrottle } from '@nestjs/throttler';
import { DataSource } from 'typeorm';
import { Public } from '../common/roles.js';

/**
 * GET /api/health: lo usan Render y Docker para saber si la API está viva. Revisa también la base
 * de datos: sin BD la API no sirve, así que responde 503 y el hosting puede reiniciarla o avisar.
 */
@Controller('health')
export class HealthController {
  private readonly logger = new Logger('Health');

  constructor(@InjectDataSource() private readonly ds: DataSource) {}

  @Public()
  @SkipThrottle()
  @Get()
  async estado() {
    try {
      await this.ds.query('SELECT 1');
    } catch (e) {
      this.logger.error(`La base de datos no responde: ${(e as Error).message}`);
      throw new ServiceUnavailableException({ status: 'error', baseDeDatos: 'sin conexión' });
    }
    return { status: 'ok', baseDeDatos: 'ok' };
  }
}
