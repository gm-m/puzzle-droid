import { describe, expect, it } from 'vitest';
import { analyzePieceActivity } from './piece-activity';

const squares = (pieces: { square: string }[]) => pieces.map((piece) => piece.square).sort();

describe('analyzePieceActivity', () => {
  it('flags the bad French bishop but not its active counterpart', () => {
    const result = analyzePieceActivity('r4rk1/pp1bnppp/1qn1p3/3pP3/3P4/P2B1N2/1P3PPP/R2Q1RK1 w - - 0 15', 'white');

    expect(squares(result.inactive)).toEqual(['d7']);
    expect(result.shapes).toEqual([{ orig: 'd7', brush: 'blue', label: String(result.inactive[0].score) }]);
  });

  it('flags a rook buried by its own king', () => {
    const result = analyzePieceActivity('r4rk1/pp3ppp/2p5/8/8/2P2N2/PP3PPP/R4K1R w - - 0 20', 'white');
    expect(result.inactive[0]).toMatchObject({ square: 'h1', color: 'white' });
    expect(result.shapes[0].brush).toBe('yellow');
  });

  it('lists opening pieces as undeveloped instead of inactive and highlights them on the board', () => {
    const result = analyzePieceActivity('rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq - 1 2', 'white');
    expect(result.inactive).toEqual([]);
    expect(squares(result.undeveloped)).toEqual(['b1', 'b8', 'c1', 'c8', 'f1', 'f8', 'g8']);
    expect(result.shapes.length).toBe(result.undeveloped.length);
  });

  it('computes side average activity and inactivity reasons', () => {
    const result = analyzePieceActivity('r4rk1/pp1bnppp/1qn1p3/3pP3/3P4/P2B1N2/1P3PPP/R2Q1RK1 w - - 0 15', 'white');
    expect(result.whiteAvg).toBeGreaterThan(0);
    expect(result.blackAvg).toBeGreaterThan(0);
    expect(result.inactive[0].reason).toBe('blockedByPawns');
  });

  it('reports at most two pieces per side and tolerates an invalid FEN', () => {
    const result = analyzePieceActivity('r1bq1rk1/pppnn1bp/3p4/3Ppp2/2P1P3/2N2P2/PP2B1PP/R1BQNRK1 w - - 0 15', 'white');
    for (const color of ['white', 'black']) {
      expect(result.inactive.filter((piece) => piece.color === color).length).toBeLessThanOrEqual(2);
    }
    expect(analyzePieceActivity('invalid', 'white').pieces).toEqual([]);
  });
});
