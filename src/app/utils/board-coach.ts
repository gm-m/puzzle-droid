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

export interface PieceFocusAnalysis {
  square: Key;
  type: PieceSymbol;
  pieceName: string;
  attacks: Key[];
  defends: Key[];
  shapes: BoardShape[];
  summary: string;
}

export interface ProgressiveHint {
  level: 1 | 2 | 3 | 4;
  title: string;
  message: string;
  hintSquare: Key | null;
  shapes: BoardShape[];
}

const PIECE_NAMES_IT: Record<PieceSymbol, string> = {
  p: 'Pedone',
  n: 'Cavallo',
  b: 'Alfiere',
  r: 'Torre',
  q: 'Donna',
  k: 'Re',
};

const PIECE_VALUES: Record<PieceSymbol, number> = {
  p: 1,
  n: 3,
  b: 3,
  r: 5,
  q: 9,
  k: 100,
};

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'] as const;

/** Material `side` wins by starting the best exchange on `square`; consumes the pieces of `chess`. */
function exchangeGain(chess: Chess, square: Square, side: Color, targetValue: number): number {
  const attackers = chess.attackers(square, side).map((from) => ({ from, value: PIECE_VALUES[chess.get(from)!.type] }));
  if (attackers.length === 0) return 0;
  const cheapest = attackers.reduce((best, attacker) => (attacker.value < best.value ? attacker : best));
  chess.remove(cheapest.from);
  return Math.max(0, targetValue - exchangeGain(chess, square, side === 'w' ? 'b' : 'w', cheapest.value));
}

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

      if (exchangeGain(new Chess(fen), sq, enemyColor, PIECE_VALUES[piece.type]) <= 0) continue;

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

export function flipFenForNullMove(fen: string): string | null {
  const chess = new Chess();
  try {
    chess.load(fen);
  } catch {
    return null;
  }

  if (chess.isCheck() || chess.isGameOver()) {
    return null;
  }

  const parts = chess.fen().trim().split(/\s+/);
  if (parts.length < 4) {
    return null;
  }

  parts[1] = parts[1] === 'w' ? 'b' : 'w';
  parts[3] = '-';
  const flippedFen = parts.join(' ');

  const probe = new Chess();
  try {
    probe.load(flippedFen);
  } catch {
    return null;
  }

  return flippedFen;
}

export function analyzePieceFocus(fen: string, square: Key): PieceFocusAnalysis | null {
  const chess = new Chess();
  try {
    chess.load(fen);
  } catch {
    return null;
  }

  const piece = chess.get(square as Square);
  if (!piece) {
    return null;
  }

  const attacks: Key[] = [];
  const defends: Key[] = [];
  const shapes: BoardShape[] = [{ orig: square, brush: 'yellow' }];

  for (const row of chess.board()) {
    for (const target of row) {
      if (!target || target.square === square) continue;
      if (target.type === 'k' && target.color === piece.color) continue;
      const targetAttackers = chess.attackers(target.square, piece.color);
      if (!targetAttackers.includes(square as Square)) continue;

      const targetKey = target.square as Key;
      if (target.color === piece.color) {
        defends.push(targetKey);
        shapes.push({ orig: square, dest: targetKey, brush: 'blue', lineWidth: 7 });
      } else {
        attacks.push(targetKey);
        shapes.push({ orig: square, dest: targetKey, brush: 'red', lineWidth: 8 });
      }
    }
  }

  const pieceName = PIECE_NAMES_IT[piece.type];
  const parts: string[] = [];
  if (attacks.length > 0) parts.push(`attacca ${attacks.join(', ')}`);
  if (defends.length > 0) parts.push(`difende ${defends.join(', ')}`);

  return {
    square,
    type: piece.type,
    pieceName,
    attacks,
    defends,
    shapes,
    summary: parts.length > 0
      ? `${pieceName} ${square}: ${parts.join(' · ')}`
      : `${pieceName} ${square}: nessun attacco o difesa diretta`,
  };
}

export interface ProgressiveHintInput {
  fen: string;
  expectedUci: string;
  level: 1 | 2 | 3 | 4;
  themes?: string[];
  commentText?: string;
}

