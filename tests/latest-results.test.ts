// @vitest-environment node
import { readFileSync } from 'node:fs';
import {
  parseLatestResults,
  parseQuarterlyResults,
  parseSectorMultiples,
  parseTrailingAccounts,
  type LatestResultsSnapshot,
} from '@moat/data-contracts';
import { describe, expect, it } from 'vitest';
import {
  filingsText,
  measureText,
  quarterText,
  rowNotes,
  selectRows,
  type Filters,
} from '../apps/web/src/features/filings/filings';
import { currentMeasures } from '../apps/web/src/features/multiples/currentMeasures';
import { latestRows } from '../apps/web/src/shared/analytics/latestRows';
import { datasetCsv, latestDataset } from '../scripts/public-data';

const read = (path: string): unknown => JSON.parse(readFileSync(path, 'utf8'));
const fixture = () => read('tests/fixtures/latest-results-2026-09.json') as LatestResultsSnapshot;
const quarterly = read('tests/fixtures/quarterly-results-2026-09.json');
const rows = (snapshot = fixture()) =>
  latestRows(parseLatestResults(snapshot).companies, parseQuarterlyResults(quarterly).companies);
const rowOf = (name: string, snapshot = fixture()) => {
  const row = rows(snapshot).find((entry) => entry.name.startsWith(name));
  if (!row) throw new Error(`Empresa ausente: ${name}.`);
  return row;
};
const plain = (value: unknown) => JSON.stringify(value).replace(/[\u00a0\u202f]/g, ' ');
const all: Filters = { search: '', metric: '', days: '', order: 'recent' };

