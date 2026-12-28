import { describe, expect, it } from 'vitest';
import {
  exampleRules,
  filterCompanies,
  filterNotes,
  filterText,
  readRules,
  writeRules,
  type FilterRule,
} from '../apps/web/src/features/multiples/multiplesFilter';
import type { MultiplesRow } from '../apps/web/src/features/multiples/multiplesRows';
import type { Measure } from '../apps/web/src/shared/analytics/multiples';

const ok = (value: number): Measure => ({ status: 'ok', value, reason: null });
const gap = (status: 'notApplicable' | 'unavailable', reason: string): Measure => ({
  status,
  value: null,
  reason,
});

function row(name: string, measures: Partial<MultiplesRow['measures']>, extra = {}) {
  return {
    name,
    company: { sector: 'Bancos' },
    accounts: { filing: { referenceDate: '2026-09-30' } },
    marketCap: 5e9,
    quote: { ticker: 'AAAA3', closePriceBrl: 10 },
    notice: null,
    alerts: [],
    measures,
    ...extra,
  } as unknown as MultiplesRow;
}

const names = (rows: MultiplesRow[], rules: FilterRule[], sector = '') =>
  filterCompanies(rows, rules, sector).matches.map(({ name }) => name);

describe('filtro combinado', () => {
  it('exige todas as condições e inclui o limite como a tabela mostra', () => {
    const rows = [
      row('Passa', { returnRate: ok(0.2), priceEarnings: ok(8), leverage: ok(-0.5) }),
      row('No limite', { returnRate: ok(0.149996), priceEarnings: ok(10.004), leverage: ok(2) }),
      row('Quase', { returnRate: ok(0.1499), priceEarnings: ok(8), leverage: ok(1) }),
      row('Cara', { returnRate: ok(0.2), priceEarnings: ok(10.01), leverage: ok(1) }),
    ];
    expect(names(rows, exampleRules)).toEqual(['Passa', 'No limite']);
  });

  it('separa o dado ausente do múltiplo que não se aplica', () => {
    const rows = [
      row('Prejuízo', {
        returnRate: ok(0.2),
        priceEarnings: gap('notApplicable', 'Lucro negativo.'),
        leverage: ok(1),
      }),
      row('Sem EBITDA', {
        returnRate: ok(0.2),
        priceEarnings: ok(5),
        leverage: gap('unavailable', 'Sem depreciação.'),
      }),
      row('Sem EBITDA e cara', {
        returnRate: ok(0.2),
        priceEarnings: ok(50),
        leverage: gap('unavailable', 'Sem depreciação.'),
      }),
    ];
    expect(filterCompanies(rows, exampleRules, '')).toEqual({
      matches: [],
      unknown: [{ name: 'Sem EBITDA', reason: 'Dívida líquida/EBITDA: Sem depreciação.' }],
    });
  });

  it('lê o valor de mercado em bilhões, filtra o setor e ignora condição sem número', () => {
    const rows = [
      row('Grande', {}),
      row('Pequena', {}, { marketCap: 4.9e9 }),
      row('Outro setor', {}, { company: { sector: 'Educação' } }),
      row('Sem preço', {}, { marketCap: null }),
    ];
    const rules: FilterRule[] = [
      { key: 'marketCap', bound: 'min', text: '5,' },
      { key: 'priceEarnings', bound: 'max', text: '' },
      { key: 'leverage', bound: 'max', text: 'abc' },
    ];
    expect(names(rows, rules, 'Bancos')).toEqual(['Grande']);
    expect(filterCompanies(rows, rules, '').unknown).toEqual([
      { name: 'Sem preço', reason: 'Valor de mercado: Valor de mercado indisponível.' },
    ]);
  });

  it('guarda as condições no endereço e descarta as desconhecidas', () => {
    const rules: FilterRule[] = [
      { key: 'evEbit', bound: 'max', text: '7,5' },
      { key: 'dividendYield', bound: 'min', text: '' },
    ];
    expect(readRules(writeRules(rules))).toEqual(rules);
    expect(readRules([])).toEqual(exampleRules);
    expect(readRules(writeRules([]))).toEqual([]);
    expect(readRules(['toString:min:1', 'priceEarnings:igual:3', 'leverage:max:2'])).toEqual([
      { key: 'leverage', bound: 'max', text: '2' },
    ]);
  });

  it('copia as condições, os números, as ressalvas e as datas', () => {
    const company = row(
      'EMPRESA A',
      { returnRate: ok(0.2) },
      {
        notice: 'Texto longo.',
        accounts: { filing: { referenceDate: '2025-12-31' } },
        alerts: [{ short: 'Lucro atípico', text: '' }],
      },
    );
    expect(filterNotes(company, '2026-09-30')).toEqual(['Contas até 31/12/2025', 'Lucro atípico']);
    expect(filterNotes(company, '2025-12-31')).toEqual(['Lucro atípico']);
    expect(
      filterText([company], [{ key: 'returnRate', bound: 'min', text: '12.5' }], {
        sector: 'Bancos',
        accountsDate: '2026-09-30',
        dates: 'Pregão de 23/12/2026.',
        source: 'Fonte: CVM.',
        url: 'https://exemplo/',
      }),
    ).toBe(
      [
        'Empresas que cumprem todas as condições',
        '- ROIC ou ROE no mínimo 12,5%',
        '- Setor: Bancos',
        '',
        'EMPRESA A (AAAA3): ROIC ou ROE 20,00% [Dívida ajustada; Contas até 31/12/2025; Lucro atípico]',
        '',
        '1 empresa. Pregão de 23/12/2026.',
        'Fonte: CVM.',
        'https://exemplo/',
      ].join('\n'),
    );
  });
});
