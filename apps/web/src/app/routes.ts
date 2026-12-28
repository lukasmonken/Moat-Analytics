import {
  BacktestPage,
  CompaniesPage,
  CompanySheetPage,
  FilingsPage,
  MethodologyPage,
  MultiplesPage,
  OverviewPage,
  PortfoliosPage,
  ScreenerPage,
  ValuationPage,
} from '../features';

export const appRoutes = [
  { path: '/', title: 'Visão geral', Component: OverviewPage },
  { path: '/screener', title: 'Screener e Rankings', Component: ScreenerPage },
  { path: '/multiplos', title: 'Múltiplos', Component: MultiplesPage },
  { path: '/balancos', title: 'Balanços', Component: FilingsPage },
  { path: '/empresas', title: 'Empresas', Component: CompaniesPage },
  { path: '/ficha', title: 'Ficha da empresa', menu: 'Ficha', Component: CompanySheetPage },
  {
    path: '/valuation',
    title: 'Valuation e Premissas',
    menu: 'Valuation',
    Component: ValuationPage,
  },
  { path: '/carteiras', title: 'Carteiras', Component: PortfoliosPage },
  { path: '/simulador', title: 'Simulador e Backtest', menu: 'Simulador', Component: BacktestPage },
  { path: '/metodologia', title: 'Metodologia', Component: MethodologyPage },
] as const;
