import { useId, useState, type ReactNode } from 'react';
import { Button } from './Button';

/** No celular, recolhe os filtros secundários e informa quantos estão em uso. */
export function FilterGroup({ active, children }: { active: number; children: ReactNode }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        className="ui-filter-toggle"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen(!open)}
      >
        {open ? 'Ocultar filtros' : 'Mostrar filtros'}
        {active > 0 && ` (${active} em uso)`}
      </Button>
      <div className="ui-filter-group" id={id} data-open={open}>
        {children}
      </div>
    </>
  );
}
