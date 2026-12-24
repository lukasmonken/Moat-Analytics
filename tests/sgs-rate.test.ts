// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cdiRateUrl, loadRiskFreeRate } from '../apps/web/src/shared/data-client/riskFreeRate';
import { recentRateUrl } from '../apps/web/src/shared/data-client/sgsRate';

const recent = [
  { data: '17/11/2026', valor: '13.90' },
  { data: '18/11/2026', valor: '13.65' },
];

function mockBank(first: () => Response, second = () => Response.json(recent)) {
  const fetcher = vi.fn((url: string) => Promise.resolve(url === cdiRateUrl ? first() : second()));
  vi.stubGlobal('fetch', fetcher);
  return fetcher;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('Consulta reserva ao Banco Central', () => {
  it('usa a observação mais recente quando a primeira resposta vem sem o valor', async () => {
    vi.useFakeTimers({ now: new Date('2026-11-19T12:00:00Z'), toFake: ['Date'] });
    for (const broken of [
      () => new Response(null, { status: 304 }),
      () => new Response('<title>Requisição inválida!</title>'),
      () => new Response(null, { status: 503 }),
    ]) {
      const fetcher = mockBank(broken);
      const rate = await loadRiskFreeRate(new AbortController().signal);
      expect(rate).toMatchObject({ value: 0.1365, provenance: { referenceDate: '2026-11-18' } });
      expect(fetcher.mock.calls.map(([url]) => url)).toEqual([
        cdiRateUrl,
        recentRateUrl(cdiRateUrl),
      ]);
    }
  });

  it('não repete a consulta quando a primeira funciona e falha quando as duas falham', async () => {
    vi.useFakeTimers({ now: new Date('2026-11-19T12:00:00Z'), toFake: ['Date'] });
    const fetcher = mockBank(() => Response.json(recent.slice(-1)));
    await loadRiskFreeRate(new AbortController().signal);
    expect(fetcher).toHaveBeenCalledTimes(1);
    mockBank(
      () => new Response(null, { status: 503 }),
      () => new Response(null, { status: 503 }),
    );
    await expect(loadRiskFreeRate(new AbortController().signal)).rejects.toThrow('Banco Central');
  });
});
