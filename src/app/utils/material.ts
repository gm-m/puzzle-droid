export type MaterialPiece = 'q' | 'r' | 'b' | 'n' | 'p';

export interface SideMaterial {
  captured: MaterialPiece[];
  advantage: number;
}

export interface MaterialBalance {
  white: SideMaterial;
  black: SideMaterial;
}

const STARTING_COUNTS: Record<MaterialPiece, number> = { q: 1, r: 2, b: 2, n: 2, p: 8 };
const PIECE_VALUES: Record<MaterialPiece, number> = { q: 9, r: 5, b: 3, n: 3, p: 1 };
const PIECE_ORDER: MaterialPiece[] = ['q', 'r', 'b', 'n', 'p'];

export function computeMaterial(fen: string): MaterialBalance {
  const placement = fen.split(' ')[0] ?? '';
  const whiteCount: Record<MaterialPiece, number> = { q: 0, r: 0, b: 0, n: 0, p: 0 };
  const blackCount: Record<MaterialPiece, number> = { q: 0, r: 0, b: 0, n: 0, p: 0 };

  for (const ch of placement) {
    const lower = ch.toLowerCase();
    if (lower === 'q' || lower === 'r' || lower === 'b' || lower === 'n' || lower === 'p') {
      if (ch === lower) blackCount[lower]++;
      else whiteCount[lower]++;
    }
  }

  let whiteScore = 0;
  let blackScore = 0;
  const whiteCaptured: MaterialPiece[] = [];
  const blackCaptured: MaterialPiece[] = [];

  for (const piece of PIECE_ORDER) {
    whiteScore += whiteCount[piece] * PIECE_VALUES[piece];
    blackScore += blackCount[piece] * PIECE_VALUES[piece];

    const missingBlack = Math.max(0, STARTING_COUNTS[piece] - blackCount[piece]);
    for (let i = 0; i < missingBlack; i++) whiteCaptured.push(piece);

    const missingWhite = Math.max(0, STARTING_COUNTS[piece] - whiteCount[piece]);
    for (let i = 0; i < missingWhite; i++) blackCaptured.push(piece);
  }

  const diff = whiteScore - blackScore;
  return {
    white: { captured: whiteCaptured, advantage: diff > 0 ? diff : 0 },
    black: { captured: blackCaptured, advantage: diff < 0 ? -diff : 0 },
  };
}
