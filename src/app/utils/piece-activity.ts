import { Chess, SQUARES, type Color, type PieceSymbol, type Square } from 'chess.js';
import type { Key } from 'chessground/types';
import type { BoardShape } from './pgn-annotations';

type ActivePiece = Exclude<PieceSymbol, 'p' | 'k'>;

export type InactivityReason = 'closedFile' | 'blockedByPawns' | 'lowMobility' | 'undeveloped';

export interface PieceActivity {
  square: Key;
  type: ActivePiece;
  color: 'white' | 'black';
  /** 0 (stuck) to 100 (fully active), relative to what the piece type can reach. */
  score: number;
  reason?: InactivityReason;
}

export interface PieceActivityAnalysis {
  pieces: PieceActivity[];
  inactive: PieceActivity[];
  undeveloped: PieceActivity[];
  whiteAvg: number;
  blackAvg: number;
  shapes: BoardShape[];
}

const VALUES: Record<PieceSymbol, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };
/** Safe moves of a fully active piece, on a crowded board and in an endgame. */
const FULL_MOBILITY: Record<ActivePiece, [crowded: number, open: number]> = { n: [5, 6], b: [6, 9], r: [4, 10], q: [8, 16] };
const HOME_SQUARES: Record<Color, string[]> = { w: ['b1', 'g1', 'c1', 'f1'], b: ['b8', 'g8', 'c8', 'f8'] };
const CENTER: string[] = ['d4', 'e4', 'd5', 'e5'];
const INACTIVE_MAX_SCORE = 40;
const MAX_INACTIVE_PER_SIDE = 2;
const OPENING_MOVES = 10;
const OPENING_PIECES = 11;
const ALL_PIECES = 14;

function squareColorParity(sq: Square): number {
  return (sq.charCodeAt(0) - 97 + Number(sq[1])) % 2;
}

export function analyzePieceActivity(fen: string, perspective: 'white' | 'black'): PieceActivityAnalysis {
  const chess = new Chess();
  try {
    chess.load(fen);
  } catch {
    return { pieces: [], inactive: [], undeveloped: [], whiteAvg: 0, blackAvg: 0, shapes: [] };
  }

  const board = chess.board().flat().filter((piece) => piece !== null);
  const officers = board.filter((piece) => piece.type !== 'p' && piece.type !== 'k');
  const isOpening = Number(fen.trim().split(/\s+/)[5] ?? 1) <= OPENING_MOVES && officers.length >= OPENING_PIECES;
  const pawnsByColor = {
    w: board.filter((piece) => piece.type === 'p' && piece.color === 'w'),
    b: board.filter((piece) => piece.type === 'p' && piece.color === 'b'),
  };
  const files = {
    w: new Set(pawnsByColor.w.map((piece) => piece.square[0])),
    b: new Set(pawnsByColor.b.map((piece) => piece.square[0])),
  };
  const attacks = {
    w: new Map(SQUARES.map((square) => [square, chess.attackers(square, 'w')])),
    b: new Map(SQUARES.map((square) => [square, chess.attackers(square, 'b')])),
  };

  const crowding = Math.min(1, officers.length / ALL_PIECES);
  const pieces = officers.map(({ square, type, color }): PieceActivity => {
    const enemy: Color = color === 'w' ? 'b' : 'w';
    const reached = SQUARES.filter((target) => attacks[color].get(target)!.includes(square));
    const safeMoves = reached.filter(
      (target) =>
        chess.get(target)?.color !== color &&
        attacks[enemy].get(target)!.every((attacker) => VALUES[chess.get(attacker)!.type] >= VALUES[type]),
    ).length;
    const [crowded, open] = FULL_MOBILITY[type as ActivePiece];
    const mobility = Math.min(1, safeMoves / (open + (crowded - open) * crowding));
    const isConnected = attacks[color].get(square)!.some((defender) => ['r', 'q'].includes(chess.get(defender)!.type));
    const controlled = [square, ...reached.filter((target) => chess.get(target)?.color !== color)];
    const placement = type === 'r' && isConnected ? 1 : piecePlacement(square, type as ActivePiece, color, controlled, files);
    const score = Math.round(70 * mobility + 30 * placement);

    let reason: InactivityReason = 'lowMobility';
    if (type === 'r' && files[color].has(square[0])) {
      reason = 'closedFile';
    } else if (type === 'b') {
      const bishopParity = squareColorParity(square);
      const sameColorPawns = pawnsByColor[color].filter((p) => squareColorParity(p.square) === bishopParity).length;
      if (sameColorPawns >= 3) reason = 'blockedByPawns';
    }

    return {
      square: square as Key,
      type: type as ActivePiece,
      color: color === 'w' ? 'white' : 'black',
      score,
      reason,
    };
  });

  // Early on, a low score only means the piece has not been developed yet.
  const undeveloped = isOpening
    ? pieces
        .filter((piece) => HOME_SQUARES[piece.color === 'white' ? 'w' : 'b'].includes(piece.square) && (piece.type === 'n' || piece.type === 'b'))
        .map((piece) => ({ ...piece, reason: 'undeveloped' as const }))
    : [];
  const candidates = isOpening ? [] : pieces.filter((piece) => piece.score <= INACTIVE_MAX_SCORE);
  const inactive = (['white', 'black'] as const).flatMap((color) =>
    candidates
      .filter((piece) => piece.color === color)
      .sort((a, b) => a.score - b.score)
      .slice(0, MAX_INACTIVE_PER_SIDE),
  );

  const avgFor = (color: 'white' | 'black') => {
    const group = pieces.filter((p) => p.color === color);
    return group.length ? Math.round(group.reduce((sum, p) => sum + p.score, 0) / group.length) : 0;
  };

  const shapes: BoardShape[] = isOpening
    ? undeveloped.map((piece) => ({
        orig: piece.square,
        brush: piece.color === perspective ? 'yellow' : 'blue',
      }))
    : inactive.map((piece) => ({
        orig: piece.square,
        brush: piece.color === perspective ? 'yellow' : 'blue',
        label: String(piece.score),
      }));

  return {
    pieces,
    inactive,
    undeveloped,
    whiteAvg: avgFor('white'),
    blackAvg: avgFor('black'),
    shapes,
  };
}

function piecePlacement(
  square: Square,
  type: ActivePiece,
  color: Color,
  controlled: Square[],
  files: Record<Color, Set<string>>,
): number {
  const rank = color === 'w' ? Number(square[1]) : 9 - Number(square[1]);
  if (type === 'r') {
    if (rank === 7) return 1;
    if (files[color].has(square[0])) return 0;
    return files[color === 'w' ? 'b' : 'w'].has(square[0]) ? 0.6 : 1;
  }
  const advance = Math.min(1, (rank - 1) / 4);
  const centerControl = Math.min(1, controlled.filter((target) => CENTER.includes(target)).length / 2);
  return (advance + centerControl) / 2;
}
