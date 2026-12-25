import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { privateHostEnabled } from '../shared/privateHost';
import { Button, Icon } from '../shared/ui';
import { appRoutes } from './routes';
import { useTheme } from './useTheme';

const sources = [
  { name: 'Demonstrações financeiras da CVM', url: 'https://dados.cvm.gov.br/' },
  { name: 'CDI e IPCA do Banco Central', url: 'https://www.bcb.gov.br/' },
];

export function AppShell() {
  const { pathname, key } = useLocation();
  const [openAtLocation, setOpenAtLocation] = useState<string | null>(null);
  const menuOpen = openAtLocation === key;
  const menuButton = useRef<HTMLButtonElement>(null);
  const main = useRef<HTMLElement>(null);
  const previousPath = useRef(pathname);
  const { theme, toggleTheme } = useTheme();
  const activeRoute = appRoutes.find((route) => route.path === pathname);
  const pageTitle = activeRoute?.title ?? 'Página indisponível';

  useEffect(() => {
    document.title = pathname === '/' ? 'Moat Analytics' : pageTitle + ' | Moat Analytics';

    if (previousPath.current !== pathname) {
      previousPath.current = pathname;
      main.current?.focus({ preventScroll: true });
      document.scrollingElement?.scrollTo({ top: 0 });
    }
  }, [pageTitle, pathname]);

  useEffect(() => {
    if (!menuOpen) return;
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key !== 'Escape') return;
      setOpenAtLocation(null);
      menuButton.current?.focus();
    }

    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [menuOpen]);

  function focusContent() {
    main.current?.focus();
  }

  function closeMenu() {
    if (menuOpen) {
      setOpenAtLocation(null);
      menuButton.current?.focus();
    }
  }

  return (
    <div className="app-shell">
      <button type="button" className="app-skip" onClick={focusContent}>
        Ir para o conteúdo
      </button>

      <header className="app-topbar">
        <Link
          to="/"
          className="app-brand"
          aria-label="Moat Analytics, visão geral"
          onClick={closeMenu}
        >
          <img src={import.meta.env.BASE_URL + 'moat.svg'} width="32" height="32" alt="" />
          <span>
            Moat <span>Analytics</span>
          </span>
        </Link>
        <nav
          id="app-navigation"
          className="app-navigation"
          aria-label="Navegação principal"
          data-open={menuOpen}
        >
          {appRoutes.map(({ path, title, ...route }) => (
            <NavLink key={path} to={path} end onClick={closeMenu}>
              {'menu' in route ? route.menu : title}
            </NavLink>
          ))}
        </nav>
        <div className="app-tools">
          <button
            type="button"
            className="app-icon-button"
            aria-label={theme === 'dark' ? 'Ativar tema claro' : 'Ativar tema escuro'}
            title={theme === 'dark' ? 'Ativar tema claro' : 'Ativar tema escuro'}
            onClick={toggleTheme}
          >
            <Icon name={theme === 'dark' ? 'sun' : 'moon'} size={20} />
          </button>
          {privateHostEnabled && (
            <form method="post" action="/auth/logout">
              <Button type="submit" variant="quiet">
                Sair
              </Button>
            </form>
          )}
          <button
            ref={menuButton}
            type="button"
            className="app-icon-button app-menu-toggle"
            aria-label={menuOpen ? 'Fechar menu de navegação' : 'Abrir menu de navegação'}
            aria-controls="app-navigation"
            aria-expanded={menuOpen}
            onClick={() => setOpenAtLocation(menuOpen ? null : key)}
          >
            <Icon name={menuOpen ? 'close' : 'menu'} size={22} />
          </button>
        </div>
      </header>

      {menuOpen && <div aria-hidden="true" className="app-menu-backdrop" onClick={closeMenu} />}

      <main ref={main} id="conteudo" tabIndex={-1} className="app-main">
        <Outlet />
      </main>

      <footer className="app-footer">
        <div>
          <strong>Moat Analytics</strong>
          <p>
            Análise fundamentalista de empresas brasileiras com dados públicos. Indicadores
            estimados a partir das demonstrações anuais. Projeto independente, sem vínculo com os
            órgãos citados. Não é recomendação de investimento.
          </p>
        </div>
        <div>
          <strong>Fontes</strong>
          <ul>
            {sources.map(({ name, url }) => (
              <li key={url}>
                <a href={url} target="_blank" rel="noreferrer">
                  {name}
                </a>
              </li>
            ))}
          </ul>
        </div>
        <div>
          <strong>Projeto</strong>
          <ul>
            <li>
              <Link to="/metodologia">Como os números são calculados</Link>
            </li>
            <li>
              <a
                href="https://github.com/lukasmonken/Moat-Analytics"
                target="_blank"
                rel="noreferrer"
              >
                Código no GitHub
              </a>
            </li>
            <li>
              <a href={`${import.meta.env.BASE_URL}llms.txt`}>Dados para IA</a>
            </li>
          </ul>
        </div>
      </footer>
    </div>
  );
}
