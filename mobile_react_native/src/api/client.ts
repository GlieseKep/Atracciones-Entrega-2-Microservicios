import axios, { type AxiosRequestConfig } from 'axios';
import * as Crypto from 'expo-crypto';
import { API_V3, ERROR_CONFIGURACION, GRAPHQL_URL, TIMEOUT_LECTURA_MS } from '../config';
import { aApiError, ApiError, desdeGraphql } from './errors';

/** Lo que el cliente necesita de la sesión. Lo conecta la capa de autenticación con `conectarSesion`. */
export interface Sesion {
  /** Token vigente (renovado si estaba por vencer) o `null` sin sesión. */
  token(): Promise<string | null>;
  /** Renueva tras un 401 del token `rechazado`. `null` si el servidor rechazó la sesión; lanza si falló la red. */
  renovar(rechazado: string): Promise<string | null>;
  /** El servidor ya no acepta la sesión a la que pertenecía ese token. */
  expirada(rechazado: string): void;
}

let sesion: Sesion | null = null;

export function conectarSesion(nueva: Sesion | null): void {
  sesion = nueva;
}

const http = axios.create({
  headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
});

// Trazabilidad: un X-Correlation-Id por petición. La Idempotency-Key NO se genera aquí: la pasa quien llama.
http.interceptors.request.use((config) => {
  config.headers.set('X-Correlation-Id', Crypto.randomUUID());
  return config;
});

export interface Opciones {
  params?: Record<string, string | number | boolean | undefined>;
  idempotencyKey?: string;
  timeoutMs?: number;
  signal?: AbortSignal;
  /** Sin sesión: login, registro, renovación y catálogo público. */
  publica?: boolean;
  /** Token explícito, ajeno a la sesión actual (para revocar una sesión ya cerrada en el dispositivo). */
  token?: string;
}

async function enviar<T>(config: AxiosRequestConfig, opciones: Opciones, leer: (data: unknown) => T): Promise<T> {
  if (ERROR_CONFIGURACION) throw new ApiError('configuracion', ERROR_CONFIGURACION);
  const intento = async (token: string | null): Promise<T> => {
    // Temporizador propio: React Native informa el timeout de axios como un error de red, y no son lo mismo para el usuario.
    const plazo = opciones.timeoutMs ?? TIMEOUT_LECTURA_MS;
    const control = new AbortController();
    let vencido = false;
    const reloj = setTimeout(() => {
      vencido = true;
      control.abort();
    }, plazo);
    const cancelar = () => control.abort();
    if (opciones.signal?.aborted) cancelar();
    else opciones.signal?.addEventListener('abort', cancelar);
    try {
      const { data } = await http.request<unknown>({
        ...config,
        params: opciones.params,
        timeout: plazo + 5_000, // respaldo
        signal: control.signal,
        headers: {
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
          ...(opciones.idempotencyKey ? { 'Idempotency-Key': opciones.idempotencyKey } : {}),
        },
      });
      return leer(data);
    } catch (e) {
      if (vencido) throw new ApiError('timeout', 'El servidor tardó demasiado en responder.');
      throw aApiError(e);
    } finally {
      clearTimeout(reloj);
      opciones.signal?.removeEventListener('abort', cancelar);
    }
  };

  const actual = opciones.publica || opciones.token ? null : sesion;
  const token = actual ? await actual.token() : (opciones.token ?? null);
  try {
    return await intento(token);
  } catch (e) {
    if (!actual || !token || aApiError(e).status !== 401) throw e;
    // Se repite una sola vez, con la misma Idempotency-Key.
    const nuevo = await actual.renovar(token);
    if (!nuevo) {
      actual.expirada(token);
      throw e;
    }
    return intento(nuevo);
  }
}

export const rest = {
  get: (ruta: string, opciones: Opciones = {}): Promise<unknown> =>
    enviar({ method: 'GET', url: API_V3 + ruta }, opciones, (data) => data),
  post: (ruta: string, body: unknown, opciones: Opciones = {}): Promise<unknown> =>
    enviar({ method: 'POST', url: API_V3 + ruta, data: body ?? {} }, opciones, (data) => data),
};

/** Lectura por GraphQL: cada campo recibe `input` y devuelve JSON. */
export function consultar(campo: string, input: object = {}, opciones: Opciones = {}): Promise<unknown> {
  const query = `query Consulta($input: JSON) { ${campo}(input: $input) }`;
  return enviar({ method: 'POST', url: GRAPHQL_URL, data: { query, variables: { input } } }, opciones, (data) => {
    const cuerpo = data as { data?: Record<string, unknown> | null; errors?: unknown[] } | null;
    if (Array.isArray(cuerpo?.errors) && cuerpo.errors.length > 0) throw desdeGraphql(cuerpo.errors[0]);
    if (!cuerpo?.data) throw new ApiError('respuesta', 'El servidor devolvió una respuesta que no se pudo leer.', { status: 502 });
    return cuerpo.data[campo] ?? null;
  });
}
