export interface MobileBffConfig {
  port: number;
  esbUrl: string;
  /** Secreto compartido con el Gateway para verificar el principal interno. */
  internalTokenSecret: string;
  /** Redis para la caché de lecturas públicas; sin él, caché en memoria. */
  redisUrl: string | null;
  /** Segundos en caché de las lecturas públicas que cambian poco (los turnos nunca se guardan). */
  cacheSeconds: { categories: number; detail: number; paymentMethods: number };
}

export function readMobileBffConfig(env: NodeJS.ProcessEnv = process.env): MobileBffConfig {
  const secret = env.INTERNAL_TOKEN_SECRET ?? '';
  if (secret.length < 32) throw new Error('INTERNAL_TOKEN_SECRET debe tener al menos 32 caracteres.');
  return {
    port: Number(env.PORT ?? 3400),
    esbUrl: env.ESB_URL ?? 'http://127.0.0.1:3300',
    internalTokenSecret: secret,
    redisUrl: env.REDIS_URL ?? null,
    cacheSeconds: {
      categories: Number(env.CATEGORIES_CACHE_SECONDS ?? 60),
      detail: Number(env.DETAIL_CACHE_SECONDS ?? 30),
      paymentMethods: Number(env.PAYMENT_METHODS_CACHE_SECONDS ?? 300),
    },
  };
}
