/**
 * Modelos de la app y normalizadores tolerantes. TypeScript no valida lo que llega del servidor: todo pasa por aquí.
 * Un dato ausente queda en `null`; nunca se inventa. Un precio de 0 es "Gratis", distinto de `null`.
 */

export type Json = Record<string, unknown>;

export const esObjeto = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v);
const comoObjeto = (v: unknown): Json => (esObjeto(v) ? v : {});

/** Primer valor no vacío entre `claves`, como texto. Ignora objetos y listas. */
export function primerTexto(raw: Json, claves: string[]): string | null {
  for (const k of claves) {
    const v = raw[k];
    if (typeof v !== 'string' && typeof v !== 'number') continue;
    const s = String(v).trim();
    if (s) return s;
  }
  return null;
}

/** Número desde 45, "45.00", "$1,250.50" o { total | amount | adult… }. `null` si no se puede. */
export function aNumero(v: unknown): number | null {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v === 'string') {
    const n = parseFloat(v.replace(/[^0-9.-]/g, ''));
    return Number.isFinite(n) ? n : null;
  }
  if (esObjeto(v)) {
    for (const k of ['total', 'amount', 'adult', 'adulto', 'value', 'precio', 'price']) {
      const n = aNumero(v[k]);
      if (n !== null) return n;
    }
  }
  return null;
}

function primerNumero(raw: Json, claves: string[]): number | null {
  for (const k of claves) {
    const n = aNumero(raw[k]);
    if (n !== null) return n;
  }
  return null;
}

const entero = (raw: Json, claves: string[]): number => Math.max(0, Math.trunc(primerNumero(raw, claves) ?? 0));

function booleano(raw: Json, claves: string[]): boolean | null {
  for (const k of claves) {
    const v = raw[k];
    if (typeof v === 'boolean') return v;
  }
  return null;
}

/** Lista de objetos desde `[...]` o un sobre `{ data | items | results | content }`. */
export function extraerLista(data: unknown): Json[] {
  const lista = esObjeto(data) ? (data.data ?? data.items ?? data.results ?? data.content) : data;
  return Array.isArray(lista) ? lista.filter(esObjeto) : [];
}

const textos = (v: unknown): string[] =>
  (Array.isArray(v) ? v : [v]).filter((x): x is string => typeof x === 'string' && x.trim() !== '');

