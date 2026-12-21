import type { Key } from 'chessground/types';

export type BoardShapeBrush = 'green' | 'blue' | 'yellow' | 'red';

export interface BoardShape {
  orig: Key;
  dest?: Key;
  brush: BoardShapeBrush;
  lineWidth?: number;
  label?: string;
}

export interface ParsedPgnComment {
  text: string;
  shapes: BoardShape[];
}

const SQUARE_RE = /^[a-h][1-8]$/;
const COMMAND_TAG_RE = /\[%([a-zA-Z0-9_-]+)\s+([^\]]*)\]/g;

const BRUSH_MAP: Record<string, BoardShapeBrush> = {
  G: 'green',
  R: 'red',
  B: 'blue',
  Y: 'yellow',
};

function parseBrushAndRest(token: string): { brush: BoardShapeBrush; rest: string } {
  const first = token[0]?.toUpperCase() ?? '';
  if (first in BRUSH_MAP) {
    return { brush: BRUSH_MAP[first], rest: token.slice(1) };
  }
  return { brush: 'green', rest: token };
}

export function parsePgnComment(raw: string | undefined | null): ParsedPgnComment {
  if (!raw) {
    return { text: '', shapes: [] };
  }

  const shapes: BoardShape[] = [];
  const cleaned = raw.replace(COMMAND_TAG_RE, (_match, rawTag: string, rawPayload: string) => {
    const tag = rawTag.toLowerCase();
    const tokens = rawPayload
      .split(',')
      .map((item) => item.trim())
      .filter((item) => item.length > 0);

    if (tag === 'cal') {
      for (const token of tokens) {
        const { brush, rest } = parseBrushAndRest(token);
        if (rest.length === 4) {
          const orig = rest.slice(0, 2).toLowerCase();
          const dest = rest.slice(2, 4).toLowerCase();
          if (SQUARE_RE.test(orig) && SQUARE_RE.test(dest)) {
            shapes.push({ orig: orig as Key, dest: dest as Key, brush });
          }
        }
      }
    } else if (tag === 'csl') {
      for (const token of tokens) {
        const { brush, rest } = parseBrushAndRest(token);
        const sq = rest.toLowerCase();
        if (SQUARE_RE.test(sq)) {
          shapes.push({ orig: sq as Key, brush });
        }
      }
    }

    return '';
  });

  const text = cleaned
    .split('\n')
    .map((line) => line.replace(/[ \t]{2,}/g, ' ').trim())
    .filter((line, index, arr) => line.length > 0 || (index > 0 && index < arr.length - 1 && arr[index - 1].length > 0))
    .join('\n')
    .trim();

  return { text, shapes };
}
