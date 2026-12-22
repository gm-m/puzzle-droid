import type { PgnLibraryGame } from '../models/library.models';
import type { EvalGuessInput, EvalGuessResult, EvalPositionCharacter } from './eval-guess';

export type EvalSessionCountPreset = 6 | 10 | 15 | 'all';
export type EvalSessionOrientation = 'white' | 'black' | 'turn';

export interface EvalSessionSelectionOptions {
  startMove: number;
  preset: EvalSessionCountPreset;
}

export interface EvalGuessSessionRecord {
  ply: number;
  moveLabel: string;
  fen: string;
  guess: EvalGuessInput;
  result: EvalGuessResult;
  character: EvalPositionCharacter | null;
  /** Signed error in Win% points (userWpPercent - engineWpPercent). Positive = too optimistic for White. */
  signedWpError: number;
  turnColor: 'white' | 'black';
}

export type EvalBiasInsightCode =
  | 'overestimateWhite'
  | 'overestimateBlack'
  | 'tooConservative'
  | 'tooDramatic'
  | 'weakOnTactical'
  | 'weakOnStable'
  | 'balanced';

export interface EvalGuessSessionSummary {
  count: number;
  averageAccuracy: number;
  tierCounts: {
    exact: number;
    close: number;
    far: number;
    opposite: number;
  };
  /** Average signed Win% error: positive = favors White too much, negative = favors Black too much. */
  meanSignedWpError: number;
  /** Average absolute Win% deviation. */
  meanAbsWpError: number;
  /** Average (|userWp - 50| - |engineWp - 50|): negative = too conservative, positive = too dramatic. */
  extremityBias: number;
  tacticalCount: number;
  tacticalAccuracy: number | null;
  stableCount: number;
  stableAccuracy: number | null;
  insights: EvalBiasInsightCode[];
  biggestMisses: EvalGuessSessionRecord[];
}

export function selectEvalGuessPlies(
  game: PgnLibraryGame,
  options: EvalSessionSelectionOptions,
): number[] {
  const maxPly = Math.min(game.uciMoves.length, game.positions.length - 1);
  if (maxPly <= 0) {
    return game.positions.length > 0 ? [0] : [];
  }

  const targetMove = Math.max(1, Math.trunc(options.startMove || 1));
  const candidates: number[] = [];

  for (let ply = 0; ply < maxPly; ply += 1) {
    const pos = game.positions[ply];
    if (!pos) continue;
    const fenMove = Number(pos.fen.split(' ')[5]) || pos.moveNumber || 1;
    if (fenMove >= targetMove) {
      candidates.push(ply);
    }
  }

  if (candidates.length === 0) {
    for (let ply = 0; ply < maxPly; ply += 1) {
      candidates.push(ply);
    }
  }

  if (options.preset === 'all') {
    const step = candidates.length > 24 ? 4 : 2;
    const sampled: number[] = [];
    for (let i = 0; i < candidates.length; i += step) {
      sampled.push(candidates[i]);
    }
    const last = candidates[candidates.length - 1];
    if (sampled[sampled.length - 1] !== last) {
      sampled.push(last);
    }
    return sampled;
  }

  const targetCount = Math.min(options.preset, candidates.length);
  if (targetCount >= candidates.length) {
    return candidates;
  }
  if (targetCount === 1) {
    return [candidates[Math.floor(candidates.length / 2)]];
  }

  const selected: number[] = [];
  const used = new Set<number>();
  for (let i = 0; i < targetCount; i += 1) {
    const idx = Math.round((i * (candidates.length - 1)) / (targetCount - 1));
    const ply = candidates[idx];
    if (!used.has(ply)) {
      used.add(ply);
      selected.push(ply);
    }
  }
  return selected;
}

export function summarizeEvalGuessSession(
  records: readonly EvalGuessSessionRecord[],
): EvalGuessSessionSummary {
  const count = records.length;
  const tierCounts = { exact: 0, close: 0, far: 0, opposite: 0 };

  if (count === 0) {
    return {
      count: 0,
      averageAccuracy: 0,
      tierCounts,
      meanSignedWpError: 0,
      meanAbsWpError: 0,
      extremityBias: 0,
      tacticalCount: 0,
      tacticalAccuracy: null,
      stableCount: 0,
      stableAccuracy: null,
      insights: [],
      biggestMisses: [],
    };
  }

  let accSum = 0;
  let signedSum = 0;
  let absSum = 0;
  let extremitySum = 0;
  let tacticalSum = 0;
  let tacticalCount = 0;
  let stableSum = 0;
  let stableCount = 0;

  for (const rec of records) {
    accSum += rec.result.accuracy;
    tierCounts[rec.result.tier] += 1;
    signedSum += rec.signedWpError;
    absSum += Math.abs(rec.signedWpError);
    extremitySum += Math.abs(rec.result.userWpPercent - 50) - Math.abs(rec.result.engineWpPercent - 50);

    if (rec.character === 'tactical') {
      tacticalCount += 1;
      tacticalSum += rec.result.accuracy;
    } else if (rec.character === 'stable') {
      stableCount += 1;
      stableSum += rec.result.accuracy;
    }
  }

  const averageAccuracy = Math.round(accSum / count);
  const meanSignedWpError = Math.round(signedSum / count);
  const meanAbsWpError = Math.round(absSum / count);
  const extremityBias = Math.round(extremitySum / count);
  const tacticalAccuracy = tacticalCount > 0 ? Math.round(tacticalSum / tacticalCount) : null;
  const stableAccuracy = stableCount > 0 ? Math.round(stableSum / stableCount) : null;

  const insights: EvalBiasInsightCode[] = [];
  if (count >= 2) {
    if (meanSignedWpError >= 7) {
      insights.push('overestimateWhite');
    } else if (meanSignedWpError <= -7) {
      insights.push('overestimateBlack');
    }

    if (extremityBias <= -8) {
      insights.push('tooConservative');
    } else if (extremityBias >= 8) {
      insights.push('tooDramatic');
    }

    if (
      tacticalAccuracy !== null &&
      stableAccuracy !== null &&
      tacticalCount >= 2 &&
      stableCount >= 2
    ) {
      if (stableAccuracy - tacticalAccuracy >= 12) {
        insights.push('weakOnTactical');
      } else if (tacticalAccuracy - stableAccuracy >= 12) {
        insights.push('weakOnStable');
      }
    }

    if (insights.length === 0) {
      insights.push('balanced');
    }
  }

  const biggestMisses = [...records]
    .filter((rec) => rec.result.tier !== 'exact')
    .sort((a, b) => a.result.accuracy - b.result.accuracy || b.result.deltaWp - a.result.deltaWp)
    .slice(0, 6);

  return {
    count,
    averageAccuracy,
    tierCounts,
    meanSignedWpError,
    meanAbsWpError,
    extremityBias,
    tacticalCount,
    tacticalAccuracy,
    stableCount,
    stableAccuracy,
    insights,
    biggestMisses,
  };
}
