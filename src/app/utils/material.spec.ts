import { computeMaterial } from './material';

describe('computeMaterial', () => {
  it('returns empty captures and zero advantage for the starting position', () => {
    const res = computeMaterial('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1');
    expect(res.white).toEqual({ captured: [], advantage: 0 });
    expect(res.black).toEqual({ captured: [], advantage: 0 });
  });

  it('computes captured pieces and positive advantage for the leading side', () => {
    // White is up a queen and a pawn; Black is missing a queen and a pawn
    const res = computeMaterial('rnb1kbnr/pppp1ppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1');
    expect(res.white.captured).toEqual(['q', 'p']);
    expect(res.white.advantage).toBe(10);
    expect(res.black.captured).toEqual([]);
    expect(res.black.advantage).toBe(0);
  });

  it('handles promoted extra pieces without negative capture counts', () => {
    const res = computeMaterial('4k3/8/8/8/8/8/8/3QQ2K w - - 0 1');
    expect(res.black.advantage).toBe(0);
    expect(res.white.advantage).toBe(18);
    expect(res.black.captured).toEqual(['r', 'r', 'b', 'b', 'n', 'n', 'p', 'p', 'p', 'p', 'p', 'p', 'p', 'p']);
  });
});
