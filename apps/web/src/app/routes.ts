import {
  BacktestPage,
  CompaniesPage,
  MethodologyPage,
  OverviewPage,
  PortfoliosPage,
  ScreenerPage,
  ValuationPage,
} from '../features';

export const appRoutes = [
  { path: '/', title: 'Visão geral', Component: OverviewPage },
  { path: '/screener', title: 'Screener e Rankings', Component: ScreenerPage },
  { path: '/empresas', title: 'Empresas', Component: CompaniesPage },
  {
    path: '/valuation',
    title: 'Valuation e Premissas',
    Component: ValuationPage,
  },
  { path: '/carteiras', title: 'Carteiras', Component: PortfoliosPage },
  { path: '/simulador', title: 'Simulador e Backtest', Component: BacktestPage },
  { path: '/metodologia', title: 'Metodologia', Component: MethodologyPage },
] as const;
