import { TIMEOUT_RESERVA_MS } from '../config';
import { extraerLista, normalizarReserva, type NuevaReserva, type Pagina, type Reserva } from '../types';
import { consultar, rest } from './client';
import { conLista, ilegible, objetoDe } from './leer';

/** Reserva atómica. `idempotencyKey` identifica la intención de compra: se reutiliza en los reintentos. */
export async function crearReserva(body: NuevaReserva, idempotencyKey: string): Promise<Reserva> {
  const reserva = normalizarReserva(objetoDe(await rest.post('/atracciones/reservas', body, { idempotencyKey, timeoutMs: TIMEOUT_RESERVA_MS })));
  if (!reserva.id) throw ilegible();
  return reserva;
}

export async function obtenerReserva(id: string, signal?: AbortSignal): Promise<Reserva> {
  return normalizarReserva(objetoDe(await rest.get(`/atracciones/reservas/${encodeURIComponent(id)}`, { signal })));
}

export async function cancelarReserva(id: string, motivo: string, idempotencyKey: string): Promise<Reserva> {
  const data = await rest.post(
    `/atracciones/reservas/${encodeURIComponent(id)}/cancel`,
    { reason: motivo, solicitante: 'CLIENTE' },
    { idempotencyKey, timeoutMs: TIMEOUT_RESERVA_MS },
  );
  return normalizarReserva(objetoDe(data));
}

/** Reservas del usuario (GraphQL: no hay ruta REST). Sin filtro de estado: el servidor lo aplica después de paginar. */
export async function listarMisReservas(pagina = 1, limite = 50, signal?: AbortSignal): Promise<Pagina<Reserva>> {
  const data = objetoDe(await consultar('bookingListReservations', { page: pagina, limit: limite }, { signal }));
  const items = extraerLista(conLista(data, 'items')).map(normalizarReserva);
  // El total cuenta órdenes del usuario, así que puede ser mayor que el número de reservas.
  const total = typeof data.total_results === 'number' ? data.total_results : items.length;
  return { items, total, pagina, totalPaginas: Math.max(1, Math.ceil(total / limite)) };
}
