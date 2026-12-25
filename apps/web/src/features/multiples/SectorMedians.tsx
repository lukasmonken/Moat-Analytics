import { Link } from 'react-router-dom';
import { solidPeers, type SectorSummary } from '../../shared/analytics/sectorMedians';
import { Table } from '../../shared/ui';
import { compareNames } from '../screener/presentation';
import { formatValue, multipleColumns } from './multiplesRows';

export function SectorMedians({
  medians,
  onSelect,
}: {
  medians: Map<string, SectorSummary>;
  onSelect: (sector: string) => void;
}) {
  const all = [...medians.values()].sort((left, right) => compareNames(left.sector, right.sector));
  const covered = (summary: SectorSummary) =>
    Object.values(summary.medians).some(({ value }) => value !== null);
  const small = all.filter((summary) => !covered(summary)).map(({ sector }) => sector);
  return (
    <div className="multiples-results multiples-sectors">
      <div
        className="screener-results__scroll"
        role="region"
        aria-label="Tabela de setores"
        tabIndex={0}
      >
        <Table aria-label="Mediana dos múltiplos por setor">
          <thead>
            <tr>
              <th scope="col">Setor</th>
              {multipleColumns.map(({ key, label, hint }) => (
                <th scope="col" key={key} title={hint}>
                  {label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {all.filter(covered).map(({ sector, companies, medians: values }) => (
              <tr key={sector}>
                <th scope="row">
                  <Link to="/multiplos" onClick={() => onSelect(sector)}>
                    {sector}
                  </Link>
                  <small>{companies} empresas</small>
                </th>
                {multipleColumns.map(({ key, kind }) => {
                  const { value, count } = values[key];
                  return (
                    <td key={key}>
                      {value === null ? (
                        <span className="multiples-gap">—</span>
                      ) : (
                        formatValue(value, kind)
                      )}
                      <small>
                        {count > 0 && count < solidPeers ? 'só ' : ''}
                        {count === 0 ? 'nenhuma' : count === 1 ? '1 empresa' : `${count} empresas`}
                      </small>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </Table>
      </div>
      {small.length > 0 && <p>Sem empresas suficientes para uma mediana: {small.join('; ')}.</p>}
    </div>
  );
}
