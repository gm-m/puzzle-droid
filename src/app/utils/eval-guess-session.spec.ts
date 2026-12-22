import { describe, expect, it } from 'vitest';
import type { PgnLibraryGame, PgnLibraryPosition } from '../models/library.models';
import { scoreEvalGuess } from './eval-guess';
import {
  selectEvalGuessPlies,
  summarizeEvalGuessSession,
  type EvalGuessSessionRecord,
} from './eval-guess-session';

function makeGame(totalPlies: number): PgnLibraryGame {
  const positions: PgnLibraryPosition[] = [];
  const uciMoves: string[] = [];
  for (let ply = 0; ply <= totalPlies; ply += 1) {
    const moveNumber = Math.floor(ply / 2) + 1;
    const turn = ply % 2 === 0 ? 'white' : 'black';
    positions.push({
      id: `p-${ply}`,
      ply,
      moveNumber,
      turn,
      san: ply === 0 ? '' : 'Nf3',
      label: ply === 0 ? 'Start' : `${moveNumber}${turn === 'white' ? '...' : '.'} Nf3`,
      fen: `8/8/8/8/8/8/8/K6k ${turn === 'white' ? 'w' : 'b'} - - 0 ${moveNumber}`,
    });
    if (ply < totalPlies) {
      uciMoves.push('a1a2');
    }
  }
  return {
    id: 'g-1',
    initialFen: positions[0].fen,
    uciMoves,
    positions,
  };
}

function makeRecord(
  ply: number,
  userCp: number,
  engineCp: number,
  character: 'tactical' | 'stable' | null = 'stable',
): EvalGuessSessionRecord {
  const result = scoreEvalGuess({ mode: 'precise', cp: userCp }, { type: 'cp', value: engineCp });
  return {
    ply,
    moveLabel: `${Math.floor(ply / 2) + 1}. Nf3`,
    fen: '8/8/8/8/8/8/8/K6k w - - 0 10',
    guess: { mode: 'precise', cp: userCp },
    result,
    character,
    signedWpError: result.userWpPercent - result.engineWpPercent,
    turnColor: ply % 2 === 0 ? 'white' : 'black',
  };
}

describe('eval-guess-session', () => {
  it('samples requested number of plies evenly from startMove onward', () => {
    const game = makeGame(60); // 30 full moves
    const plies = selectEvalGuessPlies(game, { startMove: 8, preset: 6 });

    expect(plies.length).toBe(6);
    expect(plies[0]).toBe(14); // move 8 white
    expect(plies[plies.length - 1]).toBe(59);
    for (let i = 1; i < plies.length; i += 1) {
      expect(plies[i]).toBeGreaterThan(plies[i - 1]);
    }
  });

  it('falls back to all plies when startMove is past end of a short game', () => {
    const shortGame = makeGame(6);
    const plies = selectEvalGuessPlies(shortGame, { startMove: 15, preset: 10 });

    expect(plies).toEqual([0, 1, 2, 3, 4, 5]);
  });

  it('detects White optimism bias and tactical blindspot in session summary', () => {
    const records: EvalGuessSessionRecord[] = [
      makeRecord(10, 250, 0, 'tactical'),
      makeRecord(14, 300, -100, 'tactical'),
      makeRecord(18, 120, 100, 'stable'),
      makeRecord(22, 100, 90, 'stable'),
    ];

    const summary = summarizeEvalGuessSession(records);

    expect(summary.count).toBe(4);
    expect(summary.meanSignedWpError).toBeGreaterThanOrEqual(7);
    expect(summary.insights).toContain('overestimateWhite');
    expect(summary.insights).toContain('weakOnTactical');
    expect(summary.tacticalAccuracy).toBeLessThan(summary.stableAccuracy!);
    expect(summary.biggestMisses[0].ply).toBe(14);
  });

  it('detects conservative bias and balanced calibration', () => {
    const conservative = summarizeEvalGuessSession([
      makeRecord(10, 0, 320, 'stable'),
      makeRecord(14, 0, -320, 'stable'),
      makeRecord(18, 25, 250, 'stable'),
    ]);
    expect(conservative.insights).toContain('tooConservative');

    const balanced = summarizeEvalGuessSession([
      makeRecord(10, 100, 105, 'stable'),
      makeRecord(14, -150, -140, 'tactical'),
      makeRecord(18, 0, 10, 'stable'),
    ]);
    expect(balanced.insights).toEqual(['balanced']);
    expect(balanced.averageAccuracy).toBeGreaterThanOrEqual(95);
    expect(balanced.biggestMisses).toEqual([]);
  });
});
