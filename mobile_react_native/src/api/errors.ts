import { isAxiosError, isCancel } from 'axios';

export interface ParametroInvalido {
  name: string;
  reason: string;
}

/** `respuesta`: el servidor contestó con un error. Los demás: no hubo respuesta utilizable. */
export type TipoError = 'respuesta' | 'red' | 'timeout' | 'cancelada' | 'configuracion';

interface DatosError {
  status?: number;
  code?: string;
  parametros?: ParametroInvalido[];
  correlationId?: string;
}

/** Error único de la capa HTTP: sale de un ProblemDetails o de la red. */
export class ApiError extends Error {
  readonly tipo: TipoError;
  readonly status: number;
  /** Código de negocio (`OUT_OF_STOCK`…). Se decide con él y no con `status`, que la Partner API puede ajustar. */
  readonly code: string | undefined;
  readonly parametros: ParametroInvalido[];
  readonly correlationId: string | undefined;

  constructor(tipo: TipoError, mensaje: string, datos: DatosError = {}) {
    super(mensaje);
    this.name = 'ApiError';
    this.tipo = tipo;
    this.status = datos.status ?? 0;
    this.code = datos.code;
    this.parametros = datos.parametros ?? [];
    this.correlationId = datos.correlationId;
  }
}

type Json = Record<string, unknown>;

const objeto = (v: unknown): Json => (typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Json) : {});
const texto = (v: unknown): string | undefined => (typeof v === 'string' && v.trim() !== '' ? v : undefined);
const parametros = (v: unknown): ParametroInvalido[] =>
  Array.isArray(v) ? v.map(objeto).map((p) => ({ name: String(p.name ?? ''), reason: String(p.reason ?? '') })) : [];

/** ProblemDetails (RFC 7807) → ApiError. Tolera cuerpos que no son JSON (por ejemplo, una página de error de Azure). */
export function desdeProblema(status: number, cuerpo: unknown): ApiError {
  const p = objeto(cuerpo);
  const mensaje = texto(p.detail) ?? texto(p.message) ?? texto(p.title) ?? `Error del servidor (HTTP ${status}).`;
  return new ApiError('respuesta', mensaje, {
    status,
    code: texto(p.code),
    parametros: parametros(p.invalid_params),
    correlationId: texto(p.correlation_id),
  });
}

/** Cualquier fallo → ApiError. */
export function aApiError(e: unknown): ApiError {
  if (e instanceof ApiError) return e;
  if (isCancel(e)) return new ApiError('cancelada', 'Solicitud cancelada.');
  if (isAxiosError(e)) {
    if (e.response) {
      const cuerpo: unknown = e.response.data;
      return desdeProblema(e.response.status, cuerpo);
    }
    if (e.code === 'ECONNABORTED' || e.code === 'ETIMEDOUT') return new ApiError('timeout', 'El servidor tardó demasiado en responder.');
    return new ApiError('red', 'No se pudo conectar con el servidor. Revisa tu conexión.');
  }
  return new ApiError('respuesta', 'Ocurrió un error inesperado.');
}

/** Texto para mostrar al usuario: el `detail` del servidor o el problema de red. */
export const mensajeDeError = (e: unknown): string => aApiError(e).message;

/** Motivo de un campo (`customer.phone`), para mostrarlo junto a él. */
export const errorDeCampo = (e: unknown, nombre: string): string | undefined =>
  aApiError(e).parametros.find((p) => p.name === nombre)?.reason;

/** El resultado es incierto o temporal: se puede repetir con la **misma** Idempotency-Key y el mismo body. */
export function esReintentable(e: unknown): boolean {
  const err = aApiError(e);
  return err.tipo === 'red' || err.tipo === 'timeout' || err.status === 429 || err.status >= 500 || err.code === 'IDEMPOTENCY_IN_PROGRESS';
}
