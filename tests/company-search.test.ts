import { parseCompanyDirectory } from '@moat/data-contracts';
import { describe, expect, it } from 'vitest';
import { normalizeSearch } from '../apps/web/src/features/screener/presentation';
import { readCvm2025 } from './fixtures/annual-cvm-2025';

const { companies } = parseCompanyDirectory(readCvm2025('cvm-company-selection'));

function find(query: string) {
  const key = normalizeSearch(query);
  return companies.filter((name) => normalizeSearch(name).includes(key));
}

describe('Busca de companhias', () => {
  it.each([
    ['Banco do Brasil', 'BCO BRASIL S.A.'],
    ['bco brasil', 'BCO BRASIL S.A.'],
    ['Smart Fit', 'SMARTFIT ESCOLA DE GINÁSTICA E DANÇA S.A.'],
    ['C&A', 'C&A MODAS S.A.'],
    ['BANCO BMG', 'BANCO BMG S/A'],
  ])('encontra só a companhia certa com "%s"', (query, name) => {
    expect(find(query)).toEqual([name]);
  });

  it.each([
    ['rede dor', "REDE D'OR SÃO LUIZ S.A."],
    ['M Dias Branco', 'M.DIAS BRANCO S.A. IND COM DE ALIMENTOS'],
    ['banco do estado', 'BANCO DO ESTADO DO RIO GRANDE DO SUL SA'],
    ['itau unibanco', 'ITAU UNIBANCO HOLDING S.A.'],
    ['Weg S.A.', 'WEG S.A.'],
  ])('ignora espaço, acento e pontuação em "%s"', (query, name) => {
    expect(find(query)).toContain(name);
  });

  it('mantém todos os nomes localizáveis pelo próprio nome', () => {
    for (const name of companies) expect(find(name)).toContain(name);
  });
});
