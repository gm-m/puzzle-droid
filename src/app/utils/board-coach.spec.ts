import { describe, expect, it } from 'vitest';
import {
  analyzeKingZone,
  analyzePieceFocus,
  analyzeVulnerablePieces,
  buildProgressiveHint,
  flipFenForNullMove,
} from './board-coach';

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
    // White rook on e4 defended by the f3 pawn; black rook on e8 defended by Ra8
    const fen = 'r3r1k1/8/8/8/4R3/5P2/8/6K1 w - - 0 1';
    const result = analyzeVulnerablePieces(fen, 'white');
    expect(result.ownAtRisk).toEqual([]);
    expect(result.enemyTargets).toEqual([]);
  });

  it('does not flag a pawn-protected pawn attacked by queen and rook', () => {
    const result = analyzeVulnerablePieces('6k1/8/4p3/3p4/8/8/3Q4/3R2K1 w - - 0 1', 'white');
    expect(result.enemyTargets).toEqual([]);
  });

  it('counts x-ray attackers behind the first one', () => {
    const result = analyzeVulnerablePieces('3r2k1/8/8/3n4/8/8/3R4/3R2K1 w - - 0 1', 'white');
    expect(result.enemyTargets).toEqual(['d5']);
  });

  it('detects pinned defenders and unattacked loose pieces', () => {
    // White rook on e3 is pinned to Ke1 by black rook on e8, so White knight on d3 is undefended against Rd8!
    const pinnedFen = '3rr1k1/8/8/8/8/3NR3/8/4K3 w - - 0 1';
    const pinnedResult = analyzeVulnerablePieces(pinnedFen, 'white');
    expect(pinnedResult.ownAtRisk).toContain('d3');

    // Unattacked loose bishop on c4
    const looseFen = '6k1/8/8/8/2B5/8/8/6K1 w - - 0 1';
    const looseResult = analyzeVulnerablePieces(looseFen, 'white');
    expect(looseResult.undefendedOwn).toEqual(['c4']);
    expect(looseResult.looseShapes).toEqual([{ orig: 'c4', brush: 'blue' }]);
  });

  it('analyzes incoming attackers/defenders and x-rays in piece focus', () => {
    // White bishop on b2 x-rays black queen on g7 through a knight on e5; rook on b1 defends b2
    const fen = '6k1/6q1/8/4n3/8/8/1B6/1R4K1 w - - 0 1';
    const focus = analyzePieceFocus(fen, 'b2');
    expect(focus?.defendedBy).toContain('b1');
    expect(focus?.xrays).toContain('g7');
  });

  it('reports king pawn shield, open files and zone attackers', () => {
    // Black king on g8 with intact f7/g7/h7 shield vs missing g-pawn
    const intact = analyzeKingZone('6k1/5ppp/8/8/8/8/8/6K1 w - - 0 1', 'black');
    expect(intact.pawnShield).toBe('intact');
    expect(intact.openFiles).toEqual([]);

    const exposed = analyzeKingZone('6k1/5p1p/8/8/8/8/6R1/6K1 w - - 0 1', 'black');
    expect(exposed.pawnShield).toBe('weakened');
    expect(exposed.openFiles).toEqual(['g']);
    expect(exposed.attackersCount).toBeGreaterThanOrEqual(1);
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

  it('flips turn for null-move threat check and rejects positions already in check', () => {
    const quietFen = '4k3/8/8/8/8/8/4R3/4K3 w - - 0 1';
    expect(flipFenForNullMove(quietFen)).toBe('4k3/8/8/8/8/8/4R3/4K3 b - - 0 1');

    const checkFen = '4k3/4R3/8/8/8/8/8/4K3 b - - 1 1';
    expect(flipFenForNullMove(checkFen)).toBeNull();
  });

  it('analyzes attacks and defenses of a selected piece', () => {
    // White rook on e4 attacks black knight on e7 and defends white bishop on b4
    const fen = '4k3/4n3/8/8/1B2R3/8/8/4K3 w - - 0 1';
    const focus = analyzePieceFocus(fen, 'e4');
    expect(focus).not.toBeNull();
    expect(focus?.pieceName).toBe('Torre');
    expect(focus?.attacks).toEqual(['e7']);
    expect(focus?.defends).toEqual(['b4']);
    expect(focus?.summary).toContain('attacca e7');
    expect(focus?.summary).toContain('difende b4');
    expect(analyzePieceFocus(fen, 'a1')).toBeNull();
  });

  it('builds progressive hints across all four scaffolding levels', () => {
    const fen = '3k4/8/3K4/8/8/8/8/R7 w - - 0 1';
    const h1 = buildProgressiveHint({ fen, expectedUci: 'a1a8', level: 1, themes: ['Finale', 'Matto'] });
    const h2 = buildProgressiveHint({ fen, expectedUci: 'a1a8', level: 2 });
    const h3 = buildProgressiveHint({ fen, expectedUci: 'a1a8', level: 3 });
    const h4 = buildProgressiveHint({
      fen,
      expectedUci: 'a1a8',
      level: 4,
      commentText: 'Chiude l\'ottava traversa.',
    });

    expect(h1?.hintSquare).toBeNull();
    expect(h1?.shapes).toEqual([]);
    expect(h1?.message).toContain('Finale');

    expect(h2?.hintSquare).toBeNull();
    expect(h2?.shapes).toEqual([{ orig: 'd8', brush: 'red' }]);

    expect(h3?.hintSquare).toBe('a1');
    expect(h3?.message).toContain('Torre');

    expect(h4?.title).toBe('Mossa: Ra8#');
    expect(h4?.message).toBe('Chiude l\'ottava traversa.');
    expect(h4?.shapes).toEqual([{ orig: 'a1', dest: 'a8', brush: 'green', lineWidth: 10 }]);
  });
});
