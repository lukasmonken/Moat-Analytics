import { parseCompanyDirectory } from '@moat/data-contracts';
import { describe, expect, it } from 'vitest';
import {
  companyCodes,
  matchCompanies,
  suggestCompanies,
} from '../apps/web/src/shared/search/companySearch';
import aliases from '../data/reference/company-aliases.json';
import units from '../data/reference/beta-units.json';
import { readCvm2025 } from './fixtures/annual-cvm-2025';

const { companies } = parseCompanyDirectory(readCvm2025('cvm-company-selection'));

const find = (query: string) => [...matchCompanies(companies, query)];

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

  it('abre pelo código ou pelo nome exato, sem trazer nomes que o contêm', () => {
    expect(find('itub4')).toEqual(['ITAU UNIBANCO HOLDING S.A.']);
    expect(find(' Gerdau S.A. ')).toEqual(['GERDAU S.A.']);
    expect(find('bradsaude')).toEqual(['BRADSAÚDE S.A.']);
  });

  it('lista todas as empresas quando o trecho é ambíguo', () => {
    expect(suggestCompanies(companies, 'gerdau')).toEqual([
      'GERDAU S.A.',
      'METALURGICA GERDAU S.A.',
    ]);
    expect(find('itau')).toHaveLength(2);
    expect(suggestCompanies(companies, '  ')).toEqual([]);
    expect(find('')).toHaveLength(companies.length);
    expect(find('xyz')).toEqual([]);
  });

  it('acha cada empresa por qualquer um dos seus códigos', () => {
    for (const name of companies) {
      expect(companyCodes(name).length, name).toBeGreaterThan(0);
      for (const code of companyCodes(name)) expect(find(code), code).toEqual([name]);
    }
    expect(companyCodes('BCO BTG PACTUAL S.A.')).toEqual(['BPAC11', 'BPAC3', 'BPAC5']);
    for (const name of Object.keys(units.units)) expect(companies).toContain(name);
  });

  it('acha pelo nome conhecido', () => {
    for (const [name, known] of Object.entries(aliases.aliases)) {
      expect(companies).toContain(name);
      for (const alias of known) expect(suggestCompanies(companies, alias), alias).toContain(name);
    }
    expect(suggestCompanies(companies, 'vivo')).toEqual(['TELEFÔNICA BRASIL S.A']);
    expect(suggestCompanies(companies, 'csn')).toHaveLength(2);
    // O trecho não junta o fim de uma palavra com o começo de outra: "INTELBRAS S.A. IND".
    expect(find('assai')).toEqual(['SENDAS DISTRIBUIDORA S.A.']);
    expect(find('petrobras')).toEqual(['PETROLEO BRASILEIRO S.A. PETROBRAS']);
  });

  it.each([
    ['veg', 'WEG S.A.'],
    ['we', 'WEG S.A.'],
    ['banco itau', 'ITAU UNIBANCO HOLDING S.A.'],
    ['petrobraz', 'PETROLEO BRASILEIRO S.A. PETROBRAS'],
    ['localisa', 'LOCALIZA RENT A CAR S.A.'],
    ['cirela', 'CYRELA BRAZIL REALTY S.A.EMPREEND E PART'],
  ])('sugere primeiro a empresa certa para "%s"', (query, name) => {
    expect(suggestCompanies(companies, query)[0]).toBe(name);
  });
});
