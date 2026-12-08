import { checkHealth, createHttpService, createLogger, EsbClient, MemoryCache, RedisCache, type Cache } from '@atracciones/platform';
import type { Express } from 'express';
import type { MobileBffConfig } from './config';
import { mobileRoutes } from './routes';

/** Prefijo público de las rutas (el Gateway envía `/mobile/*` sin cambiar la ruta). */
export const BASE_PATH = '/mobile/v1';

export interface MobileBff {
  app: Express;
  esb: EsbClient;
  cache: Cache;
  close(): Promise<void>;
}

/**
 * BFF de la app móvil, detrás del Gateway (que autentica y firma el principal interno, como para GraphQL). Llama al
 * ESB, que reenvía el principal a cada servicio. No conoce a GraphQL ni a la Partner API.
 */
export function createMobileBff(config: MobileBffConfig, esb = new EsbClient(config.esbUrl)): MobileBff {
  const cache: Cache = config.redisUrl ? new RedisCache(config.redisUrl, 'atracciones:mobile-bff:') : new MemoryCache();
  const app = createHttpService({
    service: 'mobile-bff',
    logger: createLogger('mobile-bff'),
    health: () => checkHealth('mobile-bff'),
    routes: (http) => http.use(BASE_PATH, mobileRoutes(esb, cache, config)),
  });
  return { app, esb, cache, close: () => cache.close() };
}
