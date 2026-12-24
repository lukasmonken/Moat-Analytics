import { useEffect, useState } from 'react';
import type { MarketYieldsSnapshot } from '@moat/data-contracts';
import { privateHostEnabled } from '../privateHost';
import { loadMarketYields, MarketSessionExpiredError } from './marketYields';

// Sem o lote público, o visitante informa o preço.
const withoutBatch = privateHostEnabled || import.meta.env.DEV ? 'empty' : 'inactive';
const failedBatch = withoutBatch === 'empty' ? 'error' : 'inactive';
const refreshIntervalMs = 30 * 60 * 1000;

type MarketState =
  | { status: 'inactive' | 'loading' | 'empty' | 'expired' | 'error'; batch: null }
  | { status: 'ready'; batch: MarketYieldsSnapshot };

export function useMarketYields() {
  const [state, setState] = useState<MarketState>({
    status: 'loading',
    batch: null,
  });

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    let currentRequest = 0;
    function refreshPrice() {
      const request = ++currentRequest;
      void loadMarketYields(signal).then(
        (batch) => {
          if (signal.aborted || request !== currentRequest) return;
          if (batch) {
            setState({ status: 'ready', batch });
          } else {
            setState((previous) =>
              previous.batch ? previous : { status: withoutBatch, batch: null },
            );
          }
        },
        (error: unknown) => {
          if (signal.aborted || request !== currentRequest) return;
          if (error instanceof MarketSessionExpiredError) {
            setState({ status: 'expired', batch: null });
          } else {
            setState((previous) =>
              previous.batch || previous.status === 'expired'
                ? previous
                : { status: failedBatch, batch: null },
            );
          }
        },
      );
    }

    refreshPrice();
    window.addEventListener('focus', refreshPrice);
    const refreshTimer = privateHostEnabled
      ? window.setInterval(refreshPrice, refreshIntervalMs)
      : undefined;
    return () => {
      window.removeEventListener('focus', refreshPrice);
      window.clearInterval(refreshTimer);
      controller.abort();
    };
  }, []);

  return state;
}
