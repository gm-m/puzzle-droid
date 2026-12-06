import { Chess } from 'chess.js';
import type { Key } from 'chessground/types';
import type { EngineScore } from '../models/engine.models';

export function legalDestinations(fen: string): Map<Key, Key[]> {
  const result = new Map<Key, Key[]>();
  for (const move of new Chess(fen).moves({ verbose: true })) {
    const targets = result.get(move.from) ?? [];
    if (!targets.includes(move.to)) targets.push(move.to);
    result.set(move.from, targets);
  }
  return result;
}

export function asCentipawns(score: EngineScore): number {
  return score.type === 'cp' ? score.value : Math.sign(score.value) * (100000 - Math.abs(score.value));
}

export function scoreLabel(score: EngineScore): string {
  return score.type === 'mate' ? 'M' + score.value : (score.value / 100).toFixed(1);
}

export function arrow(uci: string | undefined) {
  return uci ? { from: uci.slice(0, 2) as Key, to: uci.slice(2, 4) as Key } : null;
}
