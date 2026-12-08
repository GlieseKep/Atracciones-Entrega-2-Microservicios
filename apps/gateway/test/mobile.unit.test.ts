import type { INestApplication } from '@nestjs/common';
import { verifyInternalPrincipal } from '@atracciones/platform';
import request from 'supertest';
import { FakeHttpServer } from '../../../test/support/fake-http';
import { createGateway } from '../src/app';
import type { GatewayConfig } from '../src/config';

const SECRET = 'secreto-interno-de-pruebas-con-mas-de-32-caracteres';

/** Ruta `/mobile/*` hacia el BFF de la app móvil: opcional, autenticada como `/graphql` y con el mismo límite. */
describe('gateway/app · BFF móvil (/mobile/*)', () => {
  const bff = new FakeHttpServer();
  const partnerApi = new FakeHttpServer();
  const identity = new FakeHttpServer();
  const esb = new FakeHttpServer();
  const apps: INestApplication[] = [];

  const gateway = async (overrides: { mobileBff?: string | null; rateLimitPerMinute?: number } = {}) => {
    const config: GatewayConfig = {
      port: 0,
      upstreams: { partnerApi: partnerApi.url, identity: identity.url, esb: esb.url, graphql: null, mobileBff: 'mobileBff' in overrides ? overrides.mobileBff : bff.url },
      internalTokenSecret: SECRET,
      corsOrigins: [],
      rateLimitPerMinute: overrides.rateLimitPerMinute ?? 1000,
      apiKeyCacheMs: 60_000,
      tokenCacheMs: 30_000,
    };
    const app = await createGateway(config);
    await app.init();
    apps.push(app);
    return app.getHttpServer();
  };

  beforeAll(async () => {
    process.env.LOG_SILENT = 'true';
    await Promise.all([bff.start(), partnerApi.start(), identity.start(), esb.start()]);
    const echo = (r: { path: string; headers: Record<string, unknown>; body: unknown }) => ({
      body: { path: r.path, principal: r.headers['x-internal-principal'] ?? null, idempotency: r.headers['idempotency-key'] ?? null, body: r.body ?? null },
    });
    bff.on('GET', '/mobile/v1/categorias', echo);
    bff.on('POST', '/mobile/v1/reservas', (r) => ({ status: 201, ...echo(r) }));
    esb.on('POST', '/esb/identity/validateToken', { body: { tipo: 'USUARIO', id: 7, nombre: 'Ana', roles: ['CLIENTE'] } });
  });

  afterAll(async () => {
    await Promise.all(apps.map((app) => app.close()));
    await Promise.all([bff.stop(), partnerApi.stop(), identity.stop(), esb.stop()]);
  });

  beforeEach(() => {
    bff.requests.length = 0;
  });

  it('anónimo: llega al BFF con la misma ruta y sin principal', async () => {
    const res = await request(await gateway()).get('/mobile/v1/categorias');
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ path: '/mobile/v1/categorias', principal: null });
  });

  it('con Bearer: el BFF recibe el principal firmado por el Gateway', async () => {
    const res = await request(await gateway()).get('/mobile/v1/categorias').set('Authorization', 'Bearer token.de.cliente');
    expect(res.status).toBe(200);
    await expect(verifyInternalPrincipal(res.body.principal, SECRET)).resolves.toMatchObject({ tipo: 'USUARIO', id: '7' });
  });

  it('Authorization mal formada → 401 sin llegar al BFF', async () => {
    const res = await request(await gateway()).get('/mobile/v1/categorias').set('Authorization', 'Basic abc');
    expect(res.status).toBe(401);
    expect(res.body.code).toBe('UNAUTHORIZED');
    expect(bff.requests).toHaveLength(0);
  });

  it('reenvía el cuerpo y la Idempotency-Key de una compra', async () => {
    const res = await request(await gateway()).post('/mobile/v1/reservas').set('Authorization', 'Bearer token.de.cliente')
      .set('Idempotency-Key', '3f1c2a7e-8b4d-4c1e-9a2f-6d5e4b3c2a10').send({ attraction_id: 'a1' });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ idempotency: '3f1c2a7e-8b4d-4c1e-9a2f-6d5e4b3c2a10', body: { attraction_id: 'a1' } });
  });

  it('tiene el mismo límite por IP que /graphql', async () => {
    const server = await gateway({ rateLimitPerMinute: 2 });
    const statuses: number[] = [];
    for (let i = 0; i < 4; i++) statuses.push((await request(server).get('/mobile/v1/categorias')).status);
    expect(statuses).toContain(429);
  });

  it('sin MOBILE_BFF_URL nada cambia: /mobile/* → 404 y no se autentica', async () => {
    const server = await gateway({ mobileBff: null });
    const res = await request(server).get('/mobile/v1/categorias').set('Authorization', 'Basic abc');
    expect(res.status).toBe(404);
    expect(res.body.code).toBe('NOT_FOUND');
    expect(bff.requests).toHaveLength(0);
  });
});
