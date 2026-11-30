import * as Crypto from 'expo-crypto';
import { useCallback, useEffect, useRef, useState } from 'react';
import { aApiError, ApiError, esReintentable } from '../api/errors';

/** JSON con las claves ordenadas: el mismo contenido da siempre el mismo texto. */
export function huella(valor: unknown): string {
  if (valor === null || typeof valor !== 'object') return JSON.stringify(valor) ?? 'null';
  if (Array.isArray(valor)) return `[${valor.map(huella).join(',')}]`;
  const pares = Object.entries(valor as Record<string, unknown>).filter(([, v]) => v !== undefined);
  pares.sort(([a], [b]) => (a < b ? -1 : 1));
  return `{${pares.map(([k, v]) => `${JSON.stringify(k)}:${huella(v)}`).join(',')}}`;
}

/**
 * Claves de intentos sin resultado definitivo, por contenido. Viven fuera de la pantalla: si tras un timeout se sale y se
 * vuelve a enviar lo mismo, se reutiliza la clave y el servidor no crea otra reserva.
 */
const pendientes = new Map<string, string>();

/** El servidor da por abandonada una solicitud a los 2 minutos: se espera algo más que eso. */
const ESPERA_EN_PROCESO_MS = 4_000;
const REINTENTOS_EN_PROCESO = 32;

export interface Mutacion<P, R> {
  /** `null` si ya había un envío en curso o si falló (ver `error`). */
  enviar: (payload: P) => Promise<R | null>;
  enviando: boolean;
  error: ApiError | null;
  /** El último intento pudo completarse en el servidor: solo se debe repetir con los mismos datos. */
  incierto: boolean;
  descartar: () => void;
}

/**
 * Envío con `Idempotency-Key`: una clave por contenido, conservada mientras el resultado sea incierto (red, timeout, 5xx,
 * 429 o "en proceso") y descartada con una respuesta definitiva. `ambito` separa operaciones y usuarios.
 */
export function useMutacionIdempotente<P, R>(ambito: string, mutar: (payload: P, clave: string) => Promise<R>): Mutacion<P, R> {
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  // Síncrono: un estado no alcanza a bloquear dos toques seguidos.
  const ocupado = useRef(false);
  const montado = useRef(true);

  useEffect(() => {
    montado.current = true;
    return () => {
      montado.current = false;
    };
  }, []);

  const enviar = useCallback(
    async (payload: P): Promise<R | null> => {
      if (ocupado.current) return null;
      ocupado.current = true;
      setEnviando(true);
      setError(null);
      const id = `${ambito}|${huella(payload)}`;
      const clave = pendientes.get(id) ?? Crypto.randomUUID();
      pendientes.set(id, clave);
      try {
        for (let i = 0; ; i++) {
          try {
            const r = await mutar(payload, clave);
            pendientes.delete(id);
            return r;
          } catch (e) {
            const enProceso = aApiError(e).code === 'IDEMPOTENCY_IN_PROGRESS';
            if (!enProceso || i >= REINTENTOS_EN_PROCESO || !montado.current) throw e;
            await new Promise((listo) => setTimeout(listo, ESPERA_EN_PROCESO_MS));
          }
        }
      } catch (e) {
        const err = aApiError(e);
        // Un 401 llega antes de ejecutar nada, pero tras él se reenvía lo mismo: la clave se conserva.
        if (!esReintentable(err) && err.status !== 401) pendientes.delete(id);
        if (montado.current) setError(err);
        return null;
      } finally {
        ocupado.current = false;
        if (montado.current) setEnviando(false);
      }
    },
    [ambito, mutar],
  );

  return {
    enviar,
    enviando,
    error,
    incierto: error !== null && esReintentable(error),
    descartar: useCallback(() => setError(null), []),
  };
}
