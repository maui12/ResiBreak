//test: el admin carga los feriados legales de un año y estos convierten el día en guardia de 24 h.
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { Feriado } from '../src/calendario/feriado.entity.js';
import { crearApp, login } from './helpers/app.js';

describe('Feriados (e2e)', () => {
  let app: INestApplication;
  let admin: string;
  const ANIO = 2090; // un año lejano para no interferir con otros tests
  const http = () => request(app.getHttpServer());
  const borrarAnio = () =>
    app
      .get(DataSource)
      .getRepository(Feriado)
      .createQueryBuilder()
      .delete()
      .where('fecha >= :d AND fecha < :h', { d: `${ANIO}-01-01`, h: `${ANIO + 1}-01-01` })
      .execute();

  beforeAll(async () => {
    app = await crearApp();
    await borrarAnio();
    admin = await login(app, process.env.ADMIN_RUT!, process.env.ADMIN_PASSWORD!);
  });

  afterAll(async () => {
    await borrarAnio();
    await app.close();
  });

  it('carga los feriados legales y es idempotente', async () => {
    const primera = await http()
      .post('/api/calendario/feriados/cargar')
      .query({ anio: ANIO })
      .auth(admin, { type: 'bearer' })
      .expect(200);
    expect(primera.body.agregados).toBeGreaterThanOrEqual(16);
    expect(primera.body.existentes).toBe(0);

    const segunda = await http()
      .post('/api/calendario/feriados/cargar')
      .query({ anio: ANIO })
      .auth(admin, { type: 'bearer' })
      .expect(200);
    expect(segunda.body.agregados).toBe(0);
    expect(segunda.body.feriados).toHaveLength(primera.body.agregados);
  });

  it('respeta los feriados agregados a mano y marca el día como 24 h', async () => {
    // 2090-03-01 es miércoles: día hábil que pasa a ser guardia de 24 h al declararlo feriado.
    await http()
      .post('/api/calendario/feriados')
      .auth(admin, { type: 'bearer' })
      .send({ fecha: `${ANIO}-03-01`, nombre: 'Elección de prueba' })
      .expect(201);

    const mes = await http().get('/api/calendario').query({ anio: ANIO, mes: 3 }).auth(admin, { type: 'bearer' }).expect(200);
    expect(mes.body.dias[0]).toMatchObject({ fecha: `${ANIO}-03-01`, tipo: '24h' });

    const recarga = await http()
      .post('/api/calendario/feriados/cargar')
      .query({ anio: ANIO })
      .auth(admin, { type: 'bearer' })
      .expect(200);
    expect(recarga.body.feriados.find((f: Feriado) => f.fecha === `${ANIO}-03-01`)?.nombre).toBe('Elección de prueba');
  });

  it('valida el año', async () => {
    await http().post('/api/calendario/feriados/cargar').query({ anio: 1800 }).auth(admin, { type: 'bearer' }).expect(400);
  });
});
