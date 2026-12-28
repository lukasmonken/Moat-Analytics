import { useState } from 'react';
import { Button } from '../ui';
import { downloadChartImage, type ChartImage } from './chartImage';

/** Gera uma imagem no navegador e avisa se falhar. */
export function DownloadImageButton({
  label,
  subject,
  disabled = false,
  download,
}: {
  label: string;
  /** Diz de qual imagem é o botão a quem usa leitor de tela. */
  subject: string;
  disabled?: boolean;
  download: () => Promise<void>;
}) {
  const [failed, setFailed] = useState(false);
  return (
    <div>
      <Button
        aria-label={`${label}: ${subject}`}
        disabled={disabled}
        onClick={() => {
          setFailed(false);
          download().catch(() => setFailed(true));
        }}
      >
        {label}
      </Button>
      {failed && <p role="alert">Falha ao gerar a imagem. Tente de novo.</p>}
    </div>
  );
}

/** Baixa o gráfico como imagem de vídeo. Some quando não há nenhum valor para desenhar. */
export function DownloadChartButton({
  image,
  filename,
  subject,
}: {
  image: ChartImage;
  filename: string;
  subject: string;
}) {
  if (image.points.every(({ value }) => value === null)) return null;
  return (
    <DownloadImageButton
      label="Baixar gráfico para vídeo"
      subject={subject}
      download={() => downloadChartImage(image, filename)}
    />
  );
}
