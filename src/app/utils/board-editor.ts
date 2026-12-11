import { Chess, validateFen } from 'chess.js';

export type EditorPieceChar = 'K' | 'Q' | 'R' | 'B' | 'N' | 'P' | 'k' | 'q' | 'r' | 'b' | 'n' | 'p';

export interface CastlingRights {
  K: boolean;
  Q: boolean;
  k: boolean;
  q: boolean;
}

export const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'] as const;
export const RANKS = [8, 7, 6, 5, 4, 3, 2, 1] as const;

export function fenToBoardGrid(fen: string): Map<string, EditorPieceChar> {
  const grid = new Map<string, EditorPieceChar>();
  const placement = fen.trim().split(/\s+/)[0] ?? '';
  const rows = placement.split('/');
  if (rows.length !== 8) return grid;

  for (let r = 0; r < 8; r++) {
    let f = 0;
    for (const ch of rows[r]) {
      const digit = Number(ch);
      if (Number.isInteger(digit) && digit >= 1 && digit <= 8) {
        f += digit;
      } else if (f < 8 && /^[KQRBNPkqrbnp]$/.test(ch)) {
        grid.set(`${FILES[f]}${8 - r}`, ch as EditorPieceChar);
        f++;
      }
    }
  }
  return grid;
}

export function fenToCastling(fen: string): CastlingRights {
  const field = fen.trim().split(/\s+/)[2] ?? '';
  return {
    K: field.includes('K'),
    Q: field.includes('Q'),
    k: field.includes('k'),
    q: field.includes('q'),
  };
}

export function boardGridToFen(
  grid: ReadonlyMap<string, EditorPieceChar>,
  turn: 'w' | 'b',
  castling: CastlingRights,
): string {
  const rows: string[] = [];
  for (const rank of RANKS) {
    let empty = 0;
    let row = '';
    for (const file of FILES) {
      const piece = grid.get(`${file}${rank}`);
      if (!piece) {
        empty++;
      } else {
        if (empty > 0) {
          row += String(empty);
          empty = 0;
        }
        row += piece;
      }
    }
    if (empty > 0) row += String(empty);
    rows.push(row);
  }

  let castleStr = '';
  if (castling.K && grid.get('e1') === 'K' && grid.get('h1') === 'R') castleStr += 'K';
  if (castling.Q && grid.get('e1') === 'K' && grid.get('a1') === 'R') castleStr += 'Q';
  if (castling.k && grid.get('e8') === 'k' && grid.get('h8') === 'r') castleStr += 'k';
  if (castling.q && grid.get('e8') === 'k' && grid.get('a8') === 'r') castleStr += 'q';

  return `${rows.join('/')} ${turn} ${castleStr || '-'} - 0 1`;
}

export function validateEditorFen(fen: string): { ok: boolean; error?: string } {
  const checked = validateFen(fen);
  if (!checked.ok) {
    return { ok: false, error: checked.error || 'Posizione FEN non valida.' };
  }
  try {
    const chess = new Chess(fen);
    const nonMovingColor = chess.turn() === 'w' ? 'b' : 'w';
    const opponentKingSquare = chess
      .board()
      .flat()
      .find((sq) => sq && sq.type === 'k' && sq.color === nonMovingColor)?.square;
    if (opponentKingSquare && chess.isAttacked(opponentKingSquare, chess.turn())) {
      return { ok: false, error: 'Il re non al tratto non può essere sotto scacco.' };
    }
    return { ok: true };
  } catch {
    return { ok: false, error: 'Posizione non legale.' };
  }
}
