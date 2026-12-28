import { useState, type KeyboardEvent } from 'react';
import { Input } from '../ui';
import { companyCodes, suggestCompanies } from './companySearch';
import './company-search.css';

const visibleLimit = 8;

/** Busca de empresa com sugestões enquanto a pessoa digita, por nome, nome conhecido ou código. */
export function CompanySearchField({
  id,
  label,
  names,
  value,
  placeholder = 'Nome ou código',
  onChange,
  onSelect,
}: {
  id: string;
  label: string;
  names: readonly string[];
  value: string;
  placeholder?: string;
  onChange: (text: string) => void;
  /** Escolha de uma empresa. Sem ela, o nome escolhido preenche a busca e filtra a página. */
  onSelect?: (name: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const found = open ? suggestCompanies(names, value) : [];
  const visible = found.slice(0, visibleLimit);
  const expanded = visible.length > 0;
  const listId = `${id}-suggestions`;

  function close() {
    setOpen(false);
    setActive(-1);
  }

  function choose(name: string) {
    close();
    (onSelect ?? onChange)(name);
  }

  function onKeyDown(event: KeyboardEvent) {
    if (event.nativeEvent.isComposing) return;
    if (event.key === 'Escape' && expanded) {
      // Sem isto, o navegador também apaga o texto.
      event.preventDefault();
      close();
    } else if ((event.key === 'ArrowDown' || event.key === 'ArrowUp') && value.trim()) {
      event.preventDefault();
      if (!expanded) {
        setOpen(true);
        return;
      }
      const step = event.key === 'ArrowDown' ? 1 : -1;
      const start = active < 0 && step < 0 ? 0 : active;
      setActive((start + step + visible.length) % visible.length);
    } else if (event.key === 'Enter') {
      const name = visible[active] ?? (onSelect && found.length === 1 ? found[0] : undefined);
      if (name !== undefined) {
        event.preventDefault();
        choose(name);
      } else if (!onSelect) close();
    }
  }

  return (
    <div className="company-search">
      <Input
        id={id}
        label={label}
        type="search"
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={expanded}
        aria-controls={expanded ? listId : undefined}
        aria-activedescendant={visible[active] ? `${listId}-${active}` : undefined}
        autoComplete="off"
        placeholder={placeholder}
        value={value}
        onChange={(event) => {
          onChange(event.currentTarget.value);
          setOpen(true);
          setActive(-1);
        }}
        onKeyDown={onKeyDown}
        onBlur={close}
      />
      {expanded && (
        // O clique na lista não pode tirar o foco do campo, senão ela fecha antes da escolha.
        <div className="company-search__popup" onMouseDown={(event) => event.preventDefault()}>
          <ul id={listId} role="listbox" aria-label={`Sugestões para ${label.toLowerCase()}`}>
            {visible.map((name, index) => (
              <li
                key={name}
                id={`${listId}-${index}`}
                role="option"
                aria-selected={index === active}
                onClick={() => choose(name)}
              >
                <span>{name}</span>
                <small>{companyCodes(name).join(' · ')}</small>
              </li>
            ))}
          </ul>
          {found.length > visible.length && (
            <p>Mais {found.length - visible.length}. Escreva mais do nome para reduzir.</p>
          )}
        </div>
      )}
    </div>
  );
}
