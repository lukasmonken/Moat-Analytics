import { useId, useState } from 'react';
import { Select } from '../ui';
import { chartFilename, downloadListImage, listSizes, type ListImage } from './chartImage';
import { DownloadImageButton } from './DownloadChartButton';

/** Baixa as primeiras empresas de uma lista, deitada para vídeo ou em pé para Shorts e Reels. */
export function DownloadListImage({
  count,
  build,
  filename,
}: {
  /** Empresas com número na lista. */
  count: number;
  build: (size: number) => ListImage;
  filename: string[];
}) {
  const id = useId();
  const [size, setSize] = useState<number>(listSizes[0]);
  if (count === 0) return null;
  const { title } = build(size);
  const shown = Math.min(size, count);
  return (
    <div className="screener-export">
      <Select
        id={id}
        label="Empresas na imagem"
        value={size}
        onChange={(event) => setSize(Number(event.currentTarget.value))}
      >
        {listSizes.map((option) => (
          <option key={option} value={option}>
            {option} primeiras
          </option>
        ))}
      </Select>
      <DownloadImageButton
        label="Baixar imagem para vídeo"
        subject={title}
        download={() =>
          downloadListImage(build(size), chartFilename(...filename, `top ${shown}`), 'wide')
        }
      />
      <DownloadImageButton
        label="Baixar imagem em pé"
        subject={title}
        download={() =>
          downloadListImage(
            build(size),
            chartFilename(...filename, `top ${shown}`, 'em pe'),
            'tall',
          )
        }
      />
    </div>
  );
}
