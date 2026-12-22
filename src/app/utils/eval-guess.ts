import type { EngineLine, EngineScore } from '../models/engine.models';
import { asCentipawns } from './training-chess';

export type EvalBandId =
  | 'black-winning'
  | 'black-clear'
  | 'black-slight'
  | 'equal'
  | 'white-slight'
  | 'white-clear'
  | 'white-winning';

export type EvalGuessTier = 'exact' | 'close' | 'far' | 'opposite';
export type EvalPositionCharacter = 'tactical' | 'stable';

export interface EvalBand {
  id: EvalBandId;
  symbol: string;
  minCp: number;
  maxCp: number;
  centerCp: number;
  /** -1 = Black advantage, 0 = Equal, +1 = White advantage */
  sign: -1 | 0 | 1;
}

export const EVAL_BANDS: readonly EvalBand[] = [
  { id: 'black-winning', symbol: '−+', minCp: -Infinity, maxCp: -300, centerCp: -450, sign: -1 },
  { id: 'black-clear', symbol: '∓', minCp: -300, maxCp: -150, centerCp: -225, sign: -1 },
  { id: 'black-slight', symbol: '⩱', minCp: -150, maxCp: -50, centerCp: -100, sign: -1 },
  { id: 'equal', symbol: '=', minCp: -50, maxCp: 50, centerCp: 0, sign: 0 },
  { id: 'white-slight', symbol: '⩲', minCp: 50, maxCp: 150, centerCp: 100, sign: 1 },
  { id: 'white-clear', symbol: '±', minCp: 150, maxCp: 300, centerCp: 225, sign: 1 },
  { id: 'white-winning', symbol: '+-', minCp: 300, maxCp: Infinity, centerCp: 450, sign: 1 },
] as const;

export type EvalGuessInput =
  | { mode: 'band'; bandId: EvalBandId }
  | { mode: 'precise'; cp: number };

export interface EvalGuessResult {
  accuracy: number;
  tier: EvalGuessTier;
  deltaWp: number;
  userWpPercent: number;
  engineWpPercent: number;
  engineBand: EvalBand;
  engineScoreText: string;
  userGuessText: string;
  isOpposite: boolean;
}

const WIN_PROB_K = 0.00368208;

export function winProbabilityFromCp(cp: number): number {
  const clamped = Math.max(-4000, Math.min(4000, cp));
  return 1 / (1 + Math.exp(-WIN_PROB_K * clamped));
}

export function winProbabilityFromScore(score: EngineScore): number {
  return winProbabilityFromCp(asCentipawns(score));
}

export function bandForScore(score: EngineScore): EvalBand {
  const cp = asCentipawns(score);
  return bandForCp(cp);
}

export function bandForCp(cp: number): EvalBand {
  for (const band of EVAL_BANDS) {
    if (cp >= band.minCp && cp <= band.maxCp) {
      return band;
    }
  }
  return cp > 0 ? EVAL_BANDS[EVAL_BANDS.length - 1] : EVAL_BANDS[0];
}

export function formatEvalScore(score: EngineScore): string {
  if (score.type === 'mate') {
    return score.value > 0 ? `+M${score.value}` : `-M${Math.abs(score.value)}`;
  }
  const pawns = score.value / 100;
  return `${pawns >= 0 ? '+' : ''}${pawns.toFixed(2)}`;
}

export function scoreEvalGuess(input: EvalGuessInput, engineScore: EngineScore): EvalGuessResult {
  const engineCp = asCentipawns(engineScore);
  const engineWp = winProbabilityFromScore(engineScore);
  const engineBand = bandForScore(engineScore);
  const engineScoreText = formatEvalScore(engineScore);

  let deltaWp: number;
  let userWp: number;
  let userGuessText: string;
  let isOpposite: boolean;

  if (input.mode === 'band') {
    const band = EVAL_BANDS.find((item) => item.id === input.bandId) ?? EVAL_BANDS[3];
    userGuessText = band.symbol;
    const inside = engineCp >= band.minCp && engineCp <= band.maxCp;
    if (inside) {
      deltaWp = 0;
      userWp = engineWp;
    } else {
      const edgeCp = engineCp < band.minCp ? band.minCp : band.maxCp;
      const edgeWp = winProbabilityFromCp(edgeCp);
      deltaWp = Math.abs(edgeWp - engineWp);
      userWp = winProbabilityFromCp(band.centerCp);
    }
    isOpposite =
      (band.sign === 1 && engineCp <= -100) ||
      (band.sign === -1 && engineCp >= 100);
  } else {
    const cp = Math.max(-1000, Math.min(1000, input.cp));
    const pawns = cp / 100;
    userGuessText = `${pawns >= 0 ? '+' : ''}${pawns.toFixed(2)}`;
    userWp = winProbabilityFromCp(cp);
    deltaWp = Math.abs(userWp - engineWp);
    isOpposite =
      (cp >= 75 && engineCp <= -75) ||
      (cp <= -75 && engineCp >= 75);
  }

  const effectiveDelta = Math.max(0, deltaWp - 0.02);
  const accuracy = effectiveDelta === 0 ? 100 : Math.max(0, Math.min(100, Math.round(100 * Math.exp(-3.5 * effectiveDelta))));

  let tier: EvalGuessTier;
  if (deltaWp === 0 || (!isOpposite && deltaWp <= 0.06)) {
    tier = 'exact';
  } else if (!isOpposite && deltaWp <= 0.14) {
    tier = 'close';
  } else if (!isOpposite && deltaWp <= 0.25) {
    tier = 'far';
  } else {
    tier = 'opposite';
  }

  return {
    accuracy,
    tier,
    deltaWp,
    userWpPercent: Math.round(userWp * 100),
    engineWpPercent: Math.round(engineWp * 100),
    engineBand,
    engineScoreText,
    userGuessText,
    isOpposite,
  };
}

export function detectPositionCharacter(lines: EngineLine[]): EvalPositionCharacter | null {
  if (lines.length < 2) {
    return null;
  }
  const wp1 = winProbabilityFromScore(lines[0].score);
  const wp2 = winProbabilityFromScore(lines[1].score);
  return Math.abs(wp1 - wp2) >= 0.18 ? 'tactical' : 'stable';
}
