import { Chess, type Color, type PieceSymbol, type Square } from 'chess.js';
import type { Key } from 'chessground/types';
import type { TranslationKey } from '../i18n/i18n.service';
import type { EngineLine, EngineScore } from '../models/engine.models';
import { winProbabilityFromScore } from './eval-guess';
import { analyzePawnStructure } from './pawn-structure';
import { analyzePieceActivity, type PieceActivity } from './piece-activity';
import type { BoardShape } from './pgn-annotations';
import { asCentipawns } from './training-chess';

export interface VulnerablePiecesAnalysis {
  ownAtRisk: Key[];
  enemyTargets: Key[];
  undefendedOwn: Key[];
  undefendedEnemy: Key[];
  shapes: BoardShape[];
  looseShapes: BoardShape[];
}

export type PawnShieldStatus = 'intact' | 'weakened' | 'missing' | 'none';

export interface KingZoneAnalysis {
  kingSquare: Key | null;
  escapeSquares: Key[];
  controlledSquares: Key[];
  attackersCount: number;
  defendersCount: number;
  pawnShield: PawnShieldStatus;
  openFiles: string[];
  shapes: BoardShape[];
}

export interface PieceFocusAnalysis {
  square: Key;
  type: PieceSymbol;
  pieceName: string;
  attacks: Key[];
  defends: Key[];
  attackedBy: Key[];
  defendedBy: Key[];
  xrays: Key[];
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

function isPinnedAwayFromTarget(chess: Chess, from: Square, target: Square, side: Color): boolean {
  const piece = chess.get(from);
  if (!piece || piece.type === 'k') return false;
  const kingSq = chess.findPiece({ type: 'k', color: side })[0];
  if (!kingSq) return false;

  const probe = new Chess(chess.fen());
  probe.remove(from);
  probe.put(piece, target);
  const enemy: Color = side === 'w' ? 'b' : 'w';
  return probe.isAttacked(kingSq, enemy);
}

/** Material `side` wins by starting the best exchange on `square`; consumes the pieces of `chess`. */
function exchangeGain(chess: Chess, square: Square, side: Color, targetValue: number): number {
  const attackers = chess
    .attackers(square, side)
    .filter((from) => !isPinnedAwayFromTarget(chess, from, square, side))
    .map((from) => ({ from, value: PIECE_VALUES[chess.get(from)!.type] }));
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
    return { ownAtRisk: [], enemyTargets: [], undefendedOwn: [], undefendedEnemy: [], shapes: [], looseShapes: [] };
  }

  const myColor: Color = perspective === 'white' ? 'w' : 'b';
  const ownAtRisk: Key[] = [];
  const enemyTargets: Key[] = [];
  const undefendedOwn: Key[] = [];
  const undefendedEnemy: Key[] = [];
  const shapes: BoardShape[] = [];
  const looseShapes: BoardShape[] = [];

  for (const row of chess.board()) {
    for (const piece of row) {
      if (!piece || piece.type === 'k') continue;

      const sq = piece.square;
      const enemyColor: Color = piece.color === 'w' ? 'b' : 'w';
      const attackers = chess.attackers(sq, enemyColor).filter((from) => !isPinnedAwayFromTarget(chess, from, sq, enemyColor));

      if (attackers.length > 0 && exchangeGain(new Chess(fen), sq, enemyColor, PIECE_VALUES[piece.type]) > 0) {
        if (piece.color === myColor) {
          ownAtRisk.push(sq as Key);
          shapes.push({ orig: sq as Key, brush: 'red' });
        } else {
          enemyTargets.push(sq as Key);
          shapes.push({ orig: sq as Key, brush: 'yellow' });
        }
        continue;
      }

      // Unattacked undefended minor/major pieces are classic tactical loose-piece targets.
      if (piece.type !== 'p') {
        const defenders = chess.attackers(sq, piece.color).filter((from) => !isPinnedAwayFromTarget(chess, from, sq, piece.color));
        if (defenders.length === 0) {
          if (piece.color === myColor) {
            undefendedOwn.push(sq as Key);
          } else {
            undefendedEnemy.push(sq as Key);
          }
          looseShapes.push({ orig: sq as Key, brush: 'blue' });
        }
      }
    }
  }

  return { ownAtRisk, enemyTargets, undefendedOwn, undefendedEnemy, shapes, looseShapes };
}

