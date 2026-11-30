//test: correo de bienvenida con contraseña temporal, "¿Olvidaste tu contraseña?" y cambio de contraseña.
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { MENSAJE_OLVIDE_CLAVE } from '../src/auth/auth.service.js';
import { MENSAJE_DEBE_CAMBIAR_CLAVE } from '../src/auth/jwt-auth.guard.js';
import { Usuario } from '../src/auth/usuario.entity.js';
import { Rol } from '../src/common/roles.js';
import { ENVIO } from '../src/correo/envio/envio.js';
import type { MemoriaEnvio } from '../src/correo/envio/memoria.envio.js';
import { crearApp, limpiarDatos, login } from './helpers/app.js';

describe('Contraseñas temporales y cambio de contraseña (e2e)', () => {
  let app: INestApplication;
  let admin: string;
  let envio: MemoriaEnvio;
  const http = () => request(app.getHttpServer());
  // Cada llamada simula un cliente distinto: así no se topa con el límite de llamadas por minuto.
  let cliente = 0;
  const ip = () => `10.11.${Math.floor(++cliente / 250)}.${cliente % 250}`;
  const entrar = (rut: string, password: string) => http().post('/api/auth/login').set('X-Forwarded-For', ip()).send({ rut, password });
  const olvide = (rut: string) => http().post('/api/auth/olvide-clave').set('X-Forwarded-For', ip()).send({ rut });
  const cambiar = (token: string, cuerpo: object) =>
    http().post('/api/auth/cambiar-clave').set('X-Forwarded-For', ip()).auth(token, { type: 'bearer' }).send(cuerpo);
  const comoAdmin = (r: request.Test) => r.auth(admin, { type: 'bearer' });
  const usuarios = () => app.get(DataSource).getRepository(Usuario);

  /** Saca la contraseña temporal del último correo enviado a `para`. */
  function claveDelCorreo(para: string): string {
    const correo = [...envio.enviados].reverse().find((c) => c.para === para);
    if (!correo) throw new Error(`No se envió ningún correo a ${para}`);
    const m = /Contraseña temporal: ([A-Z0-9-]+)|contraseña temporal: ([A-Z0-9-]+)/.exec(correo.texto);
    return (m?.[1] ?? m?.[2])!;
  }
  /** "¿Olvidaste tu contraseña?" no espera el envío: se espera aquí a que llegue. */
  async function esperarCorreos(cantidad: number) {
    for (let i = 0; i < 100 && envio.enviados.length < cantidad; i++) await new Promise((r) => setTimeout(r, 20));
  }

  beforeAll(async () => {
    app = await crearApp();
    await limpiarDatos(app);
    admin = await login(app, process.env.ADMIN_RUT!, process.env.ADMIN_PASSWORD!);
    envio = app.get<MemoriaEnvio>(ENVIO);
  });
  beforeEach(() => envio.limpiar());
  afterAll(() => app.close());

  it('alta de residente: envía la bienvenida con RUT y contraseña temporal', async () => {
    const res = await comoAdmin(http().post('/api/usuarios/residentes'))
      .send({ rut: '12.345.678-5', nombre: 'Ana Rojas', especialidad: 'Pediatría', email: 'ana@ucn.cl' })
      .expect(201);
    expect(res.body).toMatchObject({ sinClave: true, bienvenida: { estado: 'enviado', correoConfigurado: true } });
    expect(res.body.bienvenidaEnviadaEn).not.toBeNull();

    expect(envio.enviados).toHaveLength(1);
    expect(envio.enviados[0]).toMatchObject({ para: 'ana@ucn.cl', asunto: 'Te damos la bienvenida a ResiBreak' });
    expect(envio.enviados[0].texto).toContain('RUT: 12.345.678-5');
    expect(claveDelCorreo('ana@ucn.cl')).toMatch(/^[A-Z2-9]{5}-[A-Z2-9]{5}$/);

    // En la BD solo queda el hash, nunca la contraseña.
    const u = await usuarios().createQueryBuilder('u').addSelect('u.claveTemporalHash').where("u.rut = '12345678-5'").getOneOrFail();
    expect(u.claveTemporalHash).toMatch(/^\$2/);
    expect(u.claveTemporalVence!.getTime() - Date.now()).toBeGreaterThan(6.9 * 24 * 3600_000);
  });

  it('primer ingreso con la temporal: obliga a cambiarla y solo permite eso', async () => {
    await comoAdmin(http().post('/api/usuarios/residentes'))
      .send({ rut: '9.876.543-3', nombre: 'Luis Soto', especialidad: 'Pediatría', email: 'luis@ucn.cl' })
      .expect(201);
    const temporal = claveDelCorreo('luis@ucn.cl');

    // No importan mayúsculas ni el guion.
    const res = await entrar('9876543-3', temporal.replace('-', '').toLowerCase()).expect(200);
    expect(res.body).toMatchObject({ rol: Rol.RESIDENTE, debeCambiarClave: true });
    const tokenTemporal = res.body.accessToken as string;

    // Con ese token no puede usar nada más (403 con un mensaje que reconocen los clientes).
    const bloqueado = await http().get('/api/hospitales').auth(tokenTemporal, { type: 'bearer' }).expect(403);
    expect(bloqueado.body.message).toBe(MENSAJE_DEBE_CAMBIAR_CLAVE);

    // La temporal sirve una sola vez.
    await entrar('9876543-3', temporal).expect(401);

    // Cambia la contraseña sin indicar la actual (acaba de entrar con la temporal).
    await cambiar(tokenTemporal, { claveNueva: 'corta' }).expect(400);
    const cambio = await cambiar(tokenTemporal, { claveNueva: 'mi-clave-nueva-123' }).expect(200);
    expect(cambio.body).toMatchObject({ rol: Rol.RESIDENTE, debeCambiarClave: false });
    await http().get('/api/hospitales').auth(cambio.body.accessToken, { type: 'bearer' }).expect(200);

    const nuevo = await entrar('9876543-3', 'mi-clave-nueva-123').expect(200);
    expect(nuevo.body.debeCambiarClave).toBe(false);

    // El token temporal viejo ya no permite cambiarla sin la contraseña actual.
    await cambiar(tokenTemporal, { claveNueva: 'otra-clave-nueva-123' }).expect(400);
  });

  it('cambiar la contraseña desde el menú exige la actual y una distinta', async () => {
    const token = (await entrar('9876543-3', 'mi-clave-nueva-123').expect(200)).body.accessToken as string;
    await cambiar(token, { claveNueva: 'otra-clave-nueva-123' }).expect(400);
    await cambiar(token, { claveActual: 'incorrecta-123', claveNueva: 'otra-clave-nueva-123' }).expect(400);
    await cambiar(token, { claveActual: 'mi-clave-nueva-123', claveNueva: 'mi-clave-nueva-123' }).expect(400);
    await cambiar(token, { claveActual: 'mi-clave-nueva-123', claveNueva: 'otra-clave-nueva-123' }).expect(200);
    await entrar('9876543-3', 'mi-clave-nueva-123').expect(401);
    await entrar('9876543-3', 'otra-clave-nueva-123').expect(200);
  });

  it('una cuenta con la contraseña que puso el admin también debe cambiarla al entrar', async () => {
    const res = await comoAdmin(http().post('/api/usuarios'))
      .send({ rut: '5.126.663-3', password: 'clave-del-admin-1', rol: Rol.PROVEEDOR, email: 'prov@ucn.cl' })
      .expect(201);
    expect(res.body.bienvenida).toBeNull(); // con contraseña no se envía la bienvenida
    expect(envio.enviados).toHaveLength(0);
    const r = await entrar('5126663-3', 'clave-del-admin-1').expect(200);
    expect(r.body.debeCambiarClave).toBe(true);
    await cambiar(r.body.accessToken, { claveNueva: 'clave-del-admin-1' }).expect(400); // misma que la actual
  });

  it('"¿Olvidaste tu contraseña?": misma respuesta exista o no el RUT; la temporal no reemplaza a la actual', async () => {
    const noExiste = await olvide('22.222.222-2').expect(200);
    expect(noExiste.body).toEqual({ mensaje: MENSAJE_OLVIDE_CLAVE });
    const sinCorreo = await olvide('11.111.111-1').expect(200); // el admin inicial no tiene correo
    expect(sinCorreo.body).toEqual({ mensaje: MENSAJE_OLVIDE_CLAVE });
    await olvide('rut-malo').expect(400);
    await new Promise((r) => setTimeout(r, 100));
    expect(envio.enviados).toHaveLength(0);

    const res = await olvide('9.876.543-3').expect(200);
    expect(res.body).toEqual({ mensaje: MENSAJE_OLVIDE_CLAVE });
    await esperarCorreos(1);
    expect(envio.enviados[0]).toMatchObject({ para: 'luis@ucn.cl', asunto: 'Restablece tu contraseña de ResiBreak' });
    const temporal = claveDelCorreo('luis@ucn.cl');

    // Si se acuerda de la suya, sigue funcionando.
    await entrar('9876543-3', 'otra-clave-nueva-123').expect(200);

    const r = await entrar('9876543-3', temporal).expect(200);
    expect(r.body.debeCambiarClave).toBe(true);
    await cambiar(r.body.accessToken, { claveNueva: 'recuperada-clave-123' }).expect(200);
    await entrar('9876543-3', 'recuperada-clave-123').expect(200);
  });

  it('una temporal vencida no sirve', async () => {
    await olvide('9.876.543-3').expect(200);
    await esperarCorreos(1);
    const temporal = claveDelCorreo('luis@ucn.cl');
    await usuarios().update({ rut: '9876543-3' }, { claveTemporalVence: new Date(Date.now() - 1000) });
    await entrar('9876543-3', temporal).expect(401);
  });

  it('el admin reenvía la bienvenida; sin correo responde 400; solo el admin puede', async () => {
    const ana = await usuarios().findOneByOrFail({ rut: '12345678-5' });
    const res = await comoAdmin(http().post(`/api/usuarios/${ana.id}/bienvenida`)).expect(200);
    expect(res.body).toMatchObject({ id: ana.id, correoConfigurado: true });
    expect(envio.enviados).toHaveLength(1);

    const sinCorreo = await comoAdmin(http().post('/api/usuarios'))
      .send({ rut: '6.543.210-2', rol: Rol.CONSULTA, nombre: 'Sin correo' })
      .expect(201);
    expect(sinCorreo.body.bienvenida).toMatchObject({ estado: 'sin-correo' });
    await comoAdmin(http().post(`/api/usuarios/${sinCorreo.body.id}/bienvenida`)).expect(400);

    const residente = await login(app, '9876543-3', 'recuperada-clave-123');
    await http().post(`/api/usuarios/${ana.id}/bienvenida`).auth(residente, { type: 'bearer' }).expect(403);
  });

  it('"Mi cuenta": muestra los datos propios y cambia el correo pidiendo la contraseña actual', async () => {
    const token = await login(app, '9876543-3', 'recuperada-clave-123');
    const miCuenta = (cuerpo?: object) =>
      cuerpo
        ? http().patch('/api/auth/mi-cuenta').set('X-Forwarded-For', ip()).auth(token, { type: 'bearer' }).send(cuerpo)
        : http().get('/api/auth/mi-cuenta').auth(token, { type: 'bearer' });

    const datos = await miCuenta().expect(200);
    expect(datos.body).toMatchObject({ rut: '9876543-3', rol: Rol.RESIDENTE, nombre: 'Luis Soto', email: 'luis@ucn.cl' });
    expect(JSON.stringify(datos.body)).not.toMatch(/passwordHash|clave/i);

    await miCuenta({ email: 'luis.nuevo@ucn.cl', claveActual: 'incorrecta-123' }).expect(400);
    await miCuenta({ email: 'no-es-correo', claveActual: 'recuperada-clave-123' }).expect(400);
    await miCuenta({ email: 'luis.nuevo@ucn.cl' }).expect(400);
    await miCuenta({ email: 'ana@ucn.cl', claveActual: 'recuperada-clave-123' }).expect(409); // lo usa Ana

    const res = await miCuenta({ email: '  Luis.Nuevo@UCN.cl ', claveActual: 'recuperada-clave-123' }).expect(200);
    expect(res.body.email).toBe('luis.nuevo@ucn.cl');
    expect((await usuarios().findOneByOrFail({ rut: '9876543-3' })).email).toBe('luis.nuevo@ucn.cl');

    await http().get('/api/auth/mi-cuenta').expect(401);
  });

  it('si el correo falla, la cuenta se crea igual y avisa que falló', async () => {
    envio.fallarCon = new Error('535 Authentication failed');
    const res = await comoAdmin(http().post('/api/usuarios'))
      .send({ rut: '8.765.432-K', rol: Rol.CONSULTA, nombre: 'Marta', email: 'marta@ucn.cl' })
      .expect(201);
    expect(res.body).toMatchObject({ bienvenida: { estado: 'fallido' }, bienvenidaEnviadaEn: null });
    await comoAdmin(http().post(`/api/usuarios/${res.body.id}/bienvenida`)).expect(200);
    const temporal = claveDelCorreo('marta@ucn.cl');
    expect((await entrar('8765432-K', temporal).expect(200)).body.debeCambiarClave).toBe(true);
  });
});
