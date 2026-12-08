/** Configuración pública de la app. Se fija al compilar y queda visible dentro del APK: nunca contiene secretos. */

// Expo solo reemplaza la variable si se escribe completa: `process.env.EXPO_PUBLIC_…`.
const valor = (process.env.EXPO_PUBLIC_API_URL ?? '').trim().replace(/\/+$/, '');

function validar(url: string): string | null {
  if (!url) return 'Falta EXPO_PUBLIC_API_URL. Copia .env.example como .env y reinicia Expo.';
  if (!/^https?:\/\/[^/]+$/.test(url)) return 'EXPO_PUBLIC_API_URL debe ser solo el origen (https://servidor), sin /api/v3.';
  return null;
}

/** Mensaje para mostrar si la app se compiló mal configurada; `null` si está bien. No hay URL de respaldo. */
export const ERROR_CONFIGURACION = validar(valor);

/** Sesión (login, registro, renovación, cierre): va directo a Identity por el Gateway. */
export const API_V3 = `${valor}/api/v3`;
/** Todo lo demás: el BFF de la app móvil. */
export const MOBILE_V1 = `${valor}/mobile/v1`;

export const TIMEOUT_LECTURA_MS = 20_000;
/** Compra y cancelación. Un timeout no significa que falló: se reintenta con la misma Idempotency-Key. */
export const TIMEOUT_RESERVA_MS = 45_000;

/** Sondeo silencioso de las pantallas: refleja lo que se crea o cambia en el servidor. */
export const SONDEO_MS = 12_000;
export const SONDEO_TURNOS_MS = 10_000;
/** Reserva con el pago por confirmar. */
export const SONDEO_PAGO_MS = 5_000;
