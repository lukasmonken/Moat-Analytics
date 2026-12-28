import type { CompanyDirectorySnapshot } from '@moat/data-contracts';
import { useEffect, useEffectEvent, useMemo, useRef, useState, type ChangeEvent } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { loadCompanyDirectory } from '../../shared/data-client/companyDirectory';
import { ExportWorkbookButton } from '../../shared/export/ExportWorkbookButton';
import { CompanySearchField } from '../../shared/search/CompanySearchField';
import { matchCompanies } from '../../shared/search/companySearch';
import { Button, ButtonLink, Input, PageHeader, Panel, Select, Table } from '../../shared/ui';
import { ComparisonNote } from '../company/AnnualReturns';
import { annualComparisonContext, type ComparisonData } from '../company/companyQualityData';
import { compareNames, formatDate } from '../screener/presentation';
import {
  equalWeightUnits,
  parsePortfolio,
  portfolioTargetSize,
  serializePortfolio,
  totalWeightUnits,
  useSavedPortfolio,
  validatePortfolio,
  type PortfolioDraft,
} from './portfolio';
import {
  applyPortfolioPreset,
  buildPortfolioPresets,
  type PortfolioPresetId,
} from './portfolioPresets';
import { resolveRankingPortfolioTransfer } from './portfolioRankingDraft';
import { buildPortfolioReport } from './portfolioReport';
import { buildSectorWeights, type SectorWeight } from './portfolioSectors';
import { usePortfolioComparison, type ComparisonState } from './usePortfolioComparison';
import './portfolio.css';

type DirectoryState =
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'ready'; snapshot: CompanyDirectorySnapshot };

const weightFormat = new Intl.NumberFormat('pt-BR', { style: 'percent', maximumFractionDigits: 4 });

function formatWeight(units: number) {
  return weightFormat.format(units / totalWeightUnits);
}

const presetLabels: Record<PortfolioPresetId, string> = {
  'top-roe': 'Maiores ROEs',
  'top-roic': 'Maiores ROICs',
  mixed: 'ROE e ROIC (até 5 de cada)',
  'sector-roic': 'Melhor ROIC por setor',
};

function ComparisonNotes({ data, names }: { data: ComparisonData; names: string[] }) {
  const selected = new Set(names);
  const year = Math.max(...data.roe.years);
  return data.companies.map((company) => {
    const context = selected.has(company.name) ? annualComparisonContext(company, year) : undefined;
    return (
      context && <ComparisonNote key={company.name} context={context} company={company.name} />
    );
  });
}

function PortfolioPresetSelection({
  state,
  onRequest,
  onReload,
  onApply,
}: {
  state: ComparisonState;
  onRequest: () => void;
  onReload: () => void;
  onApply: (names: string[]) => void;
}) {
  const [preset, setPreset] = useState<PortfolioPresetId | ''>('');
  const comparison = state.status === 'ready' ? state.data : null;
  const models = useMemo(() => comparison && buildPortfolioPresets(comparison), [comparison]);
  const names = preset && models ? models.presets[preset] : [];

  return (
    <div className="portfolio-presets">
      <div className="portfolio-preset-controls">
        <Select
          id="portfolio-preset"
          label="Modelo de carteira"
          value={preset}
          onChange={(event) => {
            const next = event.currentTarget.value as PortfolioPresetId | '';
            setPreset(next);
            if (next) onRequest();
          }}
        >
          <option value="">Seleção manual</option>
          {Object.entries(presetLabels).map(([id, label]) => (
            <option key={id} value={id}>
              {label}
            </option>
          ))}
        </Select>
        <Button onClick={() => onApply(names)} disabled={names.length === 0}>
          Aplicar ao rascunho
        </Button>
      </div>
      {preset && state.status === 'loading' && <p role="status">Carregando modelos da CVM…</p>}
      {preset && state.status === 'error' && (
        <div className="portfolio-actions">
          <p role="status">Falha ao carregar os indicadores da CVM.</p>
          <Button onClick={onReload}>Recarregar modelos</Button>
        </div>
      )}
      {preset && models && (
        <p role="status">
          {names.length === 0
            ? 'Nenhuma companhia com dados para esse modelo.'
            : `Demonstrações da CVM · exercício ${models.year} · ${names.length} ${names.length === 1 ? 'companhia' : 'companhias'} com pesos iguais.`}
        </p>
      )}
      {(preset === 'top-roe' || preset === 'mixed') &&
        models?.excluded.map(({ name, note }) => (
          <p key={name}>
            {name} fica fora dos modelos. {note}
          </p>
        ))}
    </div>
  );
}