export function buildProgressiveHint(input: ProgressiveHintInput): ProgressiveHint | null {
  const { fen, expectedUci, level, themes = [], commentText = '' } = input;
  if (expectedUci.length < 4) {
    return null;
  }

  const from = expectedUci.slice(0, 2) as Key;
  const to = expectedUci.slice(2, 4) as Key;
  const promoChar = expectedUci.slice(4, 5).toLowerCase();
  const promotion =
    promoChar === 'q' || promoChar === 'r' || promoChar === 'b' || promoChar === 'n'
      ? (promoChar as 'q' | 'r' | 'b' | 'n')
      : undefined;

  const chess = new Chess();
  try {
    chess.load(fen);
  } catch {
    return null;
  }

  const enemyColor: Color = chess.turn() === 'w' ? 'b' : 'w';
  const enemyKingSq = chess.findPiece({ type: 'k', color: enemyColor })[0] as Key | undefined;

  let played;
  try {
    played = chess.move({ from, to, promotion });
  } catch {
    return null;
  }
  if (!played) {
    return null;
  }

  const pieceName = PIECE_NAMES_IT[played.piece];
  const isMate = chess.isCheckmate();
  const isCheck = chess.isCheck();
  const capturedName = played.captured ? PIECE_NAMES_IT[played.captured] : null;
  const isPromotion = Boolean(played.promotion);
  const isCastle = played.san === 'O-O' || played.san === 'O-O-O';

  if (level === 1) {
    let message: string;
    if (themes.length > 0) {
      message = `Tema chiave: ${themes.join(' · ')}.`;
    } else if (isMate) {
      message = 'Cerca una rete di scacco matto.';
    } else if (isCheck) {
      message = 'Cerca una mossa forzante con scacco.';
    } else if (capturedName) {
      message = 'Cerca una cattura tattica o un guadagno di materiale.';
    } else if (isPromotion) {
      message = 'Sfrutta la spinta del pedone verso la promozione.';
    } else if (isCastle) {
      message = 'Metti al sicuro il Re e collega le Torri.';
    } else {
      message = 'Cerca una mossa silenziosa che migliora la coordinazione o limita il Re avversario.';
    }
    return {
      level: 1,
      title: 'Tema / Obiettivo',
      message,
      hintSquare: null,
      shapes: [],
    };
  }

  if (level === 2) {
    if (capturedName) {
      return {
        level: 2,
        title: 'Bersaglio chiave',
        message: `Osserva il bersaglio: ${capturedName} su ${to}.`,
        hintSquare: null,
        shapes: [{ orig: to, brush: 'red' }],
      };
    }
    if ((isCheck || isMate) && enemyKingSq) {
      return {
        level: 2,
        title: 'Bersaglio chiave',
        message: `Concentrati sul Re avversario su ${enemyKingSq} e sulle sue case di fuga.`,
        hintSquare: null,
        shapes: [{ orig: enemyKingSq, brush: 'red' }],
      };
    }
    if (isPromotion) {
      return {
        level: 2,
        title: 'Casa chiave',
        message: `La casa di promozione decisiva è ${to}.`,
        hintSquare: null,
        shapes: [{ orig: to, brush: 'yellow' }],
      };
    }
    return {
      level: 2,
      title: 'Casa chiave',
      message: `Guarda la casa ${to}: controllarla o occuparla è decisivo.`,
      hintSquare: null,
      shapes: [{ orig: to, brush: 'blue' }],
    };
  }

  if (level === 3) {
    return {
      level: 3,
      title: 'Pezzo da muovere',
      message: `Muovi: ${pieceName} in ${from}.`,
      hintSquare: from,
      shapes: [{ orig: from, brush: 'yellow' }],
    };
  }

  const trimmedComment = commentText.trim();
  const fallbackExplanation = isMate
    ? `${played.san} dà scacco matto!`
    : isCheck
      ? `${played.san} dà scacco e guida l'attacco.`
      : capturedName
        ? `${played.san} cattura ${capturedName} in ${to}.`
        : `${played.san} è la mossa chiave della linea.`;

  return {
    level: 4,
    title: `Mossa: ${played.san}`,
    message: trimmedComment || fallbackExplanation,
    hintSquare: from,
    shapes: [{ orig: from, dest: to, brush: 'green', lineWidth: 10 }],
  };
}