export function analyzeKingZone(fen: string, targetKingColor: 'white' | 'black'): KingZoneAnalysis {
  const chess = new Chess();
  try {
    chess.load(fen);
  } catch {
    return {
      kingSquare: null,
      escapeSquares: [],
      controlledSquares: [],
      attackersCount: 0,
      defendersCount: 0,
      pawnShield: 'none',
      openFiles: [],
      shapes: [],
    };
  }

  const kingColor: Color = targetKingColor === 'white' ? 'w' : 'b';
  const attackerColor: Color = kingColor === 'w' ? 'b' : 'w';
  const kingSq = chess.findPiece({ type: 'k', color: kingColor })[0];
  if (!kingSq) {
    return {
      kingSquare: null,
      escapeSquares: [],
      controlledSquares: [],
      attackersCount: 0,
      defendersCount: 0,
      pawnShield: 'none',
      openFiles: [],
      shapes: [],
    };
  }

  const fileIdx = FILES.indexOf(kingSq[0] as (typeof FILES)[number]);
  const rankNum = Number(kingSq[1]);

  // Remove the target king temporarily so x-ray sliding attacks through the king are detected accurately.
  const probe = new Chess(fen);
  probe.remove(kingSq);

  const escapeSquares: Key[] = [];
  const controlledSquares: Key[] = [];
  const shapes: BoardShape[] = [];
  const zoneAttackers = new Set<Square>(chess.attackers(kingSq, attackerColor));
  const zoneDefenders = new Set<Square>();

  for (let df = -1; df <= 1; df += 1) {
    for (let dr = -1; dr <= 1; dr += 1) {
      if (df === 0 && dr === 0) continue;
      const nf = fileIdx + df;
      const nr = rankNum + dr;
      if (nf < 0 || nf > 7 || nr < 1 || nr > 8) continue;

      const adjSq = `${FILES[nf]}${nr}` as Square;
      for (const att of probe.attackers(adjSq, attackerColor)) {
        zoneAttackers.add(att);
      }
      for (const def of chess.attackers(adjSq, kingColor)) {
        if (def !== kingSq) zoneDefenders.add(def);
      }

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

  // Evaluate pawn shield when king is on the back two ranks.
  let pawnShield: PawnShieldStatus = 'none';
  const shieldBackRanks = kingColor === 'w' ? [1, 2] : [7, 8];
  if (shieldBackRanks.includes(rankNum)) {
    const dir = kingColor === 'w' ? 1 : -1;
    const shieldFiles: number[] = [];
    for (let df = -1; df <= 1; df += 1) {
      const nf = fileIdx + df;
      if (nf >= 0 && nf <= 7) shieldFiles.push(nf);
    }
    let shielded = 0;
    for (const nf of shieldFiles) {
      const r1 = rankNum + dir;
      const r2 = rankNum + 2 * dir;
      const hasPawn =
        (r1 >= 1 && r1 <= 8 && chess.get(`${FILES[nf]}${r1}` as Square)?.type === 'p' && chess.get(`${FILES[nf]}${r1}` as Square)?.color === kingColor) ||
        (r2 >= 1 && r2 <= 8 && chess.get(`${FILES[nf]}${r2}` as Square)?.type === 'p' && chess.get(`${FILES[nf]}${r2}` as Square)?.color === kingColor);
      if (hasPawn) shielded += 1;
    }
    if (shielded === shieldFiles.length) pawnShield = 'intact';
    else if (shielded >= Math.max(1, shieldFiles.length - 1)) pawnShield = 'weakened';
    else pawnShield = 'missing';
  }

  // Check files near the king without friendly pawns (open or semi-open toward king).
  const friendlyPawnFiles = new Set<string>();
  for (const row of chess.board()) {
    for (const p of row) {
      if (p && p.type === 'p' && p.color === kingColor) {
        friendlyPawnFiles.add(p.square[0]);
      }
    }
  }
  const openFiles: string[] = [];
  for (let df = -1; df <= 1; df += 1) {
    const nf = fileIdx + df;
    if (nf < 0 || nf > 7) continue;
    const f = FILES[nf];
    if (!friendlyPawnFiles.has(f)) openFiles.push(f);
  }

  return {
    kingSquare: kingSq as Key,
    escapeSquares,
    controlledSquares,
    attackersCount: zoneAttackers.size,
    defendersCount: zoneDefenders.size,
    pawnShield,
    openFiles,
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

function findXrayTargets(chess: Chess, square: Square, type: PieceSymbol, color: Color): Key[] {
  const dirs: [number, number][] = [];
  if (type === 'b' || type === 'q') dirs.push([1, 1], [1, -1], [-1, 1], [-1, -1]);
  if (type === 'r' || type === 'q') dirs.push([1, 0], [-1, 0], [0, 1], [0, -1]);
  if (dirs.length === 0) return [];

  const f0 = FILES.indexOf(square[0] as (typeof FILES)[number]);
  const r0 = Number(square[1]);
  const enemy: Color = color === 'w' ? 'b' : 'w';
  const xrays: Key[] = [];

  for (const [df, dr] of dirs) {
    let f = f0 + df;
    let r = r0 + dr;
    let blockerCount = 0;
    while (f >= 0 && f <= 7 && r >= 1 && r <= 8) {
      const sq = `${FILES[f]}${r}` as Square;
      const occupant = chess.get(sq);
      if (occupant) {
        if (blockerCount === 0) {
          blockerCount = 1;
        } else {
          if (occupant.color === enemy && (occupant.type === 'k' || occupant.type === 'q')) {
            xrays.push(sq as Key);
          }
          break;
        }
      }
      f += df;
      r += dr;
    }
  }
  return xrays;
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

  const enemyColor: Color = piece.color === 'w' ? 'b' : 'w';
  const attackedBy = chess.attackers(square as Square, enemyColor) as Key[];
  const defendedBy = chess.attackers(square as Square, piece.color) as Key[];
  for (const from of attackedBy) {
    shapes.push({ orig: from, dest: square, brush: 'red', lineWidth: 5 });
  }
  for (const from of defendedBy) {
    shapes.push({ orig: from, dest: square, brush: 'green', lineWidth: 5 });
  }

  const xrays = findXrayTargets(chess, square as Square, piece.type, piece.color);

  const pieceName = PIECE_NAMES_IT[piece.type];
  const parts: string[] = [];
  if (attacks.length > 0) parts.push(`attacca ${attacks.join(', ')}`);
  if (defends.length > 0) parts.push(`difende ${defends.join(', ')}`);
  if (attackedBy.length > 0) parts.push(`attaccato da ${attackedBy.join(', ')}`);
  if (defendedBy.length > 0) parts.push(`difeso da ${defendedBy.join(', ')}`);
  if (xrays.length > 0) parts.push(`raggi X su ${xrays.join(', ')}`);

  return {
    square,
    type: piece.type,
    pieceName,
    attacks,
    defends,
    attackedBy,
    defendedBy,
    xrays,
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

export type CoachTranslateFn = (key: TranslationKey, params?: Record<string, string | number>) => string;

export interface CoachLocalOptions {
  fen: string;
  orientation: 'white' | 'black';
  showVulnerable: boolean;
  showInactive: boolean;
  showKingZone: boolean;
  targetKing: 'white' | 'black';
  showPieceFocus: boolean;
  selectedSquare: Key | null;
  showStructure: boolean;
  showAssistedPrompt: boolean;
  t: CoachTranslateFn;
}

export function analyzeCoachLocal(options: CoachLocalOptions): { shapes: BoardShape[]; summary: string } {
  const { fen, orientation, t } = options;
  const shapes: BoardShape[] = [];
  const parts: string[] = [];
  const pushList = (out: string[], key: TranslationKey, list: string[]) => {
    if (list.length > 0) out.push(t(key, { list: list.join(', ') }));
  };

  if (options.showVulnerable) {
    const vuln = analyzeVulnerablePieces(fen, orientation);
    shapes.push(...vuln.shapes, ...vuln.looseShapes);
    const sub: string[] = [];
    pushList(sub, 'ws.coach.targets', vuln.enemyTargets);
    pushList(sub, 'ws.coach.atRisk', vuln.ownAtRisk);
    pushList(sub, 'ws.coach.undefended', [...vuln.undefendedEnemy, ...vuln.undefendedOwn]);
    parts.push(sub.length > 0 ? sub.join(' · ') : t('ws.coach.noExposed'));
  }

  if (options.showInactive) {
    const activity = analyzePieceActivity(fen, orientation);
    shapes.push(...activity.shapes);
    const describe = (key: 'ws.coach.inactive' | 'ws.coach.undeveloped', pieces: PieceActivity[], withScore: boolean) => {
      for (const color of ['white', 'black'] as const) {
        const list = pieces
          .filter((piece) => piece.color === color)
          .map((piece) => {
            const reason =
              piece.reason === 'closedFile'
                ? ` · ${t('ws.coach.reason.closedFile')}`
                : piece.reason === 'blockedByPawns'
                  ? ` · ${t('ws.coach.reason.blockedByPawns')}`
                  : '';
            return `${t(`board.piece.${piece.type}`)} ${piece.square}${withScore ? ` (${piece.score}${reason})` : ''}`;
          });
        if (list.length > 0) {
          parts.push(t(key, { side: t(color === 'white' ? 'common.white' : 'common.black'), list: list.join(', ') }));
        }
      }
    };
    describe('ws.coach.undeveloped', activity.undeveloped, false);
    describe('ws.coach.inactive', activity.inactive, true);
    if (activity.undeveloped.length + activity.inactive.length === 0) parts.push(t('ws.coach.noInactive'));
    if (activity.pieces.length > 0 && activity.undeveloped.length === 0) {
      parts.push(t('ws.coach.activityAvg', { white: activity.whiteAvg, black: activity.blackAvg }));
    }
  }

  if (options.showKingZone) {
    const zone = analyzeKingZone(fen, options.targetKing);
    shapes.push(...zone.shapes);
    if (zone.kingSquare) {
      const kingName = t(options.targetKing === 'white' ? 'ws.coach.whiteKing' : 'ws.coach.blackKing');
      const details: string[] = [
        t('ws.coach.controlled', { count: zone.controlledSquares.length }),
        zone.escapeSquares.length > 0
          ? t('ws.coach.escapeSquares', { count: zone.escapeSquares.length, squares: zone.escapeSquares.join(', ') })
          : t('ws.coach.noEscape'),
      ];
      if (zone.attackersCount > 0) details.push(t('ws.coach.kingAttackers', { count: zone.attackersCount }));
      const shieldKey =
        zone.pawnShield === 'intact'
          ? 'ws.coach.shieldIntact'
          : zone.pawnShield === 'weakened'
            ? 'ws.coach.shieldWeakened'
            : zone.pawnShield === 'missing'
              ? 'ws.coach.shieldMissing'
              : null;
      if (shieldKey) details.push(t(shieldKey));
      if (zone.openFiles.length > 0 && zone.openFiles.length <= 2) {
        details.push(t('ws.coach.kingOpenFiles', { files: zone.openFiles.join(', ') }));
      }
      parts.push(`${kingName} (${zone.kingSquare}): ${details.join(' · ')}`);
    }
  }

  if (options.showPieceFocus) {
    const focus = options.selectedSquare ? analyzePieceFocus(fen, options.selectedSquare) : null;
    if (focus) {
      shapes.push(...focus.shapes);
      const relations: string[] = [];
      pushList(relations, 'ws.coach.attacks', focus.attacks);
      pushList(relations, 'ws.coach.defends', focus.defends);
      pushList(relations, 'ws.coach.attackedBy', focus.attackedBy);
      pushList(relations, 'ws.coach.defendedBy', focus.defendedBy);
      pushList(relations, 'ws.coach.xrays', focus.xrays);
      parts.push(
        `${t(`board.piece.${focus.type}`)} ${focus.square}: ${relations.join(' · ') || t('ws.coach.noRelations')}`,
      );
    } else {
      parts.push(t('ws.coach.tapPiece'));
    }
  }

  if (options.showStructure) {
    const st = analyzePawnStructure(fen);
    shapes.push(...st.shapes);
    const sub: string[] = [];
    pushList(sub, 'ws.coach.structurePassed', [...st.passed.white, ...st.passed.black]);
    pushList(sub, 'ws.coach.structureOutposts', [...st.outposts.white, ...st.outposts.black]);
    pushList(sub, 'ws.coach.structureIsolated', [...st.isolated.white, ...st.isolated.black]);
    pushList(sub, 'ws.coach.structureDoubled', [...st.doubled.white, ...st.doubled.black]);
    pushList(sub, 'ws.coach.structureOpenFiles', st.openFiles);
    parts.push(sub.length > 0 ? sub.join(' · ') : t('ws.coach.structureClean'));
  }

  if (options.showAssistedPrompt) {
    parts.push(t('ws.coach.assistedPrompt'));
  }

  return { shapes, summary: parts.join(' | ') };
}

export function formatCoachScore(score: EngineScore): string {
  if (score.type === 'mate') {
    return `M${score.value}`;
  }
  const pawns = score.value / 100;
  return `${pawns >= 0 ? '+' : ''}${pawns.toFixed(2)}`;
}

export function uciLineToSan(fen: string, ucis: string[]): string[] {
  const replay = new Chess();
  try {
    replay.load(fen);
  } catch {
    return [];
  }
  const sans: string[] = [];
  for (const uci of ucis) {
    if (uci.length < 4) break;
    const from = uci.slice(0, 2);
    const to = uci.slice(2, 4);
    const promotion = uci.length > 4 ? uci[4] : undefined;
    try {
      const move = replay.move({ from, to, promotion });
      if (!move) break;
      sans.push(move.san);
    } catch {
      break;
    }
  }
  return sans;
}

export function buildInCheckThreat(fen: string, t: CoachTranslateFn): { status: 'active' | 'unavailable'; shapes: BoardShape[]; summary: string } {
  const probe = new Chess();
  try {
    probe.load(fen);
  } catch {
    probe.reset();
  }
  if (probe.isCheck()) {
    const kingSq = probe.findPiece({ type: 'k', color: probe.turn() })[0];
    const enemy = probe.turn() === 'w' ? 'b' : 'w';
    const checkers = kingSq ? (probe.attackers(kingSq, enemy) as Key[]) : [];
    return {
      status: 'active',
      summary: t('ws.threat.inCheck'),
      shapes: kingSq
        ? checkers.map((from) => ({ orig: from, dest: kingSq as Key, brush: 'red', lineWidth: 10 }))
        : [],
    };
  }
  return { status: 'unavailable', summary: t('ws.threat.unavailable'), shapes: [] };
}

export function buildThreatLineResult(
  nullFen: string,
  line: EngineLine | null,
  baselineScore: EngineScore | null,
  t: CoachTranslateFn,
): { status: 'active' | 'unavailable'; shapes: BoardShape[]; summary: string } {
  const threatUci = line?.pv?.[0] ?? '';
  if (!line || !/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(threatUci)) {
    return { status: 'unavailable', summary: t('ws.threat.engineMissing'), shapes: [] };
  }
  const from = threatUci.slice(0, 2) as Key;
  const to = threatUci.slice(2, 4) as Key;
  const pvSans = uciLineToSan(nullFen, line.pv.slice(0, 3));
  const san = pvSans.length > 0 ? pvSans.join(' → ') : threatUci;
  const scoreText = formatCoachScore(line.score);

  let isQuietPlan = false;
  if (baselineScore && line.score.type !== 'mate') {
    const threatSideSign = nullFen.split(' ')[1] === 'w' ? 1 : -1;
    const baseWp = winProbabilityFromScore(baselineScore);
    const nullWp = winProbabilityFromScore(line.score);
    const wpGain = threatSideSign * (nullWp - baseWp);
    const cpGain = threatSideSign * (asCentipawns(line.score) - asCentipawns(baselineScore));
    if (wpGain < 0.1 && cpGain < 100) {
      isQuietPlan = true;
    }
  }

  return {
    status: 'active',
    shapes: [{ orig: from, dest: to, brush: isQuietPlan ? 'yellow' : 'red', lineWidth: 10 }],
    summary: t(isQuietPlan ? 'ws.threat.quietPlan' : 'ws.threat.ifPass', { san, score: scoreText }),
  };
}

export function buildAssistedLineResult(
  square: Key,
  pieceLabel: string,
  whiteTurn: boolean,
  ucisByDest: Map<Key, { uci: string; san: string }>,
  lines: EngineLine[] | null,
  t: CoachTranslateFn,
): { shapes: BoardShape[]; summary: string } | null {
  if (!lines || lines.length === 0) {
    return { shapes: [{ orig: square, brush: 'yellow' }], summary: t('ws.threat.engineMissing') };
  }
  const sideWp = (score: EngineScore) => {
    const wp = winProbabilityFromScore(score);
    return whiteTurn ? wp : 1 - wp;
  };
  const scored = lines
    .map((line) => {
      const uci = line.pv[0] ?? '';
      const dest = uci.slice(2, 4) as Key;
      const entry = ucisByDest.get(dest);
      return entry ? { dest, san: entry.san, score: line.score, wp: sideWp(line.score) } : null;
    })
    .filter((item): item is NonNullable<typeof item> => item !== null)
    .sort((a, b) => b.wp - a.wp);

  if (scored.length === 0) {
    return null;
  }

  const bestWp = scored[0].wp;
  const shapes: BoardShape[] = [{ orig: square, brush: 'yellow' }];
  for (const item of scored) {
    const loss = bestWp - item.wp;
    const brush: BoardShape['brush'] = loss <= 0.04 ? 'green' : loss <= 0.12 ? 'yellow' : 'red';
    shapes.push({ orig: square, dest: item.dest, brush, lineWidth: brush === 'green' ? 8 : 5 });
    shapes.push({ orig: item.dest, brush });
  }
  const topText = scored
    .slice(0, 3)
    .map((item) => `${item.san} (${formatCoachScore(item.score)})`)
    .join(', ');
  return {
    shapes,
    summary: t('ws.coach.assistedResult', { piece: pieceLabel, square, moves: topText }),
  };
}
