import { unsignedZero } from '../analytics/unsignedZero';
import { downloadBlob } from './download';

export interface ChartImage {
  /** Empresa, com o código quando houver. */
  title: string;
  subtitle: string;
  /** Número mais recente, em destaque. */
  highlight: string;
  points: { label: string; value: number | null; text: string }[];
  notes: string[];
}

const width = 1920;
const height = 1080;
const margin = 120;
const plot = { top: 390, bottom: 830 };
export const missing = 'sem dado';

/** Posição vertical das colunas. A escala sempre inclui o zero. */
export function columnScale(values: (number | null)[], top: number, bottom: number) {
  const known = values.filter((value) => value !== null);
  const maximum = Math.max(0, ...known);
  const span = maximum - Math.min(0, ...known) || 1;
  return (value: number) => top + ((maximum - value) / span) * (bottom - top);
}

/** Valores em reais na mesma escala, para caberem grandes sobre as colunas. */
export function currencyPoints(points: { label: string; value: number | null }[]) {
  const billions = points.some(({ value }) => value !== null && Math.abs(value) >= 1e9);
  const digits = billions ? 2 : 1;
  const format = new Intl.NumberFormat('pt-BR', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
  return {
    unit: billions ? 'em R$ bilhões' : 'em R$ milhões',
    points: points.map(({ label, value }) => ({
      label,
      value,
      text:
        value === null
          ? missing
          : format.format(unsignedZero(value / (billions ? 1e9 : 1e6), 10 ** -digits)),
    })),
  };
}

export const chartFilename = (...parts: string[]) =>
  `moat-${parts
    .join('-')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')}.png`;

function wrap(context: CanvasRenderingContext2D, text: string, limit: number) {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(' ')) {
    const next = line ? `${line} ${word}` : word;
    if (line && context.measureText(next).width > limit) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  return [...lines, line];
}

function draw(context: CanvasRenderingContext2D, image: ChartImage) {
  const styles = getComputedStyle(document.documentElement);
  const color = (name: string) => styles.getPropertyValue(`--${name}`).trim();
  const { fontFamily } = getComputedStyle(document.body);
  /** Reduz a letra até o texto caber na largura. */
  const setFont = (weight: number, size: number, text = '', limit = Infinity) => {
    let current = size;
    do context.font = `${weight} ${current}px ${fontFamily}`;
    while (context.measureText(text).width > limit && (current -= 2) > 16);
  };
  const inner = width - 2 * margin;
  context.fillStyle = color('page');
  context.fillRect(0, 0, width, height);

  context.textAlign = 'left';
  context.fillStyle = color('text-strong');
  setFont(700, 68, image.title, inner);
  context.fillText(image.title, margin, 150);
  context.fillStyle = color('muted');
  setFont(400, 40, image.subtitle, inner);
  context.fillText(image.subtitle, margin, 214);
  context.fillStyle = color('text-strong');
  setFont(600, 44, image.highlight, inner);
  context.fillText(image.highlight, margin, 290);

  const step = inner / image.points.length;
  const barWidth = Math.min(96, step * 0.56);
  const scale = columnScale(
    image.points.map(({ value }) => value),
    plot.top,
    plot.bottom,
  );
  const zero = scale(0);
  const lowest = Math.max(zero, ...image.points.map(({ value }) => scale(value ?? 0)));
  // A lacuna não encolhe os números das outras colunas.
  const texts = image.points.flatMap(({ value, text }) => (value === null ? [] : [text]));
  const longest = (list: string[]) =>
    list.reduce(
      (left, right) =>
        context.measureText(right).width > context.measureText(left).width ? right : left,
      '',
    );
  context.textAlign = 'center';
  image.points.forEach(({ label, value, text }, index) => {
    const center = margin + step * (index + 0.5);
    const end = scale(value ?? 0);
    if (value !== null && value !== 0) {
      context.fillStyle = color('accent');
      context.beginPath();
      const corners = value < 0 ? [0, 0, 6, 6] : [6, 6, 0, 0];
      context.roundRect(
        center - barWidth / 2,
        Math.min(end, zero),
        barWidth,
        Math.abs(end - zero),
        corners,
      );
      context.fill();
    }
    if (value === null) setFont(400, 28, text, step - 16);
    else setFont(600, 38, longest(texts), step - 16);
    context.fillStyle = color(value === null ? 'muted' : 'text-strong');
    context.fillText(text, center, value !== null && value < 0 ? end + 46 : end - 18);
    setFont(400, 34, label, step - 16);
    context.fillStyle = color('muted');
    context.fillText(label, center, lowest + (lowest > zero ? 104 : 56));
  });
  context.fillStyle = color('control');
  context.fillRect(margin, zero - 1, inner, 2);

  context.textAlign = 'right';
  context.fillStyle = color('text-strong');
  setFont(700, 30);
  context.fillText('Moat Analytics', width - margin, 1020);
  context.textAlign = 'left';
  context.fillStyle = color('muted');
  setFont(400, 26);
  const lines = wrap(context, image.notes.join(' '), inner - 320);
  lines.forEach((line, index) => {
    context.fillText(line, margin, 1020 - (lines.length - 1 - index) * 36);
  });
}

/** Gráfico em PNG de 1920 × 1080, com as cores do tema em uso. */
export async function downloadChartImage(image: ChartImage, filename: string) {
  const { fontFamily } = getComputedStyle(document.body);
  await Promise.all(
    [400, 600, 700].map((weight) => document.fonts.load(`${weight} 40px ${fontFamily}`)),
  );
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('O navegador não desenha imagens.');
  draw(context, image);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('A imagem não foi gerada.');
  downloadBlob(blob, filename);
}
