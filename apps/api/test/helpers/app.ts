import type { INestApplication } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { Usuario } from '../../src/auth/usuario.entity.js';
import { AppModule } from '../../src/app.module.js';
import { Becado } from '../../src/becados/becado.entity.js';
import { normalizarRut } from '../../src/common/rut.js';
import { Configuracion } from '../../src/configuracion/configuracion.entity.js';
import { configurarApp, OPCIONES_APP } from '../../src/configurar-app.js';
import { Notificacion } from '../../src/notificaciones/notificacion.entity.js';
import { Pedido } from '../../src/pedidos/pedido.entity.js';
import { Turno } from '../../src/turnos/turno.entity.js';
import { TurnoDisponible } from '../../src/turnos-disponibles/turno-disponible.entity.js';

export async function crearApp(): Promise<INestApplication> {
  const modulo = await Test.createTestingModule({ imports: [AppModule] }).compile();
  const app = modulo.createNestApplication<NestExpressApplication>(OPCIONES_APP);
  configurarApp(app); // misma configuración que en producción
  await app.init(); // al iniciar se crean el admin y los hospitales
  return app;
}

/** Deja la BD limpia, conservando al admin y los hospitales que crea la propia app. */
export async function limpiarDatos(app: INestApplication) {
  const ds = app.get(DataSource);
  await ds.getRepository(Notificacion).createQueryBuilder().delete().execute();
  await ds.getRepository(Pedido).createQueryBuilder().delete().execute();
  await ds.getRepository(TurnoDisponible).createQueryBuilder().delete().execute();
  await ds.getRepository(Turno).createQueryBuilder().delete().execute();
  await ds.getRepository(Usuario).createQueryBuilder().delete().where(`rol <> 'admin'`).execute();
  await ds.getRepository(Becado).createQueryBuilder().delete().execute();
  // Vuelve a los valores por defecto (se recrea sola en la próxima lectura).
  await ds.getRepository(Configuracion).createQueryBuilder().delete().execute();
}

/**
 * Las cuentas que crea el admin deben cambiar la contraseña en su primer ingreso (token con cc).
 * La mayoría de los tests no prueba eso: esto deja la cuenta como si ya la hubiera cambiado.
 */
export async function sinCambioObligatorio(app: INestApplication, rut: string) {
  await app.get(DataSource).getRepository(Usuario).update({ rut: normalizarRut(rut) }, { debeCambiarClave: false });
}

/** Inicia sesión con una cuenta "lista para usar" (sin el cambio de contraseña obligatorio). */
export async function login(app: INestApplication, rut: string, password: string): Promise<string> {
  await sinCambioObligatorio(app, rut);
  const res = await request(app.getHttpServer()).post('/api/auth/login').send({ rut, password });
  if (!res.body.accessToken) throw new Error(`Login falló (${res.status}): ${JSON.stringify(res.body)}`);
  return res.body.accessToken;
}