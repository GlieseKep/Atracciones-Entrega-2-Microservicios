/** Fechas del negocio: siempre `YYYY-MM-DD` en Ecuador continental (UTC-5 todo el año), sin importar la zona del celular. */

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const DIAS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
const ECUADOR_MS = 5 * 3_600_000;

const dos = (n: number) => String(n).padStart(2, '0');

/** Hoy en Ecuador. Se resta el desfase y se lee en UTC, así no interviene la zona del celular. */
export const hoyEcuador = (ahora = Date.now()): string => new Date(ahora - ECUADOR_MS).toISOString().slice(0, 10);

/** Día elegido en el calendario del celular. No usa `toISOString`, que podría cambiar el día. */
export const aIso = (fecha: Date): string => `${fecha.getFullYear()}-${dos(fecha.getMonth() + 1)}-${dos(fecha.getDate())}`;

/** `YYYY-MM-DD` como fecha local al mediodía, para que un cambio de horario no la mueva de día. */
export function desdeIso(iso: string): Date {
  const [a, m, d] = iso.split('-').map(Number);
  return new Date(a ?? 0, (m ?? 1) - 1, d ?? 1, 12);
}

/** `sáb, 5 dic 2026`. Una fecha ilegible se muestra tal cual. */
export function formatoFecha(iso: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso;
  const f = desdeIso(iso);
  return `${DIAS[f.getDay()]}, ${f.getDate()} ${MESES[f.getMonth()]} ${f.getFullYear()}`;
}
