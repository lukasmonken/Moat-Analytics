import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv, type Plugin } from 'vite';
import { parseIndexUniverse } from './packages/data-contracts/src/index-universe.ts';
import { parseMarketCloseSnapshot } from './packages/data-contracts/src/market-close.ts';
import { createMarketCapsSync } from './scripts/market-caps-sync.ts';
import { publicCompanyData } from './scripts/public-data.ts';

const privateUniverse = new URL(
  './data/processed/index-universe/index-universe.json',
  import.meta.url,
);
const publicUniverse = new URL('./data/public/index-universe.json', import.meta.url);
const privateCloses = new URL('./data/processed/market-closes/market-closes.json', import.meta.url);
const publicCloses = new URL('./data/public/market-closes.json', import.meta.url);
const privateYields = new URL('./data/processed/market-caps/latest.json', import.meta.url);
const publicCompanyDirectory = new URL('./data/public/cvm-company-selection.json', import.meta.url);
const privateHistory = new URL('./data/processed/market-history/latest.json', import.meta.url);
const loopbackAddresses = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);

async function readOptionalFile(url: URL) {
  try {
    return await readFile(url, 'utf8');
  } catch (error) {
    if (typeof error === 'object' && error && 'code' in error && error.code === 'ENOENT') {
      return null;
    }
    throw error;
  }
}

function serveLocalSnapshot(name: string, file: URL, synchronize?: () => Promise<void>): Plugin {
  async function localPayload() {
    await synchronize?.();
    return readOptionalFile(file);
  }

  return {
    name: 'moat-local-' + name,
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/__moat/' + name + '.json', (request, response) => {
        if (
          request.method !== 'GET' ||
          !loopbackAddresses.has(request.socket.remoteAddress ?? '')
        ) {
          response.statusCode = 404;
          response.end();
          return;
        }
        void localPayload().then(
          (payload) => {
            if (payload === null) {
              response.statusCode = 404;
              response.end();
              return;
            }
            response.setHeader('Content-Type', 'application/json; charset=utf-8');
            response.setHeader('Cache-Control', 'no-store');
            response.end(payload);
          },
          () => {
            response.statusCode = 500;
            response.end();
          },
        );
      });
    },
  };
}

export default defineConfig(async ({ command, mode }) => {
  const privateHost = mode === 'private';
  if (command === 'build') {
    const [payload, closes] = await Promise.all([
      readOptionalFile(publicUniverse),
      readOptionalFile(publicCloses),
    ]);
    if (
      payload !== null &&
      parseIndexUniverse(JSON.parse(payload)).source.redistributionBasis === null
    ) {
      throw new Error(
        'A composição em data/public requer autorização de redistribuição registrada.',
      );
    }
    if (
      closes !== null &&
      parseMarketCloseSnapshot(JSON.parse(closes)).source.redistributionBasis === null
    ) {
      throw new Error(
        'Os fechamentos em data/public requerem autorização de redistribuição registrada.',
      );
    }
  }
  const localEnv =
    command === 'serve'
      ? loadEnv(mode, fileURLToPath(new URL('./', import.meta.url)), 'MOAT_')
      : {};
  const syncPrivateCaps =
    localEnv.MOAT_SYNC_PRIVATE_CAPS === '1'
      ? createMarketCapsSync({
          file: fileURLToPath(privateYields),
          directoryFile: fileURLToPath(publicCompanyDirectory),
          binary: localEnv.MOAT_GH_BIN || 'gh',
          log: (message) => console.info(`[Moat] ${message}`),
        })
      : undefined;

  return {
    root: fileURLToPath(new URL('./apps/web', import.meta.url)),
    base: './',
    build: { outDir: privateHost ? 'dist-private' : 'dist' },
    define: { 'import.meta.env.VITE_MOAT_PRIVATE_HOST': JSON.stringify(privateHost ? '1' : '0') },
    plugins: [
      react(),
      tailwindcss(),
      publicCompanyData(),
      serveLocalSnapshot('index-universe', privateUniverse),
      serveLocalSnapshot('market-closes', privateCloses),
      serveLocalSnapshot('market-yields', privateYields, syncPrivateCaps),
      serveLocalSnapshot('market-history', privateHistory),
    ],
    server: {
      fs: {
        deny: [
          '.env',
          '.env.*',
          '*.{crt,pem,key,p12,pfx,cer,der}',
          '.npmrc',
          '.yarnrc.yml',
          '**/.git/**',
          '**/data/{raw,processed}/**',
        ],
      },
    },
  };
});
