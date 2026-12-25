import { useId } from 'react';

/** Botão pequeno que abre uma explicação curta por cima da página. */
export function InfoNote({
  label,
  text,
  subject,
}: {
  label: string;
  text: string;
  subject: string;
}) {
  const id = useId();
  return (
    <>
      <button
        type="button"
        className="ui-info-note"
        popoverTarget={id}
        aria-label={`${label}: ${subject}`}
      >
        {label}
        <span aria-hidden="true">i</span>
      </button>
      <div id={id} popover="auto" className="ui-info-note__card">
        <strong>
          {label}: {subject}
        </strong>
        <p>{text}</p>
        <button
          type="button"
          className="ui-info-note"
          popoverTarget={id}
          popoverTargetAction="hide"
        >
          Fechar
        </button>
      </div>
    </>
  );
}
