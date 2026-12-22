import {
  bandForScore,
  detectPositionCharacter,
  formatEvalScore,
  scoreEvalGuess,
} from './eval-guess';

describe('eval-guess', () => {
  it('scores 100% exact when engine score falls inside the chosen band', () => {
    const result = scoreEvalGuess({ mode: 'band', bandId: 'white-slight' }, { type: 'cp', value: 110 });
    expect(result.accuracy).toBe(100);
    expect(result.tier).toBe('exact');
    expect(result.engineBand.symbol).toBe('⩲');
    expect(result.isOpposite).toBe(false);
  });

  it('gives gentle penalty for boundary misses in band mode', () => {
    const result = scoreEvalGuess({ mode: 'band', bandId: 'equal' }, { type: 'cp', value: 65 });
    expect(result.tier).toBe('exact');
    expect(result.accuracy).toBeGreaterThanOrEqual(90);
  });

  it('marks opposite sign guesses as opposite tier', () => {
    const result = scoreEvalGuess({ mode: 'band', bandId: 'white-clear' }, { type: 'cp', value: -220 });
    expect(result.isOpposite).toBe(true);
    expect(result.tier).toBe('opposite');
    expect(result.accuracy).toBeLessThan(35);
  });

  it('treats winning positions and forced mates consistently as winning bands', () => {
    const mateResult = scoreEvalGuess({ mode: 'band', bandId: 'white-winning' }, { type: 'mate', value: 4 });
    expect(mateResult.accuracy).toBe(100);
    expect(mateResult.tier).toBe('exact');
    expect(mateResult.engineScoreText).toBe('+M4');

    const blackMate = bandForScore({ type: 'mate', value: -2 });
    expect(blackMate.id).toBe('black-winning');
    expect(formatEvalScore({ type: 'mate', value: -2 })).toBe('-M2');
  });

  it('scores precise centipawn guesses using win probability so +5 vs +6.5 stays exact', () => {
    const high = scoreEvalGuess({ mode: 'precise', cp: 500 }, { type: 'cp', value: 650 });
    expect(high.tier).toBe('exact');
    expect(high.accuracy).toBeGreaterThanOrEqual(85);

    const aroundZero = scoreEvalGuess({ mode: 'precise', cp: 0 }, { type: 'cp', value: 150 });
    expect(aroundZero.tier).toBe('close');
    expect(aroundZero.accuracy).toBeLessThan(high.accuracy);

    const clearMiss = scoreEvalGuess({ mode: 'precise', cp: 0 }, { type: 'cp', value: 220 });
    expect(clearMiss.tier).toBe('far');
  });

  it('detects tactical single-move positions vs stable positions from multiPv', () => {
    const tactical = detectPositionCharacter([
      { multipv: 1, depth: 14, score: { type: 'cp', value: 250 }, pv: ['e4e5'] },
      { multipv: 2, depth: 14, score: { type: 'cp', value: 10 }, pv: ['d2d4'] },
    ]);
    expect(tactical).toBe('tactical');

    const stable = detectPositionCharacter([
      { multipv: 1, depth: 14, score: { type: 'cp', value: 45 }, pv: ['g1f3'] },
      { multipv: 2, depth: 14, score: { type: 'cp', value: 30 }, pv: ['d2d4'] },
    ]);
    expect(stable).toBe('stable');
  });
});
