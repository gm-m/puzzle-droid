import { describe, expect, it } from 'vitest';
import { analyzeKingZone, analyzeVulnerablePieces } from './board-coach';

describe('board-coach', () => {
  it('detects undefended enemy targets and own pieces at risk', () => {
    // White rook on e1 attacks undefended black knight on e5; black bishop on b4 attacks undefended white knight on c3? Wait, let's place clear pieces.
    // White: Ke1, Re2, Nf3; Black: Ke8, Qe7, Nb5 (undefended? No, Qa5 attacks Nf3? Let's make exact coordinates.)
    // White: Kg1, Ra1, Nd4 (undefended, attacked by black rook on d8); Black: Kg8, Rd8, Ba4 (undefended, attacked by Ra1)
    const fen = '3r2k1/8/8/8/b2N4/8/8/R5K1 w - - 0 1';
    const result = analyzeVulnerablePieces(fen, 'white');

    expect(result.ownAtRisk).toEqual(['d4']);
    expect(result.enemyTargets).toEqual(['a4']);
    expect(result.shapes).toEqual([
      { orig: 'a4', brush: 'yellow' },
      { orig: 'd4', brush: 'red' },
    ]);
  });

  it('flags a defended high-value piece attacked by a cheaper piece', () => {
    // White queen on d4 defended by Rd1, attacked by black pawn on e5
    const fen = '4k3/8/8/4p3/3Q4/8/8/3R2K1 w - - 0 1';
    const result = analyzeVulnerablePieces(fen, 'white');
    expect(result.ownAtRisk).toEqual(['d4']);
  });

  it('does not flag evenly defended pieces of equal value', () => {
    // White rook on e4 defended by Re1; black rook on e8 defended by Kf8
    const fen = '4rk2/8/8/8/4R3/8/8/4R1K1 w - - 0 1';
    const result = analyzeVulnerablePieces(fen, 'white');
    expect(result.ownAtRisk).toEqual([]);
    expect(result.enemyTargets).toEqual([]);
  });

  it('analyzes opponent king controlled and escape squares including x-rays', () => {
    // Mate in 1 position from finali-vol-1: 3k4/8/3K4/8/8/8/8/R7 w - - 0 1
    // Black king on d8: c7, d7, e7 controlled by Kd6; c8 and e8 are escape squares.
    const fen = '3k4/8/3K4/8/8/8/8/R7 w - - 0 1';
    const zone = analyzeKingZone(fen, 'black');

    expect(zone.kingSquare).toBe('d8');
    expect(zone.controlledSquares.sort()).toEqual(['c7', 'd7', 'e7']);
    expect(zone.escapeSquares.sort()).toEqual(['c8', 'e8']);
  });

  it('detects zero escape squares after back-rank checkmate with x-ray through king', () => {
    // After 1. Ra8#: 3k4/8/3K4/8/8/8/8/R7 -> R2k4/8/3K4/8/8/8/8/8 b - - 1 1
    const mateFen = 'R2k4/8/3K4/8/8/8/8/8 b - - 1 1';
    const zone = analyzeKingZone(mateFen, 'black');

    expect(zone.escapeSquares).toEqual([]);
    expect(zone.controlledSquares.sort()).toEqual(['c7', 'c8', 'd7', 'e7', 'e8']);
  });
});
