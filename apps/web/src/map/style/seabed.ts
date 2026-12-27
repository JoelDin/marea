import { SEABED_CLASSES } from '@marea/shared';

export const SYMBOL = 24;

/** Chart symbols of the seabed, one square of 24 px per class in the order of SEABED_CLASSES. */
export function seabedSymbols(ink = '#000'): HTMLCanvasElement {
  const ratio = 2;
  const canvas = document.createElement('canvas');
  canvas.width = SEABED_CLASSES.length * SYMBOL * ratio;
  canvas.height = SYMBOL * ratio;
  const c = canvas.getContext('2d')!;
  c.scale(ratio, ratio);
  c.lineWidth = 1.5;
  c.strokeStyle = c.fillStyle = ink;
  const dot = (x: number, y: number, r = 1.2) => {
    c.beginPath();
    c.arc(x, y, r, 0, 7);
    c.fill();
  };
  const ring = (x: number, y: number) => {
    c.beginPath();
    c.arc(x, y, 3, 0, 7);
    c.stroke();
  };
  const dash = (x: number, y: number) => {
    c.beginPath();
    c.moveTo(x - 4, y);
    c.lineTo(x + 4, y);
    c.stroke();
  };
  const draw: Record<(typeof SEABED_CLASSES)[number], () => void> = {
    unknown: () => {
      c.font = '600 16px "Sofia Sans", sans-serif';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText('?', 12, 13);
    },
    mud: () => [[7, 6], [18, 14], [7, 21]].forEach(([x, y]) => dash(x!, y!)),
    sand: () => [[4, 4], [16, 4], [10, 12], [22, 12], [4, 20], [16, 20]].forEach(([x, y]) => dot(x!, y!)),
    muddySand: () => {
      dash(8, 6);
      dash(17, 18);
      dot(19, 6);
      dot(5, 18);
    },
    coarse: () => [[6, 6], [18, 17]].forEach(([x, y]) => ring(x!, y!)),
    mixed: () => {
      ring(6, 6);
      dot(18, 6);
      dot(6, 18);
      ring(18, 18);
    },
    rock: () => {
      for (const [x, y] of [[6, 6], [18, 18]] as const) {
        c.beginPath();
        c.moveTo(x - 4, y);
        c.lineTo(x + 4, y);
        c.moveTo(x, y - 4);
        c.lineTo(x, y + 4);
        c.stroke();
      }
    },
  }; // prettier-ignore
  SEABED_CLASSES.forEach((name, i) => {
    c.save();
    c.translate(i * SYMBOL, 0);
    draw[name]();
    c.restore();
  });
  return canvas;
}
