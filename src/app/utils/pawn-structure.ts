import { Chess, type Color, type Square } from 'chess.js';
import type { Key } from 'chessground/types';
import type { BoardShape } from './pgn-annotations';

export interface PawnStructureAnalysis {
  passed: { white: Key[]; black: Key[] };
  isolated: { white: Key[]; black: Key[] };
  doubled: { white: Key[]; black: Key[] };
  outposts: { white: Key[]; black: Key[] };
  openFiles: string[];
  shapes: BoardShape[];
}

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'] as const;

export function analyzePawnStructure(fen: string): PawnStructureAnalysis {
  const empty: PawnStructureAnalysis = {
    passed: { white: [], black: [] },
    isolated: { white: [], black: [] },
    doubled: { white: [], black: [] },
    outposts: { white: [], black: [] },
    openFiles: [],
    shapes: [],
  };
  const chess = new Chess();
  try {
    chess.load(fen);
  } catch {
    return empty;
  }

  const pawns: Record<Color, { sq: Square; file: number; rank: number }[]> = { w: [], b: [] };
  const fileCounts: Record<Color, number[]> = { w: Array(8).fill(0), b: Array(8).fill(0) };

  for (const row of chess.board()) {
    for (const p of row) {
      if (!p || p.type !== 'p') continue;
      const file = FILES.indexOf(p.square[0] as (typeof FILES)[number]);
      const rank = Number(p.square[1]);
      pawns[p.color].push({ sq: p.square, file, rank });
      fileCounts[p.color][file] += 1;
    }
  }

  const openFiles: string[] = [];
  for (let f = 0; f < 8; f += 1) {
    if (fileCounts.w[f] === 0 && fileCounts.b[f] === 0) {
      openFiles.push(FILES[f]);
    }
  }

  const passed = { white: [] as Key[], black: [] as Key[] };
  const isolated = { white: [] as Key[], black: [] as Key[] };
  const doubled = { white: [] as Key[], black: [] as Key[] };
  const shapes: BoardShape[] = [];
  const markedSquares = new Set<Key>();

  const analyzeSide = (color: Color) => {
    const enemy: Color = color === 'w' ? 'b' : 'w';
    const key = color === 'w' ? 'white' : 'black';
    for (const pawn of pawns[color]) {
      const isPassed = !pawns[enemy].some(
        (ep) => Math.abs(ep.file - pawn.file) <= 1 && (color === 'w' ? ep.rank > pawn.rank : ep.rank < pawn.rank),
      );
      const hasNeighbor =
        (pawn.file > 0 && fileCounts[color][pawn.file - 1] > 0) ||
        (pawn.file < 7 && fileCounts[color][pawn.file + 1] > 0);
      const isIsolated = !hasNeighbor;
      const isDoubled = fileCounts[color][pawn.file] > 1;

      const sqKey = pawn.sq as Key;
      if (isPassed) passed[key].push(sqKey);
      if (isIsolated) isolated[key].push(sqKey);
      if (isDoubled) doubled[key].push(sqKey);

      if (isPassed) {
        shapes.push({ orig: sqKey, brush: 'green' });
        markedSquares.add(sqKey);
      } else if (isIsolated) {
        shapes.push({ orig: sqKey, brush: 'red' });
        markedSquares.add(sqKey);
      } else if (isDoubled) {
        shapes.push({ orig: sqKey, brush: 'yellow' });
        markedSquares.add(sqKey);
      }
    }
  };

  analyzeSide('w');
  analyzeSide('b');

  // Outposts: ranks 4-6 for White (3-5 for Black), protected by a friendly pawn,
  // cannot be attacked by any enemy pawn on adjacent files, and not occupied by a friendly pawn.
  const outposts = { white: [] as Key[], black: [] as Key[] };
  const findOutposts = (color: Color) => {
    const enemy: Color = color === 'w' ? 'b' : 'w';
    const key = color === 'w' ? 'white' : 'black';
    const ranks = color === 'w' ? [4, 5, 6] : [5, 4, 3];
    const candidates: { sq: Key; priority: number }[] = [];

    for (const rank of ranks) {
      for (let f = 1; f <= 6; f += 1) {
        const sq = `${FILES[f]}${rank}` as Square;
        const occupant = chess.get(sq);
        if (occupant?.type === 'p' && occupant.color === color) continue;

        const supportRank = color === 'w' ? rank - 1 : rank + 1;
        const protectedByPawn = pawns[color].some(
          (p) => p.rank === supportRank && Math.abs(p.file - f) === 1,
        );
        if (!protectedByPawn) continue;

        const attackableByEnemyPawn = pawns[enemy].some(
          (ep) => Math.abs(ep.file - f) === 1 && (color === 'w' ? ep.rank > rank : ep.rank < rank),
        );
        if (attackableByEnemyPawn) continue;

        // Prefer central squares and squares already occupied by a friendly minor piece.
        const centrality = 3 - Math.abs(f - 3.5);
        const occupiedBonus = occupant && occupant.color === color && (occupant.type === 'n' || occupant.type === 'b') ? 3 : 0;
        candidates.push({ sq: sq as Key, priority: centrality + occupiedBonus });
      }
    }

    candidates.sort((a, b) => b.priority - a.priority);
    for (const item of candidates.slice(0, 2)) {
      outposts[key].push(item.sq);
      if (!markedSquares.has(item.sq)) {
        shapes.push({ orig: item.sq, brush: 'blue' });
        markedSquares.add(item.sq);
      }
    }
  };

  findOutposts('w');
  findOutposts('b');

  return { passed, isolated, doubled, outposts, openFiles, shapes };
}
