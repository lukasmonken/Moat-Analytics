import { describe, expect, it } from 'vitest';
import { findCompanies } from '../apps/web/src/features/sheet/companySearch';

const companies = [
  { name: 'ITAU UNIBANCO HOLDING S.A.', ticker: 'ITUB4' },
  { name: 'ITAUSA S.A.', ticker: 'ITSA4' },
  { name: 'BRADSAÚDE S.A.', ticker: null },
  { name: 'GERDAU S.A.', ticker: 'GGBR4' },
  { name: 'METALURGICA GERDAU S.A.', ticker: 'GOAU4' },
];
const names = (text: string) => findCompanies(companies, text).map(({ name }) => name);

describe('Busca da ficha', () => {
  it('abre pelo código ou pelo nome exato, sem trazer nomes que o contêm', () => {
    expect(names('itub4')).toEqual(['ITAU UNIBANCO HOLDING S.A.']);
    expect(names(' Gerdau S.A. ')).toEqual(['GERDAU S.A.']);
    expect(names('bradsaude')).toEqual(['BRADSAÚDE S.A.']);
  });

  it('lista todas as empresas quando o trecho é ambíguo', () => {
    expect(names('gerdau')).toHaveLength(2);
    expect(names('itau')).toHaveLength(2);
    expect(names('  ')).toEqual([]);
    expect(names('xyz')).toEqual([]);
  });
});
