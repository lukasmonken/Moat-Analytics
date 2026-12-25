import { useState } from 'react';
import { Button } from '../../shared/ui';

/** Copia os números da ficha. Se o navegador recusar, mostra o texto para copiar à mão. */
export function CopySheet({ text, disabled }: { text: () => string; disabled: boolean }) {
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
      <span role="status">{copied && 'Números copiados.'}</span>
      <Button disabled={disabled} onClick={() => void copy()}>
        Copiar números
      </Button>
      {manual !== null && (
        <label className="company-sheet__manual">
          O navegador não deixou copiar. Selecione o texto abaixo.
          <textarea readOnly rows={10} value={manual} onFocus={(event) => event.target.select()} />
        </label>
      )}
    </>
  );
}
