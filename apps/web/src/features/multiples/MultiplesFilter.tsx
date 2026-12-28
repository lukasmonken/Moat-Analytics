import { useId, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { adjustedDebtLabel } from '../../shared/analytics/debtNotes';
import { DownloadListImage } from '../../shared/export/DownloadListImage';
import { ExportWorkbookButton } from '../../shared/export/ExportWorkbookButton';
import type { WorkbookReport } from '../../shared/export/report';
import { companySheetPath } from '../../shared/navigation/companySheet';
import { privateHostEnabled } from '../../shared/privateHost';
import { Button, CopyButton, EmptyState, InfoNote, Input, Select, Table } from '../../shared/ui';
import { formatCompanyCount, formatDate } from '../screener/presentation';
import {
  activeRules,
  capitalRules,
  filterColumn,
  filterColumns,
  filterCompanies,
  filterImage,
  filterNotes,
  filterText,
  filterValue,
  readRules,
  ruleNumber,
  ruleText,
  shownKeys,
  writeRules,
  type FilterKey,
  type FilterRule,
} from './multiplesFilter';
import { sortMultiplesRows, type MultiplesRow, type MultiplesSort } from './multiplesRows';

const ruleParam = 'condicao';
const sectorParam = 'setor';
const capitalKeys = new Set<FilterKey>(['beta', 'costOfCapital', 'excessReturn']);
const withoutUse = new Set<FilterKey>([
  'operatingMargin',
  'leverage',
  'priceSales',
  'evEbitda',
  'evEbit',
  'evSales',
]);

const listText = new Intl.ListFormat('pt-BR');

function Rule({
  rule,
  onChange,
  onRemove,
}: {
  rule: FilterRule;
  onChange: (rule: FilterRule) => void;
  onRemove: () => void;
}) {
  const id = useId();
  const unit = filterColumn(rule.key).unit.trim();
  const invalid = rule.text.trim() !== '' && ruleNumber(rule.text) === null;
  return (
    <li className="multiples-rule">
      <Select
        id={`${id}-key`}
        label="Indicador"
        value={rule.key}
        onChange={(event) => onChange({ ...rule, key: event.currentTarget.value as FilterKey })}
      >
        {filterColumns.map(({ key, label }) => (
          <option key={key} value={key}>
            {label}
          </option>
        ))}
      </Select>
      <Select
        id={`${id}-bound`}
        label="Limite"
        value={rule.bound}
        onChange={(event) =>
          onChange({ ...rule, bound: event.currentTarget.value === 'min' ? 'min' : 'max' })
        }
      >
        <option value="min">No mínimo</option>
        <option value="max">No máximo</option>
      </Select>
      <Input
        id={`${id}-value`}
        label={['Valor', unit && `(${unit})`].filter(Boolean).join(' ')}
        inputMode="decimal"
        autoComplete="off"
        value={rule.text}
        aria-invalid={invalid}
        aria-describedby={invalid ? `${id}-error` : undefined}
        onChange={(event) => onChange({ ...rule, text: event.currentTarget.value })}
      />
      <Button
        variant="quiet"
        aria-label={`Remover a condição ${filterColumn(rule.key).label}`}
        onClick={onRemove}
      >
        Remover
      </Button>
      {invalid && (
        <p id={`${id}-error`} role="alert">
          Digite um número, como 15 ou 2,5.
        </p>
      )}
    </li>
  );
}

export function MultiplesFilter({
  rows,
  sectors,
  dates,
  accountsDate,
  capitalDate,
  tradeDate,
  priced,
  loadingPrice,
  report,
}: {
  rows: MultiplesRow[];
  sectors: string[];
  /** Data do pregão e das contas, em uma frase. */
  dates: string;
  /** Fim de período mais comum entre as empresas. */
  accountsDate: string | null;
  /** Pregão do custo do capital. Null sem o lote. */
  capitalDate: string | null;
  /** Pregão dos múltiplos. */
  tradeDate: string | null;
  priced: boolean;
  loadingPrice: boolean;
  report: (rows: MultiplesRow[], filters: (readonly [string, string])[]) => WorkbookReport;
}) {
  const [searchParams, setSearchParams] = useSearchParams();
  const [sort, setSort] = useState<MultiplesSort | null>(null);
  const rules = readRules(searchParams.getAll(ruleParam));
  const sector = sectors.find((name) => name === searchParams.get(sectorParam)) ?? '';
  const active = activeRules(rules);
  const keys = shownKeys(rules);
  const usesCapital = active.some(({ key }) => capitalKeys.has(key));
  const conditions = active.map(ruleText).join(', ');
  const allDates = [
    dates,
    ...(usesCapital && capitalDate
      ? [`Custo do capital com dados até ${formatDate(capitalDate)}.`]
      : []),
  ].join(' ');
  const { matches, unknown } = filterCompanies(rows, rules, sector);

  // A primeira condição define a ordem: o maior ROIC ou o menor P/L no topo.
  const [first] = active;
  const initial: MultiplesSort = first
    ? { column: first.key, direction: first.bound === 'min' ? 'descending' : 'ascending' }
    : { column: 'name', direction: 'ascending' };
  const order =
    sort && (sort.column === 'name' || keys.some((key) => key === sort.column)) ? sort : initial;
  const sorted = sortMultiplesRows(matches, order);

  // Em ordem alfabética não há posição. A imagem volta para a ordem da primeira condição.
  const imageOrder = order.column === 'name' ? initial : order;
  const imageKey = imageOrder.column === 'name' ? null : imageOrder.column;

  function query(next: FilterRule[], nextSector: string) {
    const params = new URLSearchParams({ visao: 'filtro' });
    for (const rule of writeRules(next)) params.append(ruleParam, rule);
    if (nextSector) params.set(sectorParam, nextSector);
    return params;
  }

  function save(next: FilterRule[], nextSector = sector) {
    setSearchParams(query(next, nextSector), { replace: true });
  }

  function header(column: MultiplesSort['column'], label: string) {
    const current = order.column === column;
    const ascending = order.direction === 'ascending';
    return (
      <th key={column} scope="col" aria-sort={current ? order.direction : undefined}>
        <button
          type="button"
          className="screener-sort"
          onClick={() =>
            setSort({ column, direction: current && ascending ? 'descending' : 'ascending' })
          }
        >
          {label}
          <span aria-hidden="true">{current ? (ascending ? '↑' : '↓') : '↕'}</span>
        </button>
      </th>
    );
  }

  const needsPrice = active.some(
    ({ key }) =>
      !capitalKeys.has(key) && !['returnRate', 'operatingMargin', 'leverage'].includes(key),
  );
  const withoutBanks = keys.filter((key) => withoutUse.has(key));
  const origins = [
    'CVM',
    ...((needsPrice && !privateHostEnabled) || usesCapital ? ['Yahoo Finance'] : []),
    ...(usesCapital ? ['Tesouro', 'Banco Central', 'Damodaran'] : []),
  ];
  const source = `Fonte: ${listText.format(origins)}. Cálculos do Moat Analytics.`;

  return (
    <>
      <p>
        A empresa precisa cumprir todas as condições. O exemplo é só um começo: troque os números,
        remova ou adicione condições. Condição sem número não conta. O endereço da página guarda a
        busca.
      </p>
      <p>
        <Link to={`/multiplos?${query(capitalRules, '')}`}>
          Ver quem rende mais do que o custo do capital
        </Link>
      </p>
      <ul className="multiples-rules" aria-label="Condições">
        {rules.map((rule, index) => (
          <Rule
            key={index}
            rule={rule}
            onChange={(next) => save(rules.map((entry, at) => (at === index ? next : entry)))}
            onRemove={() => save(rules.filter((_, at) => at !== index))}
          />
        ))}
      </ul>
      <div className="multiples-rules__actions">
        <Button
          onClick={() => {
            const free = filterColumns.find(({ key }) => !rules.some((rule) => rule.key === key));
            save([...rules, { key: free?.key ?? 'priceEarnings', bound: 'max', text: '' }]);
          }}
        >
          Adicionar condição
        </Button>
        <Select
          id="multiples-filter-sector"
          label="Setor"
          value={sector}
          onChange={(event) => save(rules, event.currentTarget.value)}
        >
          <option value="">Todos os setores</option>
          {sectors.map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </Select>
      </div>

      {needsPrice && !priced ? (
        <p role="status">
          {loadingPrice
            ? 'Carregando valores de mercado…'
            : 'Os preços do último pregão não estão disponíveis agora. Remova as condições de preço ou tente mais tarde.'}
        </p>
      ) : (
        <>
          <div className="multiples-filter__summary">
            <p role="status">
              <strong>{formatCompanyCount(matches.length, rows.length)}</strong>
              {active.length > 0 && ` com ${conditions}`}
              {conditions.endsWith('.') ? ' ' : '. '}
              {allDates}
            </p>
            {matches.length > 0 && (
              <div className="multiples-filter__actions">
                <CopyButton
                  key={`${searchParams} ${order.column} ${order.direction}`}
                  label="Copiar lista"
                  done="Lista copiada."
                  text={() =>
                    filterText(sorted, rules, {
                      sector,
                      accountsDate,
                      dates: allDates,
                      source,
                      url: `${window.location.href.split('#')[0]}#/multiplos?${query(rules, sector)}`,
                    })
                  }
                />
                <ExportWorkbookButton
                  filename="moat-filtro.xlsx"
                  build={() =>
                    report(sorted, [
                      ...active.map(
                        (rule, index) => [`Condição ${index + 1}`, ruleText(rule)] as const,
                      ),
                      ...(sector ? [['Setor filtrado', sector] as const] : []),
                    ])
                  }
                />
              </div>
            )}
          </div>
          {imageKey && matches.length > 0 && (
            <DownloadListImage
              count={matches.length}
              build={(size) =>
                filterImage(sortMultiplesRows(matches, imageOrder), rules, {
                  key: imageKey,
                  ascending: imageOrder.direction === 'ascending',
                  sector,
                  tradeDate: needsPrice ? tradeDate : null,
                  capitalDate: usesCapital ? capitalDate : null,
                  source,
                  size,
                })
              }
              filename={['filtro', filterColumn(imageKey).label, sector]}
            />
          )}
          {withoutBanks.length > 0 && (
            <p>
              Bancos e seguradoras ficam fora desta busca. Não se aplica a eles:{' '}
              {withoutBanks.map((key) => filterColumn(key).label).join(', ')}.
            </p>
          )}
          {matches.length === 0 ? (
            <EmptyState
              icon="search"
              title="Nenhuma empresa cumpre todas as condições"
              description="Afrouxe um limite ou remova uma condição."
            />
          ) : (
            <div
              className="screener-results__scroll multiples-results multiples-filter__results"
              role="region"
              aria-label="Tabela do filtro"
              tabIndex={0}
            >
              <Table aria-label="Empresas que cumprem as condições">
                <thead>
                  <tr>
                    {header('name', 'Companhia')}
                    {keys.map((key) => header(key, filterColumn(key).label))}
                  </tr>
                </thead>
                <tbody>
                  {sorted.map((row) => (
                    <tr key={row.name}>
                      <th scope="row">
                        <Link to={companySheetPath(row.name)}>{row.name}</Link>
                        <small>
                          {[
                            row.quote?.ticker,
                            row.company.sector,
                            ...filterNotes(row, accountsDate),
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </small>
                        {row.notice && (
                          <InfoNote
                            label={adjustedDebtLabel}
                            text={row.notice}
                            subject={row.name}
                          />
                        )}
                      </th>
                      {keys.map((key) => (
                        <td key={key}>{filterValue(row, key)}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </Table>
            </div>
          )}
          {unknown.length > 0 && (
            <details>
              <summary>Sem dado para conferir: {unknown.length}</summary>
              <ul className="multiples-filter__unknown">
                {unknown.map(({ name, reason }) => (
                  <li key={name}>
                    <Link to={companySheetPath(name)}>{name}</Link>
                    <br />
                    {reason}
                  </li>
                ))}
              </ul>
            </details>
          )}
        </>
      )}
    </>
  );
}