/** Fotos como lista de textos, lista de `{ url }` o un texto suelto. Solo URL http(s). */
function fotos(raw: Json): string[] {
  const origen = raw.photos ?? raw.fotos ?? raw.imagenes;
  const lista = (Array.isArray(origen) ? origen : [origen]).map((f: unknown) => (esObjeto(f) ? primerTexto(f, ['url']) : f));
  const sueltas = ['foto_url', 'imagen_url', 'image_url', 'imagen', 'image'].map((k) => raw[k]);
  const urls = [...lista, ...sueltas].filter((u): u is string => typeof u === 'string' && /^https?:\/\//i.test(u));
  return [...new Set(urls)];
}

// ── Catálogo ────────────────────────────────────────────────────────────────

export type TipoBoleto = 'adult' | 'child' | 'senior' | 'infant';
export type Boletos = Record<TipoBoleto, number>;

export interface Tarifas {
  moneda: string;
  adult: number | null;
  child: number | null;
  senior: number | null;
  infant: number | null;
}

export interface Atraccion {
  id: string;
  nombre: string;
  descripcionCorta: string | null;
  ciudad: string | null;
  duracion: string | null;
  tarifas: Tarifas;
  /** `null` si todavía no tiene opiniones. */
  calificacion: number | null;
  opiniones: number;
  cancelacionGratuita: boolean | null;
  fotos: string[];
}

export interface PuntoEncuentro {
  direccion: string | null;
  indicaciones: string | null;
  mapsUrl: string | null;
}

export interface Parada {
  hora: string | null;
  titulo: string;
  descripcion: string | null;
}

export interface AtraccionDetalle extends Atraccion {
  descripcion: string | null;
  incluye: string[];
  noIncluye: string[];
  itinerario: Parada[];
  idiomas: string[];
  puntoEncuentro: PuntoEncuentro;
  politicaCancelacion: string | null;
  proveedor: string | null;
}

export interface Pagina<T> {
  items: T[];
  total: number;
  pagina: number;
  totalPaginas: number;
}

export interface Categoria {
  id: string;
  nombre: string;
}

function tarifas(raw: Json): Tarifas {
  const precio = raw.price ?? raw.precio;
  if (!esObjeto(precio)) return { moneda: 'USD', adult: aNumero(precio), child: null, senior: null, infant: null };
  return {
    moneda: primerTexto(precio, ['currency', 'moneda']) ?? 'USD',
    adult: primerNumero(precio, ['adult', 'adulto', 'total', 'amount']),
    child: primerNumero(precio, ['child', 'nino']),
    senior: primerNumero(precio, ['senior', 'tercera_edad']),
    infant: primerNumero(precio, ['infant', 'infante']),
  };
}

export function normalizarAtraccion(raw: Json): Atraccion {
  const rating = comoObjeto(raw.rating ?? raw.calificacion);
  const opiniones = entero(rating, ['review_count']);
  const politica = comoObjeto(raw.cancellation_policy ?? raw.politica_cancelacion);
  return {
    id: primerTexto(raw, ['id', '_id', 'atraccion_id', 'attraction_id']) ?? '',
    nombre: primerTexto(raw, ['name', 'nombre', 'titulo', 'title']) ?? 'Servicio sin nombre',
    descripcionCorta: primerTexto(raw, ['short_description', 'descripcion_corta']),
    ciudad: primerTexto(raw, ['city', 'ciudad']),
    duracion: primerTexto(raw, ['duration', 'duracion']),
    tarifas: tarifas(raw),
    calificacion: opiniones > 0 ? primerNumero(rating, ['score']) : null,
    opiniones,
    cancelacionGratuita:
      booleano(raw, ['free_cancellation', 'cancelacion_gratuita']) ?? booleano(politica, ['free_cancellation', 'cancelacion_gratuita']),
    fotos: fotos(raw),
  };
}

export function normalizarDetalle(raw: Json): AtraccionDetalle {
  const punto = comoObjeto(raw.meeting_point_geo ?? raw.punto_encuentro_geo);
  return {
    ...normalizarAtraccion(raw),
    descripcion: primerTexto(raw, ['description', 'descripcion']),
    incluye: textos(raw.inclusions_list),
    noIncluye: textos(raw.exclusions_list),
    itinerario: extraerLista(raw.itinerary ?? raw.itinerario).map((p) => ({
      hora: primerTexto(p, ['time', 'hora']),
      titulo: primerTexto(p, ['title', 'titulo']) ?? 'Parada',
      descripcion: primerTexto(p, ['description', 'descripcion']),
    })),
    idiomas: textos(raw.guide_languages),
    puntoEncuentro: {
      direccion: primerTexto(punto, ['address', 'direccion']),
      indicaciones: primerTexto(punto, ['arrival_instructions']),
      mapsUrl: primerTexto(punto, ['google_maps_url']),
    },
    politicaCancelacion: primerTexto(comoObjeto(raw.cancellation_policy ?? raw.politica_cancelacion), ['description', 'descripcion']),
    proveedor: esObjeto(raw.proveedor)
      ? primerTexto(raw.proveedor, ['nombre_comercial', 'nombre', 'name'])
      : primerTexto(raw, ['proveedor', 'proveedor_nombre']),
  };
}

export function normalizarPagina(data: unknown): Pagina<Atraccion> {
  const items = extraerLista(data).map(normalizarAtraccion);
  const meta = comoObjeto(comoObjeto(data).metadata);
  return {
    items,
    total: primerNumero(meta, ['total_results']) ?? items.length,
    pagina: primerNumero(meta, ['page']) ?? 1,
    totalPaginas: primerNumero(meta, ['total_pages']) ?? 1,
  };
}

export const normalizarCategoria = (raw: Json): Categoria => ({
  id: primerTexto(raw, ['id', 'codigo']) ?? '',
  nombre: primerTexto(raw, ['nombre', 'name']) ?? 'Sin nombre',
});

// ── Disponibilidad ──────────────────────────────────────────────────────────

export interface Turno {
  slotId: string;
  /** Tal como lo envía la API (`08:00 a.m.`): así se devuelve al reservar. */
  hora: string;
  /** `null` = la API no informa los cupos. */
  cupos: number | null;
  cuposTotales: number | null;
  estado: string | null;
}

export const normalizarTurno = (raw: Json): Turno => ({
  slotId: primerTexto(raw, ['slot_id', 'id']) ?? '',
  hora: primerTexto(raw, ['time', 'hora', 'time_24h', 'hora_24h']) ?? '',
  cupos: primerNumero(raw, ['available_slots', 'cupos_disponibles']),
  cuposTotales: primerNumero(raw, ['total_slots', 'cupos_totales']),
  estado: primerTexto(raw, ['status', 'estado']),
});

export function normalizarTurnos(data: unknown): Turno[] {
  const raw = comoObjeto(data);
  return extraerLista(raw.time_slots ?? raw.turnos).map(normalizarTurno);
}

// ── Reservas ────────────────────────────────────────────────────────────────

export type TipoDocumento = 'CEDULA' | 'PASAPORTE' | 'RUC';

export interface Titular {
  full_name: string;
  email: string;
  phone: string;
  document_type: TipoDocumento;
  document_id: string;
}

/** Solo datos no sensibles: nunca el número completo ni el CVV. */
export interface Tarjeta {
  marca: string;
  ultimos4: string;
  titular: string;
  mes: number;
  anio: number;
  pais: string;
}

/** Body de `POST /atracciones/reservas`. */
export interface NuevaReserva {
  attraction_id: string;
  slot_id: string;
  date: string;
  time: string;
  adult_count: number;
  child_count: number;
  senior_count: number;
  infant_count: number;
  customer: Titular;
  payment_method: { method: string };
  tarjeta?: Tarjeta;
}

export interface Reserva {
  id: string;
  codigo: string;
  /** PENDING, CONFIRMED, CHECKED_IN, COMPLETED, CANCELLED o EXPIRED. Otro valor se muestra tal cual. */
  estado: string;
  atraccionId: string | null;
  atraccionNombre: string | null;
  fecha: string;
  hora: string;
  boletos: Boletos;
  totalBoletos: number;
  total: number | null;
  moneda: string;
  titular: string | null;
  documento: string | null;
  guia: string | null;
  puntoEncuentro: string | null;
  /** Contenido exacto del QR: va firmado, no se le agrega prefijo. */
  voucherQr: string | null;
  reembolsoId: string | null;
  montoReembolsado: number | null;
  mensaje: string | null;
}

export function normalizarReserva(raw: Json): Reserva {
  const titular = comoObjeto(raw.customer);
  const reembolso = comoObjeto(raw.refund);
  const boletos: Boletos = {
    adult: entero(raw, ['adult_count']),
    child: entero(raw, ['child_count']),
    senior: entero(raw, ['senior_count']),
    infant: entero(raw, ['infant_count']),
  };
  return {
    id: primerTexto(raw, ['reservation_id', 'id']) ?? '',
    codigo: primerTexto(raw, ['reservation_code', 'codigo']) ?? '',
    estado: primerTexto(raw, ['status', 'estado']) ?? '',
    atraccionId: primerTexto(raw, ['attraction_id', 'atraccion_id']),
    atraccionNombre: primerTexto(raw, ['attraction_name', 'atraccion_nombre']),
    fecha: primerTexto(raw, ['date', 'fecha']) ?? '',
    hora: primerTexto(raw, ['time', 'hora']) ?? '',
    boletos,
    totalBoletos: primerNumero(raw, ['ticket_count']) ?? boletos.adult + boletos.child + boletos.senior + boletos.infant,
    total: primerNumero(raw, ['total_price', 'total']),
    moneda: primerTexto(raw, ['currency', 'moneda']) ?? 'USD',
    titular: primerTexto(titular, ['full_name', 'nombre_completo']),
    documento: primerTexto(titular, ['document_id', 'numero_documento']),
    guia: primerTexto(raw, ['guia_asignado']),
    puntoEncuentro: primerTexto(raw, ['punto_encuentro']),
    voucherQr: primerTexto(raw, ['voucher_qr_payload']),
    reembolsoId: primerTexto(reembolso, ['refund_id']) ?? primerTexto(raw, ['reembolso_id']),
    montoReembolsado: primerNumero(reembolso, ['amount']) ?? primerNumero(raw, ['monto_reembolsado']),
    mensaje: primerTexto(raw, ['message', 'mensaje']),
  };
}

// ── Pagos y sesión ──────────────────────────────────────────────────────────

export interface MetodoPago {
  codigo: string;
  nombre: string;
  requiereDatos: boolean;
}

export const normalizarMetodoPago = (raw: Json): MetodoPago => ({
  codigo: primerTexto(raw, ['codigo', 'method']) ?? '',
  nombre: primerTexto(raw, ['nombre', 'name', 'codigo']) ?? '',
  requiereDatos: raw.requiere_datos === true,
});

export interface Usuario {
  id: string;
  correo: string;
  nombre: string;
  apellido: string;
  documento: string | null;
  telefono: string | null;
}

export interface SesionRespuesta {
  accessToken: string;
  refreshToken: string;
  expiraEnSegundos: number;
  usuario: Usuario;
}

export const normalizarUsuario = (raw: Json): Usuario => ({
  id: primerTexto(raw, ['id']) ?? '',
  correo: primerTexto(raw, ['correo', 'email']) ?? '',
  nombre: primerTexto(raw, ['nombre']) ?? '',
  apellido: primerTexto(raw, ['apellido']) ?? '',
  documento: primerTexto(raw, ['documento']),
  telefono: primerTexto(raw, ['telefono']),
});

/** `null` si faltan los tokens: una sesión incompleta no se guarda. */
export function normalizarSesion(data: unknown): SesionRespuesta | null {
  const raw = comoObjeto(data);
  const accessToken = primerTexto(raw, ['access_token']);
  const refreshToken = primerTexto(raw, ['refresh_token']);
  if (!accessToken || !refreshToken) return null;
  return {
    accessToken,
    refreshToken,
    expiraEnSegundos: Math.max(0, primerNumero(raw, ['expires_in']) ?? 0),
    usuario: normalizarUsuario(comoObjeto(raw.usuario)),
  };
}
