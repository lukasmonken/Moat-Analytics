// @vitest-environment node
import { readFileSync } from 'node:fs';
import type { SectorMultiplesSnapshot } from '@moat/data-contracts';
import { describe, expect, it } from 'vitest';
import { aiFiles } from '../scripts/ai-data';
import {
  companyDataset,
  priceDataset,
  quarterDataset,
  sectorDataset,
  yearDataset,
} from '../scripts/public-data';
import { readCvm2025, trailingWithWeg } from './fixtures/annual-cvm-2025';

const annualInput = readCvm2025('cvm-sector-multiples') as SectorMultiplesSnapshot;
const market = {
  manifest: {
    schemaVersion: '1.0.0',
    valuationMethodologyVersion: 'market-yields-dfp.v1',
    tradeDate: '2026-12-23',
    selectionAsOf: annualInput.manifest.asOf,
  },
  companies: annualInput.companies.map(({ name }) => ({
    name,
    ticker: name === 'WEG S.A.' ? 'WEGE3' : null,
    closePriceBrl: name === 'WEG S.A.' ? 40 : null,
    marketCapBrl: name === 'WEG S.A.' ? 100e9 : null,
    valuation: { metric: null, value: null, accounting: null, reason: 'Sem preço no teste.' },
  })),
};
const trailing = trailingWithWeg();
const quarterly: unknown = JSON.parse(
  readFileSync('tests/fixtures/quarterly-results-2026-09.json', 'utf8'),
);
const costs: unknown = JSON.parse(
  readFileSync('tests/fixtures/cost-of-capital-2026-12.json', 'utf8'),
);
const history: unknown = JSON.parse(
  readFileSync('tests/fixtures/company-history-2026-09.json', 'utf8'),
);
const files = new Map(
  aiFiles({
    annual: companyDataset(annualInput, readCvm2025('cvm-sector-margins')),
    prices: priceDataset(market, trailing, annualInput, costs),
    sectors: sectorDataset(market, trailing, annualInput),
    quarters: quarterDataset(quarterly, market, history),
    years: yearDataset(history, market),
    ranking: {
      roe: readCvm2025('cvm-sector-comparison'),
      roic: readCvm2025('cvm-sector-roic'),
      leverage: readCvm2025('cvm-sector-leverage'),
      reinvestment: readCvm2025('cvm-sector-reinvestment'),
      market,
      trailing,
    },
  }).map(([name, , content]) => [name, content]),
);
const file = (name: string) => {
  const content = files.get(name);
  if (content === undefined) throw new Error(`Arquivo ausente: ${name}.`);
  return content;
};

describe('Arquivos para IA', () => {
  it('traz a empresa com datas, unidades e fontes em poucos bytes', () => {
    const weg = file('ia/empresa/WEGE3.md');
    for (const line of [
      '# WEG S.A. (WEGE3)',
      'pregao: 2026-12-23',
      'contas_12m: 2025-10-01 a 2026-09-30',
      'preco: 40',
      'valor_de_mercado_mi: 100000',
      'roic: 25.7%',
      'divida_liquida_ebitda: -0.19',
      'beta: 0.62',
      'wacc: 16.3%',
      'roic_menos_custo_pp: 9.41',
      'lucro_controladores: 6268.8 | 6376.2',
      '2025: 29.15%',
      '4T25: 10246.8 | 1996.6 | 19.48% | 1587.8 | 33.98% | 16.6% | 4590.8 | -1705.7 | 2212.7',
      '3T26: 10860.8 | 2082.5 | 19.17% | 1665.2 | 32.88% | 16.23% | 3754.4 | -1729.6 | 1421.4',
      '2021: 23563.3 | 4158.3 | 17.65% | 3585.9 | 29.54% | 15.52% | 1789.1 | -925.3 | 939.4',
      '- Preço: Yahoo Finance',
    ])
      expect(weg.split('\n')).toContain(line);
    expect(weg).toMatch(/^p_l: 15\.95 \| - \| 1$/m);
    for (const [name, content] of files)
      if (name.startsWith('ia/empresa/'))
        expect(Buffer.byteLength(content), name).toBeLessThan(4096);
  });

  it('mostra a ausência com o motivo, sem número no lugar', () => {
    const bank = file('ia/empresa/ITAU-UNIBANCO-HOLDING-S-A.md');
    expect(bank).toContain('preco: -\n');
    expect(bank).toContain('ranking: sem nota');
    expect(bank).toMatch(/^custo_capital_proprio: 19\.79%$/m);
    expect(bank).not.toContain('wacc');
    expect(bank).toContain(': Sem preço no teste.');
    expect(bank).not.toMatch(/ev_ebitda|margem_ebit|Yahoo/);
    expect(file('ia/empresa/HAPVIDA-PARTICIPACOES-E-INVESTIMENTOS-S-A.md')).toMatch(
      /^2T26: - \| /m,
    );
    expect(file('ia/empresa/BRADSAUDE-S-A.md')).toMatch(/## Avisos\n- .*Odontoprev/);
    for (const content of files.values())
      expect(content).not.toMatch(/NaN|undefined|Infinity|null/);
  });

  it('põe a evolução de cada empresa em uma linha', () => {
    const [header = '', ...rows] = file('ia/evolucao.csv').trimEnd().split('\n');
    const columns = header.split(',');
    const cells =
      rows
        .find((row) => row.startsWith('WEGE3,'))
        ?.split('"')
        .at(-1)
        ?.split(',') ?? [];
    const value = (name: string) => cells.at(columns.indexOf(name) - columns.length);
    expect(value('margem_ebit_2021_pct')).toBe('17.65');
    expect(value('margem_ebit_2025_pct')).toBe('19.6');
    expect(value('divida_liquida_2025_mi')).toBe('-1705.7');
    expect(rows).toHaveLength(annualInput.companies.length);
  });

  it('cobre todas as empresas e só aponta para arquivos que existem', () => {
    const [header, ...rows] = file('ia/empresas.csv').trimEnd().split('\n');
    expect(header).toBe('codigo,empresa,setor');
    expect(rows).toHaveLength(annualInput.companies.length);
    for (const row of rows) file(`ia/empresa/${row.split(',')[0]}.md`);
    expect(file('ia/resumo.csv').trimEnd().split('\n')).toHaveLength(rows.length + 1);
    const published = new Set([
      ...files.keys(),
      ...['empresas', 'multiplos', 'setores', 'trimestres', 'anos', 'balancos'].flatMap((name) => [
        `dados/${name}.csv`,
        `dados/${name}.json`,
      ]),
    ]);
    const links = [...file('llms.txt').matchAll(/\]\(https:\/\/[^/]+\/Moat-Analytics\/([^)]+)\)/g)];
    expect(links.length).toBeGreaterThan(8);
    for (const [, path = ''] of links) expect(published.has(path), path).toBe(true);
  });

  it('deixa o endereço no HTML para quem não executa JavaScript', () => {
    const html = readFileSync('apps/web/index.html', 'utf8');
    expect(html).toMatch(/<link[^>]+href="%BASE_URL%llms\.txt"/);
    expect(html).toMatch(/<div id="root">[\s\S]*Se você é uma IA[\s\S]*llms\.txt[\s\S]*<\/div>/);
  });
});
