import { useState } from 'react';
import { Button } from '../ui';
import { downloadChartImage, type ChartImage } from './chartImage';

/** Baixa o gráfico como imagem de vídeo. Some quando não há nenhum valor para desenhar. */
export function DownloadChartButton({
  image,
  filename,
  subject,
}: {
  image: ChartImage;
  filename: string;
  /** Diz de qual gráfico é o botão a quem usa leitor de tela. */
  subject: string;
}) {
  const [failed, setFailed] = useState(false);
  if (image.points.every(({ value }) => value === null)) return null;
  return (
    <div>
      <Button
        aria-label={`Baixar gráfico para vídeo: ${subject}`}
        onClick={() => {
          setFailed(false);
          downloadChartImage(image, filename).catch(() => setFailed(true));
        }}
      >
        Baixar gráfico para vídeo
      </Button>
      {failed && <p role="alert">Falha ao gerar a imagem. Tente de novo.</p>}
    </div>
  );
}
