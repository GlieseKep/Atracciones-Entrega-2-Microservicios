import type { Boletos, Tarifas, TipoBoleto, Turno } from '../types';

export const BOLETOS_INICIALES: Boletos = { adult: 1, child: 0, senior: 0, infant: 0 };

/** Tope del contador cuando la API no informa los cupos. */
export const MAX_BOLETOS = 99;

export interface LineaBoleto {
  tipo: TipoBoleto;
  nombre: string;
  ayuda: string;
  /** Para resumir: singular y plural. */
  nombres: [string, string];
}

const LINEAS: LineaBoleto[] = [
  { tipo: 'adult', nombre: 'Adultos', ayuda: '13 a 64 años', nombres: ['adulto', 'adultos'] },
  { tipo: 'child', nombre: 'Niños', ayuda: '5 a 12 años', nombres: ['niño', 'niños'] },
  { tipo: 'senior', nombre: 'Tercera edad', ayuda: '65 años o más', nombres: ['tercera edad', 'tercera edad'] },
  { tipo: 'infant', nombre: 'Infantes', ayuda: '0 a 4 años, ocupan cupo', nombres: ['infante', 'infantes'] },
];

/** Contadores a mostrar: los tipos con tarifa. Si la API no distingue edades, uno solo que se envía como adultos. */
export function lineasDe(tarifas: Tarifas): LineaBoleto[] {
  const lineas = LINEAS.filter((l) => l.tipo === 'adult' || tarifas[l.tipo] !== null);
  return lineas.length > 1 ? lineas : lineas.map((l) => ({ ...l, nombre: 'Personas (Entrada General)', ayuda: '', nombres: ['persona', 'personas'] }));
}

/** Los boletos de los contadores visibles; el resto, en 0. */
export function soloLineas(b: Boletos, lineas: LineaBoleto[]): Boletos {
  const r: Boletos = { adult: 0, child: 0, senior: 0, infant: 0 };
  for (const { tipo } of lineas) r[tipo] = b[tipo];
  return r;
}

export const totalBoletos = (b: Boletos): number => b.adult + b.child + b.senior + b.infant;

/** Importe estimado; el definitivo lo calcula el servidor. `null` si falta la tarifa de algún boleto elegido. */
export function totalEstimado(b: Boletos, tarifas: Tarifas): number | null {
  let centavos = 0;
  for (const { tipo } of LINEAS) {
    if (b[tipo] === 0) continue;
    const tarifa = tarifas[tipo];
    if (tarifa === null) return null;
    centavos += b[tipo] * Math.round(tarifa * 100);
  }
  return centavos / 100;
}

/** `2 adultos, 1 niño` */
export const describirBoletos = (b: Boletos, lineas: LineaBoleto[] = LINEAS): string =>
  lineas.filter((l) => b[l.tipo] > 0).map((l) => `${b[l.tipo]} ${l.nombres[b[l.tipo] === 1 ? 0 : 1]}`).join(', ');

/** Con 0 cupos está agotado aunque el estado todavía no lo diga. */
export const agotado = (t: Turno): boolean => t.estado === 'AGOTADO' || (t.cupos !== null && t.cupos <= 0);

/** El turno no admite la compra: agotado, con menos cupos que boletos o sin identificador para reservarlo. */
export const turnoNoDisponible = (t: Turno, cantidad: number): boolean =>
  !t.slotId || agotado(t) || (t.cupos !== null && t.cupos < cantidad);
