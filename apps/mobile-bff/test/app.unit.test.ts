import { EsbClient, signInternalPrincipal } from '@atracciones/platform';
import request from 'supertest';
import { FakeHttpServer } from '../../../test/support/fake-http';
import { createMobileBff, type MobileBff } from '../src/app';
import type { MobileBffConfig } from '../src/config';

const SECRET = 'secreto-interno-de-pruebas-con-mas-de-32-caracteres';
const KEY = '3f1c2a7e-8b4d-4c1e-9a2f-6d5e4b3c2a10';

/** BFF real con el ESB reemplazado por un doble HTTP (`POST /esb/{servicio}/{operacion}`). */
describe('mobile-bff · rutas /mobile/v1 sobre el ESB', () => {
  const esb = new FakeHttpServer();
  let bff: MobileBff;
  let cliente: string;
  let socio: string;

  const config = (): MobileBffConfig => ({
    port: 0,
    esbUrl: esb.url,
    internalTokenSecret: SECRET,
    redisUrl: null,
    cacheSeconds: { categories: 60, detail: 30, paymentMethods: 300 },
  });

  beforeAll(async () => {
    process.env.LOG_SILENT = 'true';
    await esb.start();
    bff = createMobileBff(config(), new EsbClient(esb.url, 2000, 'token-de-servicio'));
    cliente = await signInternalPrincipal({ tipo: 'USUARIO', id: '7', scopes: ['CLIENTE'] }, SECRET);
    socio = await signInternalPrincipal({ tipo: 'API_CLIENTE', id: '9', scopes: [] }, SECRET);
  });

  afterAll(async () => {
    await bff.close();
    await esb.stop();
  });

  beforeEach(async () => {
    esb.requests.length = 0;
    await bff.cache.deletePrefix('');
  });

  const http = () => request(bff.app);
  const body = (service: string, operation: string) => esb.calls('POST', `/esb/${service}/${operation}`).map((r) => r.body);

  describe('catálogo público', () => {
    it('GET /atracciones traduce texto, categoría y página a searchAttractions', async () => {
      esb.on('POST', '/esb/catalog/searchAttractions', { body: { data: [{ id: 'a1' }], metadata: { page: 2 } } });
      const res = await http().get('/mobile/v1/atracciones').query({ texto: ' volcán ', categoria: 'c3', pagina: '2' });
      expect(res.status).toBe(200);
      expect(res.body).toEqual({ data: [{ id: 'a1' }], metadata: { page: 2 } });
      expect(body('catalog', 'searchAttractions')).toEqual([{ query: 'volcán', categoria_id: 'c3', page: 2, limit: 50 }]);
    });

    it('GET /atracciones sin filtros pide la página 1', async () => {
      esb.on('POST', '/esb/catalog/searchAttractions', { body: { data: [] } });
      await http().get('/mobile/v1/atracciones');
      expect(body('catalog', 'searchAttractions')).toEqual([{ page: 1, limit: 50 }]);
    });

    it('pagina inválida → 400 VALIDATION_ERROR sin llamar al ESB', async () => {
      const res = await http().get('/mobile/v1/atracciones').query({ pagina: '0' });
      expect(res.status).toBe(400);
      expect(res.headers['content-type']).toContain('application/problem+json');
      expect(res.body).toMatchObject({ code: 'VALIDATION_ERROR', invalid_params: [{ name: 'pagina' }] });
      expect(esb.requests).toHaveLength(0);
    });

    it('la ficha y las categorías se guardan en caché', async () => {
      esb.on('POST', '/esb/catalog/getAttraction', { body: { id: 'a1', nombre: 'Quilotoa' } });
      esb.on('POST', '/esb/catalog/listCategories', { body: [{ id: 'c1' }] });
      for (let i = 0; i < 2; i++) {
        expect((await http().get('/mobile/v1/atracciones/a1')).body).toEqual({ id: 'a1', nombre: 'Quilotoa' });
        expect((await http().get('/mobile/v1/categorias')).body).toEqual([{ id: 'c1' }]);
      }
      expect(body('catalog', 'getAttraction')).toEqual([{ id: 'a1' }]);
      expect(body('catalog', 'listCategories')).toHaveLength(1);
    });

    it('los turnos van siempre al ESB, con no-store', async () => {
      esb.on('POST', '/esb/inventory/getAvailability', { body: { time_slots: [] } });
      for (let i = 0; i < 2; i++) {
        const res = await http().get('/mobile/v1/atracciones/a1/turnos').query({ fecha: '2026-12-20' });
        expect(res.status).toBe(200);
        expect(res.headers['cache-control']).toBe('no-store');
      }
      expect(body('inventory', 'getAvailability')).toEqual([{ id: 'a1', date: '2026-12-20' }, { id: 'a1', date: '2026-12-20' }]);
    });

    it('turnos sin fecha válida → 400', async () => {
      const res = await http().get('/mobile/v1/atracciones/a1/turnos').query({ fecha: '20/12/2026' });
      expect(res.status).toBe(400);
      expect(res.body.invalid_params).toEqual([{ name: 'fecha', reason: 'Formato YYYY-MM-DD.' }]);
    });

    it('GET /metodos-pago quita la transferencia', async () => {
      esb.on('POST', '/esb/payment/listMethods', { body: [{ id: 1, codigo: 'CARD' }, { id: 2, codigo: 'TRANSFER' }, { id: 3, codigo: 'SIMULATED' }] });
      const res = await http().get('/mobile/v1/metodos-pago');
      expect(res.body).toEqual([{ id: 1, codigo: 'CARD' }, { id: 3, codigo: 'SIMULATED' }]);
    });
  });

  describe('reservas del cliente', () => {
    it('sin sesión → 401 sin llamar al ESB', async () => {
      for (const res of [await http().get('/mobile/v1/reservas'), await http().post('/mobile/v1/reservas').set('Idempotency-Key', KEY).send({})]) {
        expect(res.status).toBe(401);
        expect(res.body.code).toBe('UNAUTHORIZED');
      }
      expect(esb.requests).toHaveLength(0);
    });

    it('un principal sin firma válida → 401', async () => {
      const res = await http().get('/mobile/v1/reservas').set('x-internal-principal', 'falsificado');
      expect(res.status).toBe(401);
      expect(esb.requests).toHaveLength(0);
    });

    it('un socio (X-API-Key) no usa las rutas del cliente → 403', async () => {
      const res = await http().get('/mobile/v1/reservas').set('x-internal-principal', socio);
      expect(res.status).toBe(403);
    });

    it('POST /reservas exige Idempotency-Key UUID', async () => {
      const res = await http().post('/mobile/v1/reservas').set('x-internal-principal', cliente).send({ attraction_id: 'a1' });
      expect(res.status).toBe(400);
      expect(res.body.code).toBe('MISSING_IDEMPOTENCY_KEY');
      expect(esb.requests).toHaveLength(0);
    });

    it('POST /reservas copia la clave al cuerpo, la reenvía en la cabecera y el principal llega al ESB → 201', async () => {
      esb.on('POST', '/esb/booking/createReservation', { body: { id: 'r1', estado: 'CONFIRMADA' } });
      const res = await http().post('/mobile/v1/reservas').set('x-internal-principal', cliente).set('Idempotency-Key', KEY).send({ attraction_id: 'a1', adult_count: 2 });
      expect(res.status).toBe(201);
      expect(res.body).toEqual({ id: 'r1', estado: 'CONFIRMADA' });
      const [call] = esb.calls('POST', '/esb/booking/createReservation');
      expect(call.body).toEqual({ attraction_id: 'a1', adult_count: 2, idempotency_key: KEY });
      expect(call.headers['idempotency-key']).toBe(KEY);
      expect(call.headers['x-internal-principal']).toBe(cliente);
      expect(call.headers['x-service-token']).toBe('token-de-servicio');
    });

    it('POST /reservas con idempotency_key distinta en el cuerpo → 422', async () => {
      const res = await http().post('/mobile/v1/reservas').set('x-internal-principal', cliente).set('Idempotency-Key', KEY).send({ idempotency_key: 'otra' });
      expect(res.status).toBe(422);
      expect(res.body.code).toBe('IDEMPOTENCY_KEY_MISMATCH');
    });

    it('el error de negocio de Booking llega como ProblemDetails con su código', async () => {
      esb.on('POST', '/esb/booking/createReservation', {
        status: 409,
        body: { status: 409, code: 'OUT_OF_STOCK', detail: 'No quedan cupos.' },
        headers: { 'content-type': 'application/problem+json' },
      });
      const res = await http().post('/mobile/v1/reservas').set('x-internal-principal', cliente).set('Idempotency-Key', KEY).send({});
      expect(res.status).toBe(409);
      expect(res.headers['content-type']).toContain('application/problem+json');
      expect(res.body).toMatchObject({ code: 'OUT_OF_STOCK', detail: 'No quedan cupos.' });
    });

    it('GET /reservas pagina con listReservations', async () => {
      esb.on('POST', '/esb/booking/listReservations', { body: { items: [], total_results: 0 } });
      const res = await http().get('/mobile/v1/reservas').set('x-internal-principal', cliente).query({ pagina: '3', limite: '20' });
      expect(res.status).toBe(200);
      expect(body('booking', 'listReservations')).toEqual([{ page: 3, limit: 20 }]);
    });

    it('GET /reservas con limite mayor a 50 → 400', async () => {
      const res = await http().get('/mobile/v1/reservas').set('x-internal-principal', cliente).query({ limite: '51' });
      expect(res.status).toBe(400);
    });

    it('GET /reservas/:id usa getReservation', async () => {
      esb.on('POST', '/esb/booking/getReservation', { body: { id: 'r1' } });
      const res = await http().get('/mobile/v1/reservas/r1').set('x-internal-principal', cliente);
      expect(res.body).toEqual({ id: 'r1' });
      expect(body('booking', 'getReservation')).toEqual([{ id: 'r1' }]);
    });

    it('POST /reservas/:id/cancelar fija solicitante CLIENTE aunque el cliente mande otro', async () => {
      esb.on('POST', '/esb/booking/cancelReservation', { body: { id: 'r1', estado: 'CANCELADA' } });
      const res = await http().post('/mobile/v1/reservas/r1/cancelar').set('x-internal-principal', cliente).set('Idempotency-Key', KEY)
        .send({ motivo: 'Cambio de planes', solicitante: 'SAGA_ORCHESTRATOR' });
      expect(res.status).toBe(200);
      const [call] = esb.calls('POST', '/esb/booking/cancelReservation');
      expect(call.body).toEqual({ idempotency_key: KEY, id: 'r1', reason: 'Cambio de planes', solicitante: 'CLIENTE' });
      expect(call.headers['idempotency-key']).toBe(KEY);
    });
  });

  describe('fallos técnicos', () => {
    it('ESB caído → 503 SERVICE_UNAVAILABLE (la app puede reintentar con la misma clave)', async () => {
      const caido = createMobileBff(config(), new EsbClient('http://127.0.0.1:1', 500, 'x'));
      try {
        const res = await request(caido.app).get('/mobile/v1/categorias');
        expect(res.status).toBe(503);
        expect(res.body.code).toBe('SERVICE_UNAVAILABLE');
      } finally {
        await caido.close();
      }
    });

    it('ruta inexistente → 404 ProblemDetails', async () => {
      const res = await http().get('/mobile/v1/otra');
      expect(res.status).toBe(404);
      expect(res.body.code).toBe('NOT_FOUND');
    });

    it('GET /health responde UP', async () => {
      const res = await http().get('/health');
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ status: 'UP', service: 'mobile-bff' });
    });
  });
});
