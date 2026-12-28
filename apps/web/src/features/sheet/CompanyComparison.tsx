import { Fragment, useState } from 'react';
import { Link } from 'react-router-dom';
import { DownloadImageButton } from '../../shared/export/DownloadChartButton';
import { chartFilename, downloadTableImage, maxImageRows } from '../../shared/export/chartImage';
import { companySheetPath } from '../../shared/navigation/companySheet';
import { privateHostEnabled } from '../../shared/privateHost';
import { Button, CopyButton, Panel, Table } from '../../shared/ui';
import { AnnualReturns } from '../company/AnnualReturns';
import { formatDate } from '../screener/presentation';
import { growthReading } from '../valuation/impliedGrowth';
import { ComparisonEvolution } from './ComparisonEvolution';
import {
  comparisonGroups,
  comparisonImage,
  comparisonNotices,
  comparisonText,
  defaultImageLines,
  inImage,
  isMixed,
  shortName,
  type ComparedCompany,
  type ComparisonContext,
} from './companyComparison';

const source = `Fonte: CVM${privateHostEnabled ? '' : ' e Yahoo Finance'}. Cálculos do Moat Analytics.`;

/** Duas ou três empresas com os números da ficha lado a lado. */
export function CompanyComparison({
  companies,
  context,
  tradeDate,
  loadingPrice,
  onRemove,
}: {
  companies: ComparedCompany[];
  context: ComparisonContext;
  tradeDate: string | null;
  loadingPrice: boolean;
  onRemove: (name: string) => void;
}) {
  const [selected, setSelected] = useState<ReadonlySet<string>>(() => new Set(defaultImageLines));
  const [slots, setSlots] = useState<(string | null)[]>([]);
  const { years } = context.ranks;
  // A cor acompanha a empresa: tirar uma não repinta as outras.
  const names = companies.map(({ row }) => row.name);
  const kept = [0, 1, 2].map((slot) => names.find((name) => name === slots[slot]) ?? null);
  for (const name of names) if (!kept.includes(name)) kept[kept.indexOf(null)] = name;
  if (kept.some((name, slot) => name !== (slots[slot] ?? null))) setSlots(kept);
  const colors = names.map((name) => kept.indexOf(name));
  const groups = comparisonGroups(companies, context);
  const notices = comparisonNotices(companies, years.at(-1));
  const title = companies.map(shortName).join(' x ');
  // Linhas escolhidas que esta comparação não tem, como dívida entre dois bancos, não contam.
  const chosen = groups.flatMap(({ lines }) => lines.filter(({ key }) => selected.has(key))).length;
  const full = chosen >= maxImageRows;

  function toggle(key: string) {
    const next = new Set(selected);
    if (!next.delete(key)) next.add(key);
    setSelected(next);
  }

  return (
    <>
      <Panel className="company-sheet" aria-labelledby="company-comparison-title">
        <div className="company-sheet__header">
          <div>
            <h2 id="company-comparison-title">{title}</h2>
            <p>
              {loadingPrice
                ? 'Carregando o preço…'
                : tradeDate
                  ? `Preços do pregão de ${formatDate(tradeDate)}.`
                  : 'Sem preço do último pregão.'}{' '}
              Os números são os mesmos da ficha de cada empresa.
            </p>
          </div>
          <div className="company-sheet__actions">
            <CopyButton
              label="Copiar comparação"
              done="Comparação copiada."
              disabled={loadingPrice}
              text={() =>
                comparisonText(companies, groups, notices, {
                  tradeDate,
                  source,
                  url: window.location.href,
                })
              }
            />
            <DownloadImageButton
              label="Baixar imagem para vídeo"
              subject={title}
              disabled={loadingPrice || chosen === 0}
              download={() =>
                downloadTableImage(
                  comparisonImage(companies, groups, selected, { tradeDate, source }),
                  chartFilename(...companies.map(shortName), tradeDate ?? `${years.at(-1)}`),
                )
              }
            />
          </div>
        </div>
        {notices.map(({ subject, text }) => (
          <p className="ui-notice" key={`${subject}${text}`}>
            {subject && <strong>{subject}: </strong>}
            {text}
          </p>
        ))}
        <p role="status">
          Marque até {maxImageRows} linhas para a imagem. Marcadas: {chosen}.
        </p>
        <div
          className="company-comparison__scroll"
          role="region"
          aria-label="Números lado a lado"
          tabIndex={0}
        >
          <Table aria-label={`Comparação: ${title}`} className="company-comparison__table">
            <thead>
              <tr>
                <th scope="col">Na imagem</th>
                <th scope="col">Indicador</th>
                {companies.map((entry) => (
                  <th scope="col" key={entry.row.name}>
                    {shortName(entry)}
                    <small>
                      <Link to={companySheetPath(entry.row.name)}>{entry.row.name}</Link>
                    </small>
                    <Button
                      variant="quiet"
                      aria-label={`Remover ${entry.row.name}`}
                      onClick={() => onRemove(entry.row.name)}
                    >
                      Remover
                    </Button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {groups.map((group) => (
                <Fragment key={group.title}>
                  <tr>
                    <th scope="colgroup" colSpan={companies.length + 2}>
                      {group.title}
                    </th>
                  </tr>
                  {group.lines.map((line) => {
                    const checked = selected.has(line.key);
                    return (
                      <tr key={line.key}>
                        <td>
                          {inImage(line) && (
                            <input
                              type="checkbox"
                              aria-label={`${line.label} na imagem`}
                              checked={checked}
                              disabled={full && !checked}
                              onChange={() => toggle(line.key)}
                            />
                          )}
                        </td>
                        <th scope="row">
                          {line.label}
                          <small>{line.hint}</small>
                        </th>
                        {line.cells.map(({ text, note, known }, index) => (
                          <td key={companies[index]?.row.name} data-missing={!known || undefined}>
                            {text}
                            {note && <small>{note}</small>}
                          </td>
                        ))}
                      </tr>
                    );
                  })}
                </Fragment>
              ))}
            </tbody>
          </Table>
        </div>
        <p>{growthReading}</p>
      </Panel>

      <ComparisonEvolution companies={companies} colors={colors} baseYear={years.at(-1)} />

      <Panel aria-labelledby="company-comparison-history">
        <h2 id="company-comparison-history">
          {isMixed(companies) ? 'ROIC e ROE' : companies[0]?.company.metric} por exercício
        </h2>
        <AnnualReturns
          companies={companies.map(({ company }) => company)}
          years={years}
          label="Retorno anual das empresas comparadas"
          colors={colors}
        />
      </Panel>
    </>
  );
}
