import { AppError, cached, requirePrincipal, type Cache, type EsbClient, type Principal } from '@atracciones/platform';
import { Router, type Request } from 'express';
import type { MobileBffConfig } from './config';

/**
 * Rutas `/mobile/v1` de la vista del cliente. Cada una llama a una operación que ya existe en el ESB (las mismas que
 * usan el portal y la Partner API) y devuelve su respuesta tal cual: aquí no hay reglas de negocio. Las de Booking
 * (turno, fecha, pasajeros, idempotencia, permisos) las aplica Booking.
 */

/** Máximo de resultados por página que aceptan Catalog y Booking. */
export const PAGE_LIMIT = 50;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Entero positivo de la query (`pagina`), con valor por omisión y tope. */
function integer(value: unknown, name: string, fallback: number, max = Number.MAX_SAFE_INTEGER): number {
  if (value === undefined || value === '') return fallback;
  const n = typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : NaN;
  if (!Number.isSafeInteger(n) || n < 1 || n > max) {
    throw AppError.validation(`El parámetro ${name} no es válido.`, [{ name, reason: `Debe ser un entero entre 1 y ${max}.` }]);
  }
  return n;
}

/** Texto opcional de la query, sin espacios sobrantes. */
const text = (value: unknown): string | undefined => (typeof value === 'string' && value.trim() !== '' ? value.trim() : undefined);

/** `Idempotency-Key` obligatoria en compra y cancelación: identifica la intención y permite reintentar sin duplicar. */
function idempotencyKey(req: Request): string {
  const key = req.get('idempotency-key') ?? '';
  if (!UUID.test(key)) {
    throw AppError.validation('La cabecera Idempotency-Key es obligatoria y debe ser un UUID.', [
      { name: 'Idempotency-Key', reason: 'Debe ser un UUID.' },
    ], 'MISSING_IDEMPOTENCY_KEY');
  }
  return key;
}

/** Las reservas son del cliente con sesión iniciada; una X-API-Key de socio no usa la app. */
async function requireCustomer(secret: string): Promise<Principal> {
  const principal = await requirePrincipal(secret);
  if (principal.tipo !== 'USUARIO') throw AppError.forbidden('Estas rutas son para clientes con sesión iniciada.');
  return principal;
}

/** Métodos de pago sin la transferencia: necesita enviar un comprobante aparte, fuera del alcance de la app. */
export function withoutTransfer(methods: unknown): unknown {
  if (!Array.isArray(methods)) return methods;
  return methods.filter((m) => !(m && typeof m === 'object' && (m as { codigo?: unknown }).codigo === 'TRANSFER'));
}

export function mobileRoutes(esb: EsbClient, cache: Cache, config: MobileBffConfig): Router {
  const router = Router();
  const seconds = config.cacheSeconds;
  const customer = () => requireCustomer(config.internalTokenSecret);

  // ---- Catálogo público ----

  router.get('/categorias', async (_req, res) => {
    res.json(await cached(cache, 'categorias', seconds.categories, () => esb.call<unknown>('catalog', 'listCategories')));
  });

  router.get('/atracciones', async (req, res) => {
    const query = text(req.query.texto);
    const categoria = text(req.query.categoria);
    const page = integer(req.query.pagina, 'pagina', 1);
    res.json(await esb.call<unknown>('catalog', 'searchAttractions', {
      ...(query ? { query } : {}),
      ...(categoria ? { categoria_id: categoria } : {}),
      page,
      limit: PAGE_LIMIT,
    }));
  });

  router.get('/atracciones/:id', async (req, res) => {
    const id = String(req.params.id);
    res.json(await cached(cache, `detalle:${id}`, seconds.detail, () => esb.call<unknown>('catalog', 'getAttraction', { id })));
  });

  /** Cupos en tiempo real: nunca desde caché. */
  router.get('/atracciones/:id/turnos', async (req, res) => {
    const fecha = text(req.query.fecha) ?? '';
    if (!DATE.test(fecha)) throw AppError.validation('El parámetro fecha no es válido.', [{ name: 'fecha', reason: 'Formato YYYY-MM-DD.' }]);
    const day = await esb.call<unknown>('inventory', 'getAvailability', { id: String(req.params.id), date: fecha });
    res.setHeader('Cache-Control', 'no-store').json(day);
  });

  router.get('/metodos-pago', async (_req, res) => {
    const methods = await cached(cache, 'metodos-pago', seconds.paymentMethods, () => esb.call<unknown>('payment', 'listMethods'));
    res.json(withoutTransfer(methods));
  });

  // ---- Reservas del cliente ----

  /** Compra: 201 con la reserva. Ante un reintento con la misma clave, Booking repite la respuesta guardada. */
  router.post('/reservas', async (req, res) => {
    await customer();
    const key = idempotencyKey(req);
    const body = { ...((req.body ?? {}) as Record<string, unknown>) };
    if (body.idempotency_key !== undefined && body.idempotency_key !== key) {
      throw AppError.unprocessable('IDEMPOTENCY_KEY_MISMATCH', 'idempotency_key del cuerpo debe ser igual a la cabecera Idempotency-Key.', [
        { name: 'idempotency_key', reason: 'Debe coincidir con la cabecera Idempotency-Key.' },
      ]);
    }
    res.status(201).json(await esb.call<unknown>('booking', 'createReservation', { ...body, idempotency_key: key }, { idempotencyKey: key }));
  });

  router.get('/reservas', async (req, res) => {
    await customer();
    const page = integer(req.query.pagina, 'pagina', 1);
    const limit = integer(req.query.limite, 'limite', PAGE_LIMIT, PAGE_LIMIT);
    res.json(await esb.call<unknown>('booking', 'listReservations', { page, limit }));
  });

  router.get('/reservas/:id', async (req, res) => {
    await customer();
    res.json(await esb.call<unknown>('booking', 'getReservation', { id: String(req.params.id) }));
  });

  /** Cancelación del propio cliente: `solicitante` siempre `CLIENTE` (la app nunca cancela como socio ni como admin). */
  router.post('/reservas/:id/cancelar', async (req, res) => {
    await customer();
    const key = idempotencyKey(req);
    const motivo = (req.body as { motivo?: unknown } | undefined)?.motivo;
    res.json(await esb.call<unknown>('booking', 'cancelReservation', {
      idempotency_key: key,
      id: String(req.params.id),
      reason: typeof motivo === 'string' ? motivo : '',
      solicitante: 'CLIENTE',
    }, { idempotencyKey: key }));
  });

  return router;
}