describe('Últimos balanços', () => {
  it('publica os mesmos lucro, ROIC, ROE e dívida de 12 meses das outras páginas', () => {
    const latest = parseLatestResults(read('data/public/cvm-latest-results.json'));
    const trailing = parseTrailingAccounts(read('data/public/cvm-trailing-accounts.json'));
    const annual = parseSectorMultiples(read('data/public/cvm-sector-multiples.json'));
    const accounts = new Map(trailing.companies.map((entry) => [entry.name, entry]));
    let compared = 0;
    for (const { name, current } of latest.companies) {
      const other = accounts.get(name);
      const company = annual.companies.find((entry) => entry.name === name);
      // A DFP nova aparece antes aqui, e as coletas podem ter datas de corte diferentes.
      if (!current || !other || !company || other.filing?.filingUrl !== current.filingUrl) continue;
      const { returnRate, leverage } = currentMeasures(company, other);
      expect(current.netIncomeBrl, name).toBe(other.netIncomeBrl);
      for (const [mine, theirs] of [
        [current.returnRate, returnRate.value],
        [current.leverage, leverage.value],
      ] as const) {
        if (theirs === null) expect(mine, name).toBeNull();
        else expect(mine, name).toBeCloseTo(theirs, 9);
      }
      compared += 1;
    }
    expect(latest.companies.map(({ name }) => name)).toEqual(
      annual.companies.map(({ name }) => name),
    );
    // Durante a entrega das DFPs, poucas empresas têm o mesmo formulário nos dois lotes.
    expect(compared).toBeGreaterThan(0);
  });

  it('recusa balanço fora de ordem, sem motivo de lacuna ou recebido depois do corte', () => {
    const change = (edit: (company: LatestResultsSnapshot['companies'][number]) => void) => {
      const snapshot = fixture();
      const company = snapshot.companies.find(({ name }) => name === 'WEG S.A.');
      if (!company) throw new Error('WEG ausente.');
      edit(company);
      return () => parseLatestResults(snapshot);
    };
    expect(change(() => undefined)).not.toThrow();
    for (const edit of [
      (company: LatestResultsSnapshot['companies'][number]) => {
        company.previous = company.current;
      },
      (company: LatestResultsSnapshot['companies'][number]) => {
        if (company.current) company.current.leverage = null;
      },
      (company: LatestResultsSnapshot['companies'][number]) => {
        if (company.current) company.current.receivedAt = '2027-01-01';
      },
      (company: LatestResultsSnapshot['companies'][number]) => {
        company.current = null;
      },
    ])
      expect(change(edit)).toThrow('Lote dos últimos balanços inválido.');
  });

  it('compara o trimestre com o ano anterior e os 12 meses com o balanço anterior', () => {
    const weg = rowOf('WEG');
    expect([weg.label, weg.previousLabel]).toEqual(['3T26', '2T26']);
    expect(plain(quarterText(weg))).toContain('"before":"3T25: R$ 1,65 bi","change":"+0,9%"');
    expect(plain(measureText(weg, 'netIncomeBrl'))).toContain(
      '"after":"R$ 6,27 bi","before":"2T26: R$ 6,25 bi","change":"+0,2%"',
    );
    expect(measureText(weg, 'returnRate')).toMatchObject({
      after: '25,70%',
      before: '2T26: 27,05%',
      change: '-1,34 p.p.',
    });
    expect(measureText(weg, 'leverage')).toMatchObject({
      after: '-0,19×',
      before: '2T26: -0,30×',
      change: '+0,11×',
    });
    expect(measureText(rowOf('ITAU'), 'leverage').after).toBe('Não se aplica');
  });

  it('não calcula variação com prejuízo nem com ano reapresentado', () => {
    const snapshot = fixture();
    const weg = snapshot.companies.find(({ name }) => name === 'WEG S.A.');
    if (!weg?.current || !weg.previous) throw new Error('WEG ausente.');
    weg.previous.netIncomeBrl = -1_000_000;
    weg.current.restated = true;
    const row = rowOf('WEG', snapshot);
    expect(row.measures.netIncomeBrl).toMatchObject({ before: -1_000_000, change: null });
    expect(row.quarter).toMatchObject({ before: null, change: null });
    expect(row.quarter.after).toBeGreaterThan(0);
    expect(rowNotes(row)).toEqual(['A empresa mudou os números do ano anterior']);
  });

  it('ordena, conta os dias até a data de corte e põe quem não tem comparação no fim', () => {
    const list = rows();
    const dates = list.map(({ current }) => current.firstReceivedAt);
    expect(dates).toEqual([...dates].sort().reverse());
    expect(
      selectRows(list, { ...all, metric: 'ROE' }, '2026-12-23').map(({ name }) => name),
    ).toEqual(['ITAU UNIBANCO HOLDING S.A.']);
    expect(selectRows(list, { ...all, days: '7' }, '2026-12-23')).toEqual([]);
    expect(
      selectRows(list, { ...all, days: '7' }, '2026-11-10').every(
        ({ current }) => current.firstReceivedAt >= '2026-11-03',
      ),
    ).toBe(true);
    for (const [order, sign] of [
      ['leverageUp', -1],
      ['leverageDown', 1],
    ] as const) {
      const changes = selectRows(list, { ...all, order }, '2026-12-23').map(
        ({ measures }) => measures.leverage.change,
      );
      const known = changes.filter((value) => value !== null);
      expect(known).toEqual([...known].sort((a, b) => sign * (a - b)));
      expect(changes.slice(known.length).every((value) => value === null)).toBe(true);
    }
  });

  it('copia antes e depois, a data de entrega e a reapresentação', () => {
    const text = filingsText([rowOf('B3'), rowOf('ITAU')], '2026-12-23', 'https://exemplo/');
    expect(text).toContain('Balanços entregues à CVM, com dados até 23/12/2026');
    expect(text).toContain('B3 S.A. - BRASIL, BOLSA, BALCÃO: 3T26, entregue em 12/11/2026');
    expect(text).toContain('- ROIC de 12 meses: 14,85% (2T26: 14,63%, +0,21 p.p.)');
    expect(text).toContain('- Reapresentado em 12/11/2026');
    // Sem a série trimestral da empresa, o campo fica ausente e o resto continua.
    expect(text).toContain('- Lucro do trimestre: Indisponível');
    expect(text.split('ITAU UNIBANCO')[1]).not.toContain('Dívida líquida');
  });

  it('publica uma linha por empresa em arquivo, com os motivos', () => {
    const market = {
      manifest: {
        schemaVersion: '1.0.0',
        valuationMethodologyVersion: 'market-yields-dfp.v1',
        tradeDate: '2026-12-23',
        selectionAsOf: fixture().manifest.asOf,
      },
      companies: [
        {
          name: 'WEG S.A.',
          ticker: 'WEGE3',
          closePriceBrl: 40,
          marketCapBrl: 1e11,
          valuation: { metric: null, value: null, accounting: null, reason: 'Sem preço no teste.' },
        },
      ],
    };
    const dataset = latestDataset(fixture(), quarterly, market);
    const weg = dataset.empresas.find(({ empresa }) => empresa === 'WEG S.A.');
    expect(weg).toMatchObject({
      codigo: 'WEGE3',
      entregue_em: '2026-10-21',
      trimestre: '3T26',
      trimestre_anterior: '2T26',
      lucro_12m: 6_268_804_000,
      lucro_12m_antes: 6_254_051_000,
      reapresentado_em: null,
      lacunas: {},
    });
    expect(Object.keys(weg ?? {})).toEqual(Object.keys(dataset.campos));
    expect(Object.keys(dataset.sem_balanco)).toEqual(['BRADSAÚDE S.A.']);
    expect(datasetCsv(dataset).split('\n')).toHaveLength(dataset.empresas.length + 2);
  });
});
