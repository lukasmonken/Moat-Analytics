import { parseMarketYieldsSnapshot, type MarketYieldsSnapshot } from '@moat/data-contracts';
import marketPricesUrl from '../../../../../data/public/market-prices.json?url&no-inline';
import { privateHostEnabled } from '../privateHost';

const storageKey = 'moat-market-yields-v1';
const maxFileBytes = 2 * 1024 * 1024;
const brazilDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' });

export class MarketSessionExpiredError extends Error {}

/** Lote diário publicado com o site. A versão privada recebe o próprio lote pelo servidor. */
async function loadPublicPrices(signal: AbortSignal) {
  const response = await fetch(marketPricesUrl, { signal });
  return response.ok ? parseMarketYieldsSnapshot(await response.json()) : null;
}

export async function loadMarketYields(signal: AbortSignal) {
  if (!privateHostEnabled && !import.meta.env.DEV) return loadPublicPrices(signal);
  const response = await fetch('/__moat/market-yields.json', { signal, cache: 'no-store' });
  if (response.status === 404) return privateHostEnabled ? null : loadPublicPrices(signal);
  if (response.status === 401) throw new MarketSessionExpiredError('Sessão expirada.');
  if (!response.ok) throw new Error('Falha ao carregar o rendimento implícito.');
  return parseMarketYieldsSnapshot(await response.json());
}

export async function readMarketYieldsFile(file: File) {
  if (file.size > maxFileBytes) throw new Error('O lote de mercado deve ter até 2 MiB.');
  const input: unknown = JSON.parse(await file.text());
  const snapshot = parseMarketYieldsSnapshot(input);
  if (snapshot.tradeDate > brazilDate.format(new Date())) {
    throw new Error('O lote de mercado tem uma data de pregão futura.');
  }
  return snapshot;
}

export function readStoredMarketYields() {
  try {
    const saved = window.localStorage.getItem(storageKey);
    return saved === null ? null : parseMarketYieldsSnapshot(JSON.parse(saved));
  } catch {
    return null;
  }
}

export function storeMarketYields(snapshot: MarketYieldsSnapshot | null) {
  if (snapshot === null) {
    window.localStorage.removeItem(storageKey);
    return;
  }
  const { tradeDate, selectionAsOf, companies } = snapshot;
  window.localStorage.setItem(
    storageKey,
    JSON.stringify({
      manifest: {
        schemaVersion: '1.0.0',
        valuationMethodologyVersion: 'market-yields-dfp.v1',
        tradeDate,
        selectionAsOf,
      },
      companies: companies.map(({ name, marketCapBrl = null, valuation }) => ({
        name,
        marketCapBrl,
        valuation: {
          metric: valuation.metric,
          value: valuation.value,
          accounting: valuation.accounting && { referenceDate: valuation.accounting.referenceDate },
          reason: valuation.reason,
        },
      })),
    }),
  );
}
