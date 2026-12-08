import { createLogger, listen } from '@atracciones/platform';
import { createMobileBff } from './app';
import { readMobileBffConfig } from './config';

async function main() {
  const config = readMobileBffConfig();
  const bff = createMobileBff(config);
  const server = await listen(bff.app, config.port);
  createLogger('mobile-bff').info('BFF móvil listo', { port: server.port, cache: config.redisUrl ? 'redis' : 'memoria' });
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
