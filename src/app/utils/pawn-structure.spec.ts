import { describe, expect, it } from 'vitest';
import { analyzePawnStructure } from './pawn-structure';

describe('analyzePawnStructure', () => {
  it('detects passed, isolated, and doubled pawns plus open files', () => {
    // White: passed pawn on e5 (no d/e/f black pawns ahead), isolated pawn on a4 (blocked by a7), doubled pawns on g2/g3 with h2 neighbor.
    // Black: pawns on a7, c7, h7. Open files: b, d, f.
    const fen = '4k3/p1p4p/8/4P3/P7/6P1/6PP/4K3 w - - 0 1';
    const result = analyzePawnStructure(fen);

    expect(result.passed.white).toContain('e5');
    expect(result.isolated.white).toContain('a4');
    expect(result.doubled.white.sort()).toEqual(['g2', 'g3']);
    expect(result.openFiles).toEqual(['b', 'd', 'f']);
    expect(result.shapes).toContainEqual({ orig: 'e5', brush: 'green' });
    expect(result.shapes).toContainEqual({ orig: 'a4', brush: 'red' });
  });

  it('detects strong outposts protected by a pawn and immune to enemy pawn attacks', () => {
    // White pawn on e4 protects d5; Black has pawns on b7 and f7 (no c or e pawn to kick d5!)
    const fen = '4k3/1p3p2/8/3N4/4P3/8/8/4K3 w - - 0 1';
    const result = analyzePawnStructure(fen);

    expect(result.outposts.white).toContain('d5');
    expect(result.shapes).toContainEqual({ orig: 'd5', brush: 'blue' });
  });

  it('handles invalid FEN gracefully', () => {
    const result = analyzePawnStructure('not-a-fen');
    expect(result.shapes).toEqual([]);
    expect(result.openFiles).toEqual([]);
  });
});
