import { readFileSync } from 'node:fs';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '../apps/web/src/app/App';

const files = [
  'cvm-sector-comparison',
  'cvm-sector-roic',
  'cvm-sector-leverage',
  'cvm-sector-reinvestment',
  'cvm-sector-margins',
];

function marketBatch(selectionAsOf: string) {
  return {
    manifest: {
      schemaVersion: '1.0.0',
      valuationMethodologyVersion: 'market-yields-dfp.v1',
      tradeDate: '2026-12-22',
      selectionAsOf,
    },
    companies: [
      {
        name: 'ALLOS S.A.',
        valuation: {
          metric: null,
          value: null,
          accounting: null,
          reason: 'Valor de mercado de teste ausente.',
        },
      },
    ],
  };
}

function openCompanies(market: { status: number; body?: unknown }) {
  window.history.replaceState(null, '', '/#/empresas');
  vi.stubGlobal('matchMedia', () => ({
    matches: false,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
  vi.stubGlobal('fetch', async (url: string) => {
    if (url.includes('market-yields')) {
      return {
        status: market.status,
        ok: market.status === 200,
        json: async () => market.body,
      };
    }
    const file = files.find((name) => url.includes(name));
    return file
      ? {
          status: 200,
          ok: true,
          json: async () => JSON.parse(readFileSync(`data/public/${file}.json`, 'utf8')),
        }
      : { status: 404, ok: false };
  });
  render(<App />);
  return screen.findByRole('table', { name: 'Indicadores das empresas' });
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('Lote de valores de mercado em Empresas', () => {
  it('avisa quando o lote falha', async () => {
    await openCompanies({ status: 503 });
    expect((await screen.findByRole('alert')).textContent).toContain(
      'Falha ao carregar os valores de mercado.',
    );
  });

  it('mantém o aviso de sessão expirada no 401', async () => {
    await openCompanies({ status: 401 });
    expect((await screen.findByRole('alert')).textContent).toContain('Sessão expirada.');
    expect(screen.queryByText(/Falha ao carregar os valores de mercado/)).toBeNull();
  });

  it('avisa quando o lote usa outra seleção e não mostra o rendimento', async () => {
    await openCompanies({ status: 200, body: marketBatch('2026-11-17') });
    expect((await screen.findByRole('alert')).textContent).toContain('17/11/2026');
    expect(screen.queryByRole('columnheader', { name: 'Rendimento implícito' })).toBeNull();
  });

  it('mostra o rendimento sem aviso quando a seleção coincide', async () => {
    await openCompanies({ status: 200, body: marketBatch('2026-11-18') });
    expect(await screen.findByRole('columnheader', { name: 'Rendimento implícito' })).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
