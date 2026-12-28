import units from '../../../../../data/reference/beta-units.json';
import aliases from '../../../../../data/reference/company-aliases.json';
import tickers from '../../../../../data/reference/market-tickers.json';

// Nome e busca passam pela mesma regra: "Banco do Brasil" acha BCO BRASIL e "Smart Fit", SMARTFIT.
function searchWords(text: string) {
  return text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLocaleLowerCase('pt-BR')
    .replace(/(\w\w)\s*&/g, '$1 ')
    .replace(/\bbco\b/g, 'banco')
    .replace(/\s+(?:d[aeo]s?|e)\b/g, ' ')
    .split(/[^\p{L}\p{N}&]+/u)
    .filter(Boolean);
}

export const normalizeSearch = (text: string) => searchWords(text).join('');

/**
 * O trecho vale no começo de uma palavra, seguindo pelas próximas, ou dentro de uma só. Assim
 * "assai" não acha "INTELBRAS S.A. IND".
 */
function hasText(words: readonly string[], query: string) {
  const joined = words.join('');
  let start = 0;
  return words.some((word) => {
    const found = joined.startsWith(query, start) || word.includes(query);
    start += word.length;
    return found;
  });
}

/** Letras que soam igual, para achar WEG com "veg" e PETROBRAS com "petrobraz". */
function soundKey(key: string) {
  return key
    .replace(/ph/g, 'f')
    .replace(/w/g, 'v')
    .replace(/y/g, 'i')
    .replace(/k/g, 'c')
    .replace(/z/g, 's')
    .replace(/(.)\1+/g, '$1');
}

const unitByName: Partial<Record<string, string>> = units.units;
const aliasesByName: Partial<Record<string, string[]>> = aliases.aliases;
const codesByName = new Map(
  tickers.companies.map(({ name, common, preferred, unit }) => {
    const unitCode = unitByName[name] ?? unit?.ticker;
    return [name, [...(unitCode ? [unitCode] : []), ...common, ...preferred]];
  }),
);

/** Códigos da empresa na B3. A unit vem primeiro porque negocia mais. */
export const companyCodes = (name: string): string[] => codesByName.get(name) ?? [];

interface Entry {
  name: string;
  /** Palavras do nome oficial e, depois, dos nomes conhecidos. */
  keys: string[][];
  /** As mesmas palavras, pelo som. */
  sounds: string[][];
  codes: string[];
}

const entries = new Map<string, Entry>();

function entryOf(name: string) {
  let entry = entries.get(name);
  if (!entry) {
    const keys = [name, ...(aliasesByName[name] ?? [])].map(searchWords);
    entry = {
      name,
      keys,
      sounds: keys.map((words) => words.map(soundKey)),
      codes: companyCodes(name).map(normalizeSearch),
    };
    entries.set(name, entry);
  }
  return entry;
}

/**
 * Empresas que atendem à busca. O nome ou código exato traz uma só. Sem nenhum resultado direto,
 * aceita as palavras em outra ordem e, por último, a grafia pelo som.
 */
export function matchCompanies(names: readonly string[], text: string): Set<string> {
  const query = normalizeSearch(text);
  if (!query) return new Set(names);
  const list = names.map(entryOf);
  const words = searchWords(text);
  const byWords = words.length > 1 && words.every((word) => word.length > 1);
  const sound = soundKey(query);
  const rules: ((entry: Entry) => boolean)[] = [
    ({ keys, codes }) => keys[0]?.join('') === query || codes.includes(query),
    ({ keys, codes }) =>
      keys.some((key) => hasText(key, query)) || codes.some((code) => code.startsWith(query)),
    ({ keys }) => byWords && keys.some((key) => words.every((word) => hasText(key, word))),
    ({ sounds }) => sound.length > 1 && sounds.some((key) => hasText(key, sound)),
    ({ sounds }) =>
      byWords && sounds.some((key) => words.every((word) => hasText(key, soundKey(word)))),
  ];
  for (const rule of rules) {
    const found = list.filter(rule);
    if (found.length > 0) return new Set(found.map(({ name }) => name));
  }
  return new Set();
}

/** Sugestões na ordem mais provável: primeiro o que começa com o texto digitado. */
export function suggestCompanies(names: readonly string[], text: string): string[] {
  const query = normalizeSearch(text);
  if (!query) return [];
  const sound = soundKey(query);
  const place = (name: string) => {
    const { keys, sounds, codes } = entryOf(name);
    if (keys.some((key) => key.join('').startsWith(query))) return 0;
    if (codes.some((code) => code.startsWith(query))) return 1;
    return sounds.some((key) => key.join('').startsWith(sound)) ? 2 : 3;
  };
  return [...matchCompanies(names, text)].sort(
    (left, right) => place(left) - place(right) || left.localeCompare(right, 'pt-BR'),
  );
}
