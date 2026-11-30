import { colores } from '../theme';
import type { Reserva } from '../types';

export const HORAS_CANCELACION = 24;

/**
 * Inicio del turno: fecha `YYYY-MM-DD` y hora (`08:00 a.m.` o `HH:mm`) en Ecuador, UTC-5 todo el año. `null` si no se
 * entiende. Se calcula en UTC para no depender de la zona del celular.
 */
export function inicioTurno(fecha: string, hora: string): number | null {
  const f = /^(\d{4})-(\d{2})-(\d{2})$/.exec(fecha);
  const h = /^(\d{1,2}):(\d{2})(?::\d{2})?\s*(?:([ap])\.?\s*m\.?)?$/i.exec(hora.trim());
  if (!f || !h) return null;
  let horas = Number(h[1]);
  const minutos = Number(h[2]);
  if (minutos > 59 || (h[3] ? horas < 1 || horas > 12 : horas > 23)) return null;
  if (h[3]) horas = (horas % 12) + (h[3].toLowerCase() === 'p' ? 12 : 0);
  return Date.UTC(Number(f[1]), Number(f[2]) - 1, Number(f[3]), horas + 5, minutos);
}

/** `si`: se ofrece cancelar. `tarde`: confirmada, a menos de 24 h. `no`: su estado no lo permite. El backend decide. */
export function cancelacion(r: Reserva, ahora = Date.now()): 'si' | 'tarde' | 'no' {
  if (r.estado !== 'CONFIRMED') return 'no';
  const inicio = inicioTurno(r.fecha, r.hora);
  return inicio !== null && inicio - ahora >= HORAS_CANCELACION * 3_600_000 ? 'si' : 'tarde';
}

/** El QR solo sirve con la reserva confirmada o ya usada en el check-in. */
export const muestraQr = (r: Reserva): boolean => r.voucherQr !== null && (r.estado === 'CONFIRMED' || r.estado === 'CHECKED_IN');

const ESTADOS: Record<string, { texto: string; color: string }> = {
  PENDING: { texto: 'Pago pendiente', color: colores.aviso },
  CONFIRMED: { texto: 'Confirmada', color: colores.exito },
  CHECKED_IN: { texto: 'Check-in realizado', color: colores.info },
  COMPLETED: { texto: 'Completada', color: colores.textoSuave },
  CANCELLED: { texto: 'Cancelada', color: colores.peligro },
  EXPIRED: { texto: 'Vencida', color: colores.textoSuave },
};

/** Un estado desconocido se muestra tal cual. */
export const estadoVisible = (estado: string) => ESTADOS[estado] ?? { texto: estado || 'Sin estado', color: colores.textoSuave };
