export type SparringGoal = 'free' | 'win' | 'draw';
export interface SparringConfig {
  initialFen: string;
  playerColor: 'white' | 'black';
  skillLevel: number;
  moveTimeMs: number;
  elo?: number;
  depth?: number;
  goal: SparringGoal;
  title?: string;
  returnUrl?: string;
}
