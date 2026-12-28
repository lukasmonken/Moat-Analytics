import { useState } from 'react';
import { Button } from './Button';

/** Copia um texto. Se o navegador recusar, mostra o texto para copiar à mão. */
export function CopyButton({
  text,
  label,
  done,
  disabled = false,
}: {
  text: () => string;
  label: string;
  /** Confirmação lida depois da cópia. */
  done: string;
  disabled?: boolean;
}) {
  const [copied, setCopied] = useState(false);
  const [manual, setManual] = useState<string | null>(null);

  async function copy() {
    const content = text();
    try {
      await navigator.clipboard.writeText(content);
      setCopied(true);
      setManual(null);
    } catch {
      setCopied(false);
      setManual(content);
    }
  }

  return (
    <>
      <span role="status">{copied && done}</span>
      <Button disabled={disabled} onClick={() => void copy()}>
        {label}
      </Button>
      {manual !== null && (
        <label className="ui-copy__manual">
          O navegador não deixou copiar. Selecione o texto abaixo.
          <textarea readOnly rows={10} value={manual} onFocus={(event) => event.target.select()} />
        </label>
      )}
    </>
  );
}