function PortfolioSelection({
  draft,
  onChange,
  target,
  state,
  retry,
}: {
  draft: PortfolioDraft;
  onChange: (draft: PortfolioDraft) => void;
  target: number | null;
  state: DirectoryState;
  retry: () => void;
}) {
  const [search, setSearch] = useState('');
  const [selection, setSelection] = useState('');

  if (state.status === 'loading') return <p role="status">Carregando companhias…</p>;

  if (state.status === 'error') {
    return (
      <div className="portfolio-actions">
        <p role="status">Falha ao carregar o diretório da CVM.</p>
        <Button onClick={retry}>Recarregar diretório</Button>
      </div>
    );
  }

  const selected = new Set(draft.positions.map(({ name }) => name));
  const available = state.snapshot.companies.filter((name) => !selected.has(name));
  const options = [...matchCompanies(available, search)].sort(compareNames);
  const selectedName = options.includes(selection) ? selection : '';

  const full = target === null || draft.positions.length >= target;

  function addCompany(name: string) {
    if (!name || full) return;
    onChange({ ...draft, positions: [...draft.positions, { name, weight: '' }] });
    setSelection('');
  }

  return (
    <>
      <div className="portfolio-add">
        <CompanySearchField
          id="portfolio-search"
          label="Buscar companhia"
          names={available}
          value={search}
          onChange={(text) => {
            setSearch(text);
            setSelection('');
          }}
          onSelect={(name) => {
            setSearch('');
            if (full) setSelection(name);
            else addCompany(name);
          }}
        />
        <Select
          id="portfolio-add-company"
          label="Companhia para adicionar"
          value={selectedName}
          disabled={options.length === 0}
          onChange={(event) => setSelection(event.currentTarget.value)}
        >
          <option value="">Selecione uma companhia</option>
          {options.map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </Select>
        <Button onClick={() => addCompany(selectedName)} disabled={!selectedName || full}>
          Adicionar companhia
        </Button>
      </div>
      {options.length === 0 && <p role="status">Nenhuma companhia disponível para essa busca.</p>}
      <p className="portfolio-source">
        <a href={state.snapshot.source.datasetUrl}>Cadastro de companhias abertas da CVM</a> ·
        data-base de <time dateTime={state.snapshot.asOf}>{formatDate(state.snapshot.asOf)}</time>
      </p>
    </>
  );
}

function PositionsTable({
  draft,
  onChange,
  weightUnits,
}: {
  draft: PortfolioDraft;
  onChange: (draft: PortfolioDraft) => void;
  weightUnits: number | null;
}) {
  return (
    <div className="portfolio-table" role="region" aria-label="Posições da carteira" tabIndex={0}>
      <Table aria-label="Composição e pesos">
        <thead>
          <tr>
            <th scope="col">Companhia</th>
            <th scope="col">Peso</th>
            <th scope="col">Posição</th>
          </tr>
        </thead>
        <tbody>
          {draft.positions.map((position, index) => (
            <tr key={position.name}>
              <th scope="row">{position.name}</th>
              <td>
                {draft.method === 'equal' ? (
                  formatWeight(equalWeightUnits(draft.positions.length, index))
                ) : (
                  <Input
                    className="portfolio-weight"
                    id={`portfolio-weight-${index}`}
                    label={`Peso de ${position.name} (%)`}
                    inputMode="decimal"
                    maxLength={10}
                    value={position.weight}
                    onChange={(event) => {
                      const weight = event.currentTarget.value;
                      onChange({
                        ...draft,
                        positions: draft.positions.map((row, at) =>
                          at === index ? { ...row, weight } : row,
                        ),
                      });
                    }}
                  />
                )}
              </td>
              <td>
                <Button
                  variant="quiet"
                  aria-label={`Remover ${position.name}`}
                  onClick={() =>
                    onChange({
                      ...draft,
                      positions: draft.positions.filter((row) => row.name !== position.name),
                    })
                  }
                >
                  Remover
                </Button>
              </td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row">Peso total</th>
            <td colSpan={2}>{weightUnits === null ? 'Indisponível' : formatWeight(weightUnits)}</td>
          </tr>
        </tfoot>
      </Table>
    </div>
  );
}

function SectorExposure({
  state,
  sectors,
  onReload,
}: {
  state: ComparisonState;
  sectors: SectorWeight[] | null;
  onReload: () => void;
}) {
  return (
    <section className="portfolio-sectors" aria-labelledby="portfolio-sectors">
      <h3 id="portfolio-sectors">Peso por setor</h3>
      {state.status === 'loading' && <p role="status">Carregando setores da CVM…</p>}
      {state.status === 'error' && (
        <div className="portfolio-actions">
          <p role="status">Falha ao carregar os setores da CVM.</p>
          <Button onClick={onReload}>Recarregar setores</Button>
        </div>
      )}
      {state.status === 'ready' && !sectors && (
        <p>Preencha todos os pesos para ver a soma por setor.</p>
      )}
      {state.status === 'ready' && sectors && (
        <>
          <p>
            Setor informado por cada companhia no cadastro da CVM. Atividades parecidas podem
            aparecer em setores diferentes.
          </p>
          <div
            className="portfolio-table"
            role="region"
            aria-label="Exposição por setor"
            tabIndex={0}
          >
            <Table aria-label="Peso por setor cadastral">
              <thead>
                <tr>
                  <th scope="col">Setor (cadastro da CVM)</th>
                  <th scope="col">Companhias</th>
                  <th scope="col">Peso</th>
                </tr>
              </thead>
              <tbody>
                {sectors.map(({ sector, count, weightUnits }) => (
                  <tr key={sector ?? ''}>
                    <th scope="row">{sector ?? 'Setor indisponível'}</th>
                    <td>{count}</td>
                    <td>{formatWeight(weightUnits)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <th scope="row">Total</th>
                  <td>{sectors.reduce((sum, { count }) => sum + count, 0)}</td>
                  <td>
                    {formatWeight(sectors.reduce((sum, { weightUnits }) => sum + weightUnits, 0))}
                  </td>
                </tr>
              </tfoot>
            </Table>
          </div>
          <p className="portfolio-source">
            <a href={state.data.roe.sectorSource.datasetUrl}>Formulário Cadastral (FCA) da CVM</a> ·
            seleção de <time dateTime={state.data.roe.asOf}>{formatDate(state.data.roe.asOf)}</time>
          </p>
        </>
      )}
    </section>
  );
}

const settingFields = [
  ['capital', 'Capital inicial (R$)'],
  ['contribution', 'Aporte mensal (R$)'],
  ['cost', 'Custo por operação (%)'],
  ['gainTax', 'Tributo sobre ganho ao final (%), hipótese'],
  ['maxWeight', 'Limite por companhia (%, opcional)'],
] as const;
const maxBackupSize = 128 * 1024;

export function PortfoliosPage() {
  const { draft, setDraft, save, saved, unsaved } = useSavedPortfolio();
  const { pathname, search, hash, state } = useLocation();
  const navigate = useNavigate();
  const [rankingTransfer, setRankingTransfer] =
    useState<ReturnType<typeof resolveRankingPortfolioTransfer>>(null);
  const [attemptedSave, setAttemptedSave] = useState(false);
  const [status, setStatus] = useState('');
  const [fileError, setFileError] = useState('');
  const [reading, setReading] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const fileRevision = useRef(0);
  const [directory, setDirectory] = useState<DirectoryState>({ status: 'loading' });
  const [directoryAttempt, setDirectoryAttempt] = useState(0);
  const { portfolio, errors, weightUnits } = validatePortfolio(draft);
  const target = portfolioTargetSize(draft);
  const [modelRequested, setModelRequested] = useState(false);
  const { state: comparison, reload: reloadComparison } = usePortfolioComparison(
    directory.status === 'ready' ? directory.snapshot : null,
    modelRequested || draft.positions.length > 0,
  );
  const sectors =
    comparison.status === 'ready' ? buildSectorWeights(draft, comparison.data.companies) : null;

  const applyRanking = useEffectEvent((snapshot: CompanyDirectorySnapshot) => {
    const transfer = resolveRankingPortfolioTransfer(state, snapshot);
    if (transfer === null) return;

    setRankingTransfer(transfer);
    if (transfer.status === 'ready') {
      setDraft((current) => applyPortfolioPreset(current, transfer.selection.names));
      setAttemptedSave(false);
      setStatus('');
    }
    void navigate({ pathname, search, hash }, { replace: true, state: null });
  });

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    void loadCompanyDirectory(signal).then(
      (snapshot) => {
        if (signal.aborted) return;
        setDirectory({ status: 'ready', snapshot });
        applyRanking(snapshot);
      },
      () => {
        if (!signal.aborted) setDirectory({ status: 'error' });
      },
    );
    return () => controller.abort();
  }, [directoryAttempt]);

  function changeDraft(next: PortfolioDraft) {
    fileRevision.current += 1;
    setReading(false);
    setFileError('');
    setDraft(next);
    setStatus('');
  }

  function discardDraft() {
    changeDraft(saved);
    setRankingTransfer(null);
    setAttemptedSave(false);
    setStatus('Alterações descartadas.');
  }

  async function importFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    if (!file || directory.status !== 'ready') return;
    const revision = ++fileRevision.current;
    setReading(true);
    setStatus('');
    setFileError('');
    try {
      if (file.size > maxBackupSize) throw new Error('O arquivo de carteira deve ter até 128 KiB.');
      const imported = parsePortfolio(await file.text());
      if (revision !== fileRevision.current) return;
      const known = new Set(directory.snapshot.companies);
      const unknown = imported.positions.filter(({ name }) => !known.has(name));
      if (unknown.length > 0) {
        throw new Error(
          `Companhias fora do diretório atual da CVM: ${unknown.map(({ name }) => name).join(', ')}.`,
        );
      }
      setDraft(imported);
      setRankingTransfer(null);
      setAttemptedSave(false);
      setStatus('Carteira importada. Confira os parâmetros e salve para usar no simulador.');
    } catch (error) {
      if (revision === fileRevision.current) {
        setFileError(error instanceof Error ? error.message : 'Falha ao importar a carteira.');
      }
    } finally {
      if (revision === fileRevision.current) setReading(false);
    }
  }

  function exportFile() {
    setFileError('');
    try {
      const contents = serializePortfolio(draft);
      const url = URL.createObjectURL(new Blob([contents], { type: 'application/json' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = 'moat-carteira.json';
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      setFileError('Falha ao exportar a carteira em JSON.');
    }
  }

  function savePortfolio() {
    setAttemptedSave(true);
    if (portfolio === null) {
      setStatus('');
      return;
    }
    const saved = save();
    setStatus(
      saved ? 'Carteira salva neste navegador.' : 'O navegador não conseguiu salvar a carteira.',
    );
    if (saved) setAttemptedSave(false);
  }

  return (
    <div className="feature-page module-page">
      <PageHeader
        title="Carteiras"
        description="Monte uma carteira de companhias e defina as condições para simular."
      />
      <Panel className="portfolio-panel" aria-labelledby="portfolio-builder">
        <h2 id="portfolio-builder">Composição da carteira</h2>
        {rankingTransfer?.status === 'ready' && (
          <p role="status">
            Rascunho iniciado com o ranking {rankingTransfer.selection.label} · seleção de{' '}
            <time dateTime={rankingTransfer.selection.selectionAsOf}>
              {formatDate(rankingTransfer.selection.selectionAsOf)}
            </time>
            . Confira a composição e os parâmetros antes de salvar.
          </p>
        )}
        {rankingTransfer?.status === 'invalid' && (
          <p role="alert">
            {rankingTransfer.message} Volte ao Screener para gerar um novo rascunho.
          </p>
        )}
        {directory.status === 'ready' && (
          <PortfolioPresetSelection
            state={comparison}
            onRequest={() => setModelRequested(true)}
            onReload={reloadComparison}
            onApply={(names) => {
              changeDraft(applyPortfolioPreset(draft, names));
              setRankingTransfer(null);
              setAttemptedSave(false);
              setStatus('Modelo aplicado ao rascunho. Confira os parâmetros e salve a carteira.');
            }}
          />
        )}
        <div className="portfolio-settings">
          <Select
            id="portfolio-target"
            label="Quantidade de companhias"
            value={draft.target}
            onChange={(event) =>
              changeDraft({
                ...draft,
                target: event.currentTarget.value as PortfolioDraft['target'],
              })
            }
          >
            <option value="10">10</option>
            <option value="15">15</option>
            <option value="20">20</option>
            <option value="custom">Personalizada</option>
          </Select>
          {draft.target === 'custom' && (
            <Input
              id="portfolio-custom-target"
              label="Quantidade personalizada (1 a 50)"
              inputMode="numeric"
              maxLength={2}
              value={draft.customTarget}
              onChange={(event) =>
                changeDraft({ ...draft, customTarget: event.currentTarget.value })
              }
            />
          )}
          <Select
            id="portfolio-weights"
            label="Distribuição de pesos"
            value={draft.method}
            onChange={(event) =>
              changeDraft({
                ...draft,
                method: event.currentTarget.value as PortfolioDraft['method'],
              })
            }
          >
            <option value="equal">Iguais</option>
            <option value="custom">Personalizados</option>
          </Select>
        </div>
        <PortfolioSelection
          draft={draft}
          onChange={changeDraft}
          target={target}
          state={directory}
          retry={() => {
            setDirectory({ status: 'loading' });
            setDirectoryAttempt((current) => current + 1);
          }}
        />
        <p role="status">
          {target === null
            ? 'Informe uma quantidade de 1 a 50 para adicionar companhias.'
            : `${draft.positions.length} de ${target} companhias selecionadas.`}
          {target !== null && draft.positions.length > target && ' Remova as posições excedentes.'}
        </p>
        {draft.positions.length > 0 && (
          <PositionsTable draft={draft} onChange={changeDraft} weightUnits={weightUnits} />
        )}
        {draft.method === 'custom' && draft.positions.length > 0 && (
          <p role="status">
            {weightUnits === null
              ? 'Preencha todos os pesos com valores positivos, de até 100%.'
              : weightUnits === totalWeightUnits
                ? 'Os pesos somam 100%.'
                : `Os pesos precisam somar 100%. Total de ${formatWeight(weightUnits)}.`}
          </p>
        )}
        {draft.positions.length > 0 && comparison.status === 'ready' && (
          <ComparisonNotes data={comparison.data} names={draft.positions.map(({ name }) => name)} />
        )}
        {draft.positions.length > 0 && directory.status === 'ready' && (
          <SectorExposure state={comparison} sectors={sectors} onReload={reloadComparison} />
        )}
      </Panel>
      <Panel className="portfolio-panel" aria-labelledby="portfolio-conditions">
        <h2 id="portfolio-conditions">Parâmetros da carteira</h2>
        <div className="portfolio-settings">
          {settingFields.map(([key, label]) => (
            <Input
              key={key}
              id={`portfolio-${key}`}
              label={label}
              inputMode="decimal"
              maxLength={24}
              value={draft[key]}
              onChange={(event) => changeDraft({ ...draft, [key]: event.currentTarget.value })}
            />
          ))}
          <Select
            id="portfolio-rebalance"
            label="Rebalanceamento"
            value={draft.rebalance}
            onChange={(event) =>
              changeDraft({
                ...draft,
                rebalance: event.currentTarget.value as PortfolioDraft['rebalance'],
              })
            }
          >
            <option value="hold">Sem rebalanceamento</option>
            <option value="monthly">Mensal</option>
          </Select>
        </div>
        <p>
          Use vírgula para decimais e deixe os valores sem separador de milhar. O custo por operação
          vale para a alocação inicial, compras com aportes e rebalanceamentos. O tributo é uma
          hipótese aplicada ao ganho ao fim da simulação.
        </p>
        {attemptedSave && errors.length > 0 && (
          <ul className="portfolio-errors" aria-label="Pendências da carteira" role="alert">
            {errors.map((error) => (
              <li key={error}>{error}</li>
            ))}
          </ul>
        )}
        {unsaved && (
          <div className="portfolio-actions">
            <p role="status">
              <strong>Alterações não salvas.</strong> O rascunho fica nesta aba do navegador até
              você salvar ou descartar.
            </p>
            <Button variant="quiet" onClick={discardDraft}>
              Descartar alterações
            </Button>
          </div>
        )}
        <div className="portfolio-actions">
          <Button variant="primary" disabled={reading} onClick={savePortfolio}>
            Salvar carteira
          </Button>
          {portfolio && (
            <ExportWorkbookButton
              label="Exportar carteira em Excel"
              filename="moat-carteira.xlsx"
              build={() =>
                buildPortfolioReport(
                  portfolio,
                  draft,
                  directory.status === 'ready' ? directory.snapshot : null,
                  comparison.status === 'ready' && sectors
                    ? { rows: sectors, source: comparison.data.roe.sectorSource }
                    : null,
                )
              }
            />
          )}
          <Button variant="quiet" disabled={!portfolio || reading} onClick={exportFile}>
            Exportar carteira em JSON
          </Button>
          <Button
            variant="quiet"
            disabled={directory.status !== 'ready'}
            onClick={() => fileInput.current?.click()}
          >
            Importar carteira em JSON
          </Button>
          <input
            ref={fileInput}
            aria-label="Arquivo de carteira (JSON)"
            type="file"
            accept=".json,application/json"
            hidden
            onChange={(event) => void importFile(event)}
          />
          <ButtonLink to="/simulador">Abrir simulador</ButtonLink>
        </div>
        <p>
          O Simulador usa a carteira salva e exige um arquivo JSON com o retorno total de cada
          companhia. Este site não fornece esse arquivo.
        </p>
        {reading && <p role="status">Lendo arquivo de carteira…</p>}
        {fileError && (
          <p className="portfolio-file-error" role="alert">
            {fileError}
          </p>
        )}
        {status && <p role="status">{status}</p>}
      </Panel>
    </div>
  );
}
