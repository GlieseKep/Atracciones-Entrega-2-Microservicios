import { TIMEOUT_RESERVA_MS } from '../config';
import { extraerLista, normalizarReserva, type NuevaReserva, type Pagina, type Reserva } from '../types';
import { bff } from './client';
import { conLista, ilegible, objetoDe } from './leer';

/** Reserva atómica. `idempotencyKey` identifica la intención de compra: se reutiliza en los reintentos. */
export async function crearReserva(body: NuevaReserva, idempotencyKey: string): Promise<Reserva> {
  const reserva = normalizarReserva(objetoDe(await bff.post('/reservas', body, { idempotencyKey, timeoutMs: TIMEOUT_RESERVA_MS })));
  if (!reserva.id) throw ilegible();
  return reserva;
}

export async function obtenerReserva(id: string, signal?: AbortSignal): Promise<Reserva> {
  return normalizarReserva(objetoDe(await bff.get(`/reservas/${encodeURIComponent(id)}`, { signal })));
}

export async function cancelarReserva(id: string, motivo: string, idempotencyKey: string): Promise<Reserva> {
  // El BFF fija `solicitante = CLIENTE`.
  const data = await bff.post(
    `/reservas/${encodeURIComponent(id)}/cancelar`,
    { motivo },
    { idempotencyKey, timeoutMs: TIMEOUT_RESERVA_MS },
  );
  return normalizarReserva(objetoDe(data));
}

/** Reservas del usuario. Sin filtro de estado: el servidor lo aplica después de paginar. */
export async function listarMisReservas(pagina = 1, limite = 50, signal?: AbortSignal): Promise<Pagina<Reserva>> {
  const data = objetoDe(await bff.get('/reservas', { params: { pagina, limite }, signal }));
  const items = extraerLista(conLista(data, 'items')).map(normalizarReserva);
  // El total cuenta órdenes del usuario, así que puede ser mayor que el número de reservas.
  const total = typeof data.total_results === 'number' ? data.total_results : items.length;
  return { items, total, pagina, totalPaginas: Math.max(1, Math.ceil(total / limite)) };
}
