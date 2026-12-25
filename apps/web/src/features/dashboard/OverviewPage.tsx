import type { SectorComparisonSnapshot } from '@moat/data-contracts';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { loadSectorComparison } from '../../shared/data-client/sectorComparison';
import { ButtonLink, Icon } from '../../shared/ui';
import { formatDate } from '../company/financialPresentation';

const readings = [
  { label: 'Rentabilidade', value: 'ROIC e ROE', note: 'Contas anuais da CVM' },
  { label: 'Custo de oportunidade', value: 'CDI atual', note: 'Banco Central' },
  { label: 'Valor intrínseco', value: 'DCF e DDM', note: 'Premissas que você pode revisar' },
] as const;

const modules = [
  {
    title: 'Empresas',
    description: 'Consulte contas consolidadas e o histórico dos envios à CVM.',
    to: '/empresas',
  },
  {
    title: 'Ficha da empresa',
    description: 'Veja preço, múltiplos, contas, histórico e posição no ranking de uma empresa.',
    to: '/ficha',
  },
  {
    title: 'Screener e Rankings',
    description:
      'Compare as companhias da B3 por rentabilidade, dívida, crescimento e outros fatores.',
    to: '/screener',
  },
  {
    title: 'Múltiplos',
    description: 'Compare até quatro empresas por P/L, P/VP, EV/EBITDA e outros múltiplos.',
    to: '/multiplos',
  },
  {
    title: 'Valuation e Premissas',
    description: 'Estime o valor intrínseco com premissas que você pode revisar.',
    to: '/valuation',
  },
  {
    title: 'Carteiras',
    description: 'Monte uma carteira, defina os pesos e veja a divisão por setor.',
    to: '/carteiras',
  },
  {
    title: 'Simulador',
    description: 'Teste a carteira salva em um período passado com o seu arquivo de retornos.',
    to: '/simulador',
  },
  {
    title: 'Metodologia',
    description: 'Veja as fontes, os fatores do ranking e os limites das estimativas.',
    to: '/metodologia',
  },
] as const;

function DataStatus() {
  const [data, setData] = useState<SectorComparisonSnapshot | null>();
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    void loadSectorComparison(signal).then(
      (snapshot) => {
        if (!signal.aborted) setData(snapshot);
      },
      () => {
        if (!signal.aborted) setData(null);
      },
    );
    return () => controller.abort();
  }, []);

  if (data === undefined) return <p role="status">Consultando a data dos dados…</p>;
  if (data === null) return <p role="status">Data dos dados indisponível.</p>;
  const { years, asOf, verifiedOn } = data.manifest;
  return (
    <p>
      Balanços anuais até {years.at(-1)} · seleção de{' '}
      <time dateTime={asOf}>{formatDate(asOf)}</time>
      {verifiedOn && (
        <>
          {' '}
          · CVM conferida em <time dateTime={verifiedOn}>{formatDate(verifiedOn)}</time>
        </>
      )}
    </p>
  );
}

export function OverviewPage() {
  return (
    <div className="feature-page overview-page">
      <section className="overview-hero" aria-labelledby="overview-title">
        <p className="overview-hero__subject">Análise fundamentalista da B3</p>
        <h1 id="overview-title">Qualidade, preço e valor.</h1>
        <p className="overview-hero__summary">
          Consulte contas da CVM e conheça a metodologia para analisar a rentabilidade, o preço de
          mercado e o valor intrínseco das empresas.
        </p>
        <div className="overview-hero__actions">
          <ButtonLink to="/empresas" variant="primary">
            Consultar contas da CVM <Icon name="arrow-right" size={17} />
          </ButtonLink>
          <ButtonLink to="/screener" variant="quiet">
            Explorar screener
          </ButtonLink>
        </div>
        <div className="overview-status">
          <DataStatus />
        </div>
      </section>

      <dl className="ui-measures overview-reading">
        {readings.map(({ label, value, note }) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>
              {value}
              <small>{note}</small>
            </dd>
          </div>
        ))}
      </dl>

      <section aria-labelledby="overview-modules">
        <h2 id="overview-modules">Explore os módulos</h2>
        <ul className="module-list" role="list">
          {modules.map(({ title, description, to }) => (
            <li key={to}>
              <Link className="module-link" to={to}>
                <span className="module-link__title">
                  <h3>{title}</h3>
                  <Icon name="arrow-right" size={17} />
                </span>
                <p>{description}</p>
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
