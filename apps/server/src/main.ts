import { existsSync } from 'node:fs';
import { readConfig } from './config.ts';
import { createMareaServer } from './server.ts';

if (existsSync('.env')) process.loadEnvFile('.env');
const config = readConfig(process.env);
const server = createMareaServer({ config });

server.on('error', (e: NodeJS.ErrnoException) => {
  console.error(
    e.code === 'EADDRINUSE' ? `Port ${config.PORT} is in use. Set PORT to another one in .env.` : String(e),
  );
  process.exitCode = 1;
});
server.listen(config.PORT, config.HOST, () => {
  const address = server.address();
  const port = typeof address === 'object' && address ? address.port : config.PORT;
  console.log(`Marea on http://${config.HOST}:${port} (${config.MAREA_MODE})`);
});
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    server.close();
    server.closeIdleConnections();
  });
}
