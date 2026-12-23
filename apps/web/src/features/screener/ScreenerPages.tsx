import type { ReactNode } from 'react';
import { Button } from '../../shared/ui';
import { formatNumber } from './presentation';

interface ScreenerPagesProps {
  count: string;
  currentPage: number;
  totalPages: number;
  onPageChange: (page: number) => void;
  paginationLabel: string;
  children: ReactNode;
}

/** Contagem antes da tabela e paginação depois dela. */
export function ScreenerPages({
  count,
  currentPage,
  totalPages,
  onPageChange,
  paginationLabel,
  children,
}: ScreenerPagesProps) {
  return (
    <>
      <p className="screener-count" role="status">
        {count}
      </p>
      {children}
      <nav className="screener-pagination" aria-label={paginationLabel}>
        <Button disabled={currentPage === 1} onClick={() => onPageChange(currentPage - 1)}>
          Página anterior
        </Button>
        <p aria-live="polite">
          Página {formatNumber(currentPage)} de {formatNumber(totalPages)}
        </p>
        <Button disabled={currentPage === totalPages} onClick={() => onPageChange(currentPage + 1)}>
          Próxima página
        </Button>
      </nav>
    </>
  );
}
