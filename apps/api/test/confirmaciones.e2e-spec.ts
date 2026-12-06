//test: doble confirmación de entrega (proveedor y residente) y totales por tipo de comida.
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { hoyChile, sumarDias } from '../src/common/fecha-chile.js';
import { Rol } from '../src/common/roles.js';
import { Pedido } from '../src/pedidos/pedido.entity.js';
import { crearApp, limpiarDatos, login } from './helpers/app.js';

describe('Confirmaciones de entrega (e2e)', () => {
  let app: INestApplication;
  let admin: string;
  let proveedor: string;
  let ana: string;
  let beto: string;
  const ids: Record<string, number> = {};

  const http = () => request(app.getHttpServer());
  const hoy = hoyChile();
  const CLAVE = 'clave-de-prueba-123';

  beforeAll(async () => {
    app = await crearApp();
    await limpiarDatos(app);
    admin = await login(app, process.env.ADMIN_RUT!, process.env.ADMIN_PASSWORD!);
    const comoAdmin = (r: request.Test) => r.auth(admin, { type: 'bearer' });

    await comoAdmin(http().post('/api/usuarios')).send({ rut: '9876543-3', password: CLAVE, rol: Rol.PROVEEDOR }).expect(201);
    proveedor = await login(app, '9876543-3', CLAVE);

    const crearResidente = async (nombre: string, rut: string) => {
      const b = await comoAdmin(http().post('/api/becados')).send({ nombre, rut, especialidad: 'Pediatría' }).expect(201);
      await comoAdmin(http().post('/api/usuarios')).send({ rut, password: CLAVE, rol: Rol.RESIDENTE, becadoId: b.body.id }).expect(201);
      return b.body.id as number;
    };
    const anaId = await crearResidente('Ana Pérez', '12345678-5');
    const betoId = await crearResidente('Beto Díaz', '1234567-4');
    ana = await login(app, '12345678-5', CLAVE);
    beto = await login(app, '1234567-4', CLAVE);

    const hospitales = (await comoAdmin(http().get('/api/hospitales'))).body as { id: number; nombre: string }[];
    const serena = hospitales.find((h) => h.nombre === 'La Serena')!.id;
    const coquimbo = hospitales.find((h) => h.nombre === 'Coquimbo')!.id;

    const repo = app.get(DataSource).getRepository(Pedido);
    const guardar = async (clave: string, datos: Partial<Pedido>) => {
      ids[clave] = (await repo.save(repo.create(datos))).id;
    };
    // Precios distintos por comida (y uno "antiguo" para comprobar que se usa el del pedido).
    await guardar('anaDesayunoHoy', { becadoId: anaId, hospitalId: serena, fecha: hoy, tipoComida: 'desayuno', valorUnitario: 4200 });
    await guardar('anaAlmuerzoHoy', { becadoId: anaId, hospitalId: serena, fecha: hoy, tipoComida: 'almuerzo', valorUnitario: 6500 });
    await guardar('anaCenaHoy', { becadoId: anaId, hospitalId: serena, fecha: hoy, tipoComida: 'cena', valorUnitario: 6200 });
    await guardar('betoAlmuerzoHoy', { becadoId: betoId, hospitalId: coquimbo, fecha: hoy, tipoComida: 'almuerzo', valorUnitario: 6000 });
    await guardar('betoOnceManana', { becadoId: betoId, hospitalId: coquimbo, fecha: sumarDias(hoy, 1), tipoComida: 'once', valorUnitario: 3800 });
    await guardar('anaAlmuerzoEn3', { becadoId: anaId, hospitalId: coquimbo, fecha: sumarDias(hoy, 3), tipoComida: 'almuerzo', valorUnitario: 6500 });
    await guardar('anaCanceladoManana', {
      becadoId: anaId, hospitalId: serena, fecha: sumarDias(hoy, 1), tipoComida: 'desayuno', valorUnitario: 4200, estado: 'cancelado',
    });
    await guardar('anaAlmuerzoHace10', { becadoId: anaId, hospitalId: serena, fecha: sumarDias(hoy, -10), tipoComida: 'almuerzo', valorUnitario: 6500 });
  });
  afterAll(() => app.close());

  describe('GET /proveedor/pendientes', () => {
    it('lista lo pendiente de hoy y los próximos días con nombre y hospital, sin cancelados', async () => {
      const res = await http().get('/api/proveedor/pendientes').auth(proveedor, { type: 'bearer' }).expect(200);
      expect(res.body).toMatchObject({ hoy, hasta: sumarDias(hoy, 7), total: 6 });
      const claves = res.body.items.map((p: { id: number }) => p.id);
      expect(claves).not.toContain(ids.anaCanceladoManana);
      expect(claves).not.toContain(ids.anaAlmuerzoHace10);
      // orden del recorrido: día, hospital, comida, nombre
      expect(res.body.items[0]).toMatchObject({
        fecha: hoy,
        becado: { nombre: 'Beto Díaz', hospital: 'Coquimbo' },
        confirmaciones: { proveedor: false, residente: false },
      });
      expect(res.body.items[1]).toMatchObject({ fecha: hoy, tipoComida: 'desayuno', becado: { nombre: 'Ana Pérez', hospital: 'La Serena' } });
    });

    it('acepta ?dias y lo limita a 14', async () => {
      const res = await http().get('/api/proveedor/pendientes').query({ dias: 0 }).auth(proveedor, { type: 'bearer' }).expect(200);
      expect(res.body.items.every((p: { fecha: string }) => p.fecha === hoy)).toBe(true);
      await http().get('/api/proveedor/pendientes').query({ dias: 15 }).auth(proveedor, { type: 'bearer' }).expect(400);
    });
  });

  describe('confirmación del residente', () => {
    it('el residente confirma una comida de hoy, una sola vez', async () => {
      const res = await http().patch(`/api/residente/pedidos/${ids.anaDesayunoHoy}/recibido`).auth(ana, { type: 'bearer' }).expect(200);
      expect(res.body).toMatchObject({ id: ids.anaDesayunoHoy, recibido: true, entregadoProveedor: false });
      await http().patch(`/api/residente/pedidos/${ids.anaDesayunoHoy}/recibido`).auth(ana, { type: 'bearer' }).expect(409);
    });

    it('no confirma comidas futuras, canceladas, muy antiguas ni de otra persona', async () => {
      await http().patch(`/api/residente/pedidos/${ids.anaAlmuerzoEn3}/recibido`).auth(ana, { type: 'bearer' }).expect(400);
      await http().patch(`/api/residente/pedidos/${ids.anaCanceladoManana}/recibido`).auth(ana, { type: 'bearer' }).expect(400);
      await http().patch(`/api/residente/pedidos/${ids.anaAlmuerzoHace10}/recibido`).auth(ana, { type: 'bearer' }).expect(400);
      await http().patch(`/api/residente/pedidos/${ids.betoAlmuerzoHoy}/recibido`).auth(ana, { type: 'bearer' }).expect(404);
    });

    it('el proveedor no puede usar la confirmación del residente (403)', async () => {
      await http().patch(`/api/residente/pedidos/${ids.betoAlmuerzoHoy}/recibido`).auth(proveedor, { type: 'bearer' }).expect(403);
    });
  });

  describe('confirmación del proveedor', () => {
    it('el proveedor confirma entregas; el detalle muestra las dos confirmaciones', async () => {
      for (const id of [ids.anaDesayunoHoy, ids.anaAlmuerzoHoy, ids.betoAlmuerzoHoy]) {
        await http().patch(`/api/proveedor/pedidos/${id}/entregar`).auth(proveedor, { type: 'bearer' }).expect(200);
      }
      const dia = await http().get('/api/proveedor/pedidos').auth(proveedor, { type: 'bearer' }).expect(200);
      const desayuno = dia.body.items.find((p: { id: number }) => p.id === ids.anaDesayunoHoy);
      expect(desayuno.confirmaciones).toMatchObject({ proveedor: true, residente: true });
      const pendientes = await http().get('/api/proveedor/pendientes').auth(proveedor, { type: 'bearer' }).expect(200);
      expect(pendientes.body.total).toBe(3); // cena de Ana, once de Beto y almuerzo en 3 días
    });

    it('Beto confirma su almuerzo después del proveedor; Ana confirma la cena antes', async () => {
      await http().patch(`/api/residente/pedidos/${ids.betoAlmuerzoHoy}/recibido`).auth(beto, { type: 'bearer' }).expect(200);
      await http().patch(`/api/residente/pedidos/${ids.anaCenaHoy}/recibido`).auth(ana, { type: 'bearer' }).expect(200);
    });
  });

  describe('totales por tipo de comida', () => {
    it('GET /proveedor/totales suma cada comida aparte, con su precio, por proveedor, residente y ambos', async () => {
      const res = await http()
        .get('/api/proveedor/totales')
        .query({ desde: sumarDias(hoy, -30), hasta: sumarDias(hoy, 7) })
        .auth(proveedor, { type: 'bearer' })
        .expect(200);
      const porTipo = Object.fromEntries(res.body.porTipo.map((t: { tipoComida: string }) => [t.tipoComida, t]));

      expect(porTipo.desayuno).toMatchObject({
        programadas: 1, entregadasProveedor: 1, confirmadasResidente: 1, conciliadas: 1, montoConciliado: 4200,
      });
      expect(porTipo.almuerzo).toMatchObject({
        programadas: 4, // Ana hoy, Beto hoy, Ana en 3 días y Ana hace 10 días
        entregadasProveedor: 2,
        confirmadasResidente: 1,
        conciliadas: 1, // solo el de Beto tiene las dos
        soloProveedor: 1, // Ana no confirmó su almuerzo
        montoEntregadoProveedor: 12500, // 6500 + 6000 (cada pedido con su precio)
        montoConciliado: 6000,
      });
      expect(porTipo.cena).toMatchObject({ programadas: 1, entregadasProveedor: 0, confirmadasResidente: 1, soloResidente: 1, montoConciliado: 0 });
      expect(porTipo.once).toMatchObject({ programadas: 1, conciliadas: 0 });
      expect(res.body.total).toMatchObject({ conciliadas: 2, montoConciliado: 10200 });
    });

    it('GET /residente/recepciones: lo pendiente de confirmar y los totales propios del mes', async () => {
      const res = await http().get('/api/residente/recepciones').auth(ana, { type: 'bearer' }).expect(200);
      expect(res.body.diasParaConfirmar).toBe(7);
      // le queda por confirmar el almuerzo de hoy (el de hace 10 días ya no se puede, el futuro aún no)
      expect(res.body.porConfirmar.map((p: { id: number }) => p.id)).toEqual([ids.anaAlmuerzoHoy]);
      expect(res.body.porConfirmar[0]).toMatchObject({ entregadoProveedor: true, recibido: false });
      expect(res.body.totales.porTipo).toHaveLength(4);
      const almuerzo = res.body.totales.porTipo.find((t: { tipoComida: string }) => t.tipoComida === 'almuerzo');
      // El de hoy: el proveedor lo entregó y Ana aún no lo confirma (siempre cae en el mes en curso).
      expect(almuerzo).toMatchObject({ entregadasProveedor: 1, confirmadasResidente: 0 });
    });

    it('SEGURIDAD: el residente no recibe precios ni montos', async () => {
      const res = await http().get('/api/residente/recepciones').auth(ana, { type: 'bearer' }).expect(200);
      expect(JSON.stringify(res.body)).not.toMatch(/monto|valorUnitario|costo|precio/i);
    });

    it('el panel del administrador incluye la conciliación del mes', async () => {
      const [anio, mes] = hoy.split('-').map(Number);
      const res = await http().get('/api/panel/resumen').query({ anio, mes }).auth(admin, { type: 'bearer' }).expect(200);
      expect(res.body.conciliacion.porTipo.map((t: { tipoComida: string }) => t.tipoComida)).toEqual(['desayuno', 'almuerzo', 'once', 'cena']);
      // Repartidas = con las dos confirmaciones (desayuno de Ana y almuerzo de Beto);
      // parciales = almuerzo de Ana (solo proveedor) y cena de Ana (solo residente).
      expect(res.body).toMatchObject({ comidasRepartidas: 2, comidasParcialmenteRepartidas: 2 });
    });

    it('el informe por hospital trae el detalle por comida y las confirmaciones', async () => {
      const res = await http().get('/api/informes/hospitales').query({ desde: hoy, hasta: hoy }).auth(admin, { type: 'bearer' }).expect(200);
      const serena = res.body.find((h: { hospital: string }) => h.hospital === 'La Serena');
      // Ana hoy: desayuno (ambos), almuerzo (solo proveedor) y cena (solo residente).
      expect(serena).toMatchObject({ comidas: 3, entregadas: 2, recibidas: 2, conciliadas: 1, montoConciliado: 4200 });
      expect(serena.porTipo.map((t: { tipoComida: string }) => t.tipoComida)).toEqual(['desayuno', 'almuerzo', 'once', 'cena']);
      expect(serena.porTipo.find((t: { tipoComida: string }) => t.tipoComida === 'cena')).toMatchObject({
        programadas: 1, entregadasProveedor: 0, confirmadasResidente: 1, conciliadas: 0, montoProgramado: 6200,
      });
      const coquimbo = res.body.find((h: { hospital: string }) => h.hospital === 'Coquimbo');
      expect(coquimbo).toMatchObject({ comidas: 1, conciliadas: 1, montoConciliado: 6000 });
    });

    it('la lista de reparto indica qué parte confirmó: programado, parcial o repartido', async () => {
      const [anio, mes] = hoy.split('-').map(Number);
      const res = await http().get('/api/pedidos').query({ anio, mes }).auth(admin, { type: 'bearer' }).expect(200);
      const deHoy = (nombre: string) =>
        res.body.find((p: { becado: string; fecha: string }) => p.becado === nombre && p.fecha === hoy);
      expect(deHoy('Ana Pérez')).toMatchObject({
        comidas: ['desayuno', 'almuerzo', 'cena'],
        estadoReparto: 'parcial',
        confirmaciones: { proveedor: 2, residente: 2 },
      });
      expect(deHoy('Beto Díaz')).toMatchObject({ estadoReparto: 'repartido', confirmaciones: { proveedor: 1, residente: 1 } });
      const enTres = res.body.find((p: { fecha: string }) => p.fecha === sumarDias(hoy, 3));
      if (enTres) expect(enTres).toMatchObject({ estadoReparto: 'programado', confirmaciones: { proveedor: 0, residente: 0 } });
    });

    it('SEGURIDAD: un residente no ve los totales del proveedor (403)', async () => {
      await http().get('/api/proveedor/totales').auth(ana, { type: 'bearer' }).expect(403);
      await http().get('/api/proveedor/pendientes').auth(ana, { type: 'bearer' }).expect(403);
    });
  });

  describe('método de entrega: sin confirmación del residente', () => {
    const [anio, mes] = hoy.split('-').map(Number);
    const configurar = (valor: unknown) =>
      http().put('/api/configuracion').auth(admin, { type: 'bearer' }).send({ requiereConfirmacionResidente: valor });

    beforeAll(async () => {
      // El proveedor entrega también la cena de Ana: su día queda con 3 de 3 del proveedor y 2 de 3 de Ana.
      await http().patch(`/api/proveedor/pedidos/${ids.anaCenaHoy}/entregar`).auth(proveedor, { type: 'bearer' }).expect(200);
    });
    afterAll(() => configurar(true));

    it('por defecto se exige: el día de Ana sigue parcial porque ella no confirmó una comida', async () => {
      const res = await http().get('/api/pedidos').query({ anio, mes }).auth(admin, { type: 'bearer' }).expect(200);
      const anaHoy = res.body.find((p: { becado: string; fecha: string }) => p.becado === 'Ana Pérez' && p.fecha === hoy);
      expect(anaHoy).toMatchObject({ estadoReparto: 'parcial', confirmaciones: { proveedor: 3, residente: 2 } });
    });

    it('solo el admin lo cambia, y valida que sea sí/no', async () => {
      await configurar('no').expect(400);
      const res = await configurar(false).expect(200);
      expect(res.body.requiereConfirmacionResidente).toBe(false);
      // Los campos que no se enviaron vuelven con su valor (antes llegaban vacíos).
      expect(res.body).toMatchObject({ maxTurnosMes: expect.any(Number), costoAlmuerzo: expect.any(Number) });
    });

    it('basta la entrega del proveedor para que el día quede repartido', async () => {
      const res = await http().get('/api/pedidos').query({ anio, mes }).auth(admin, { type: 'bearer' }).expect(200);
      const deHoy = (nombre: string) =>
        res.body.find((p: { becado: string; fecha: string }) => p.becado === nombre && p.fecha === hoy);
      expect(deHoy('Ana Pérez')).toMatchObject({ estadoReparto: 'repartido' });
      expect(deHoy('Beto Díaz')).toMatchObject({ estadoReparto: 'repartido' });
    });

    it('panel, informes y totales cuentan como repartido lo entregado por el proveedor', async () => {
      const panel = await http().get('/api/panel/resumen').query({ anio, mes }).auth(admin, { type: 'bearer' }).expect(200);
      // Ana: desayuno, almuerzo y cena; Beto: almuerzo. Sin parciales.
      expect(panel.body).toMatchObject({ requiereConfirmacionResidente: false, comidasRepartidas: 4, comidasParcialmenteRepartidas: 0 });

      const informe = await http().get('/api/informes/hospitales').query({ desde: hoy, hasta: hoy }).auth(admin, { type: 'bearer' }).expect(200);
      const serena = informe.body.find((h: { hospital: string }) => h.hospital === 'La Serena');
      expect(serena).toMatchObject({ entregadas: 3, conciliadas: 3, montoConciliado: 4200 + 6500 + 6200, requiereConfirmacionResidente: false });

      const totales = await http()
        .get('/api/proveedor/totales')
        .query({ desde: hoy, hasta: hoy })
        .auth(proveedor, { type: 'bearer' })
        .expect(200);
      expect(totales.body.requiereConfirmacionResidente).toBe(false);
      expect(totales.body.total).toMatchObject({ entregadasProveedor: 4, conciliadas: 4, soloProveedor: 0, soloResidente: 0 });
      const pendientes = await http().get('/api/proveedor/pendientes').auth(proveedor, { type: 'bearer' }).expect(200);
      expect(pendientes.body.requiereConfirmacionResidente).toBe(false);
    });

    it('el residente no ve nada por confirmar y no puede confirmar', async () => {
      const resumen = await http().get('/api/residente/resumen').auth(ana, { type: 'bearer' }).expect(200);
      expect(resumen.body.reglas.confirmarRecepcion).toBe(false);
      const recepciones = await http().get('/api/residente/recepciones').auth(ana, { type: 'bearer' }).expect(200);
      expect(recepciones.body).toMatchObject({ requiereConfirmacion: false, porConfirmar: [] });
      await http().patch(`/api/residente/pedidos/${ids.anaAlmuerzoHoy}/recibido`).auth(ana, { type: 'bearer' }).expect(400);
    });

    it('PATCH /pedidos/estado (corrección de administración) respeta las reglas de entrega', async () => {
      const repo = app.get(DataSource).getRepository(Pedido);
      const manana = sumarDias(hoy, 1);
      const betoId = (await repo.findOneByOrFail({ id: ids.betoOnceManana })).becadoId;
      const estado = (cuerpo: object) =>
        http().patch('/api/pedidos/estado').auth(admin, { type: 'bearer' }).send({ becadoId: betoId, fecha: manana, ...cuerpo });

      await estado({ estado: 'cancelado' }).expect(400); // cancelar es del flujo del residente
      await estado({ estado: 'entregado' }).expect(204);
      const entregado = await repo.findOneByOrFail({ id: ids.betoOnceManana });
      expect(entregado.estado).toBe('entregado');
      expect(entregado.entregadoEn).toBeInstanceOf(Date);
      expect(entregado.entregadoPorId).toEqual(expect.any(Number));
      await estado({ estado: 'entregado' }).expect(404); // ya no quedan pendientes

      await estado({ estado: 'pendiente' }).expect(204);
      expect(await repo.findOneByOrFail({ id: ids.betoOnceManana })).toMatchObject({
        estado: 'pendiente',
        entregadoEn: null,
        entregadoPorId: null,
      });
      // El pedido cancelado de Ana no se toca.
      await http()
        .patch('/api/pedidos/estado')
        .auth(admin, { type: 'bearer' })
        .send({ becadoId: (await repo.findOneByOrFail({ id: ids.anaCanceladoManana })).becadoId, fecha: manana, estado: 'entregado' })
        .expect(404);
    });

    it('al volver a activarlo, el día de Ana vuelve a quedar parcial', async () => {
      await configurar(true).expect(200);
      const res = await http().get('/api/pedidos').query({ anio, mes }).auth(admin, { type: 'bearer' }).expect(200);
      const anaHoy = res.body.find((p: { becado: string; fecha: string }) => p.becado === 'Ana Pérez' && p.fecha === hoy);
      expect(anaHoy.estadoReparto).toBe('parcial');
      const resumen = await http().get('/api/residente/resumen').auth(ana, { type: 'bearer' }).expect(200);
      expect(resumen.body.reglas.confirmarRecepcion).toBe(true);
    });
  });
});
