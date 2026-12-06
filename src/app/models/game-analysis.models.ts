import type { EngineScore } from './engine.models';

export type MoveClassification = 'best' | 'good' | 'inaccuracy' | 'mistake' | 'blunder';
export interface AnalyzedPly {
  ply: number; fenBefore: string; playedUci: string; playedSan: string;
  bestUci: string; bestSan: string; evalBefore: EngineScore; evalAfter: EngineScore;
  cpLoss: number; classification: MoveClassification; bestPvUci: string[]; accuracy: number;
}
export interface GameAnalysisRecord {
  gameKey: string; depth: number; analyzedAt: number; whiteAccuracy: number; blackAccuracy: number; plies: AnalyzedPly[];
}
