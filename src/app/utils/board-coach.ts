import { Chess, type Color, type PieceSymbol, type Square } from 'chess.js';
import type { Key } from 'chessground/types';
import type { BoardShape } from './pgn-annotations';

export interface VulnerablePiecesAnalysis {
  ownAtRisk: Key[];
  enemyTargets: Key[];
  shapes: BoardShape[];
}

export interface KingZoneAnalysis {
  kingSquare: Key | null;
  escapeSquares: Key[];
  controlledSquares: Key[];
  shapes: BoardShape[];
}

const PIECE_VALUES: Record<PieceSymbol, number> = {
  p: 1,
  n: 3,
  b: 3,
  r: 5,
  q: 9,
  k: 100,
};

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'] as const;

export function analyzeVulnerablePieces(fen: string, perspective: 'white' | 'black'): VulnerablePiecesAnalysis {
  const chess = new Chess();
  try {
    chess.load(fen);
  } catch {
    return { ownAtRisk: [], enemyTargets: [], shapes: [] };
  }

  const myColor: Color = perspective === 'white' ? 'w' : 'b';
  const ownAtRisk: Key[] = [];
  const enemyTargets: Key[] = [];
  const shapes: BoardShape[] = [];

  for (const row of chess.board()) {
    for (const piece of row) {
      if (!piece || piece.type === 'k') continue;

      const sq = piece.square;
      const enemyColor: Color = piece.color === 'w' ? 'b' : 'w';
      const attackers = chess.attackers(sq, enemyColor);
      if (attackers.length === 0) continue;

      const defenders = chess.attackers(sq, piece.color);
      const myValue = PIECE_VALUES[piece.type];
      const attackedByCheaperPiece = attackers.some((attackerSq) => {
        const attacker = chess.get(attackerSq);
        return attacker ? PIECE_VALUES[attacker.type] < myValue : false;
      });

      const isVulnerable = defenders.length === 0 || attackers.length > defenders.length || attackedByCheaperPiece;
      if (!isVulnerable) continue;

      if (piece.color === myColor) {
        ownAtRisk.push(sq as Key);
        shapes.push({ orig: sq as Key, brush: 'red' });
      } else {
        enemyTargets.push(sq as Key);
        shapes.push({ orig: sq as Key, brush: 'yellow' });
      }
    }
  }

  return { ownAtRisk, enemyTargets, shapes };
}

export function analyzeKingZone(fen: string, targetKingColor: 'white' | 'black'): KingZoneAnalysis {
  const chess = new Chess();
  try {
    chess.load(fen);
  } catch {
    return { kingSquare: null, escapeSquares: [], controlledSquares: [], shapes: [] };
  }

  const kingColor: Color = targetKingColor === 'white' ? 'w' : 'b';
  const attackerColor: Color = kingColor === 'w' ? 'b' : 'w';
  const kingSq = chess.findPiece({ type: 'k', color: kingColor })[0];
  if (!kingSq) {
    return { kingSquare: null, escapeSquares: [], controlledSquares: [], shapes: [] };
  }

  const fileIdx = FILES.indexOf(kingSq[0] as (typeof FILES)[number]);
  const rankNum = Number(kingSq[1]);

  // Remove the target king temporarily so x-ray sliding attacks through the king are detected accurately.
  const probe = new Chess(fen);
  probe.remove(kingSq);

  const escapeSquares: Key[] = [];
  const controlledSquares: Key[] = [];
  const shapes: BoardShape[] = [];

  for (let df = -1; df <= 1; df += 1) {
    for (let dr = -1; dr <= 1; dr += 1) {
      if (df === 0 && dr === 0) continue;
      const nf = fileIdx + df;
      const nr = rankNum + dr;
      if (nf < 0 || nf > 7 || nr < 1 || nr > 8) continue;

      const adjSq = `${FILES[nf]}${nr}` as Square;
      const occupant = chess.get(adjSq);
      if (occupant && occupant.color === kingColor) {
        continue;
      }

      const isControlled = probe.isAttacked(adjSq, attackerColor);
      if (isControlled) {
        controlledSquares.push(adjSq as Key);
        shapes.push({ orig: adjSq as Key, brush: 'red' });
      } else {
        escapeSquares.push(adjSq as Key);
        shapes.push({ orig: adjSq as Key, brush: 'blue' });
      }
    }
  }

  return {
    kingSquare: kingSq as Key,
    escapeSquares,
    controlledSquares,
    shapes,
  };
}
