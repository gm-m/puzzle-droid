import { boardGridToFen, fenToBoardGrid, fenToCastling, validateEditorFen } from './board-editor';
import { STARTING_FEN } from './pgn-parser';

describe('board-editor utils', () => {
  it('round-trips the starting position FEN', () => {
    const grid = fenToBoardGrid(STARTING_FEN);
    const castling = fenToCastling(STARTING_FEN);
    expect(grid.size).toBe(32);
    expect(boardGridToFen(grid, 'w', castling)).toBe(STARTING_FEN);
  });

  it('strips invalid castling rights when king or rook moved', () => {
    const grid = fenToBoardGrid('4k3/8/8/8/8/8/8/4K3 w - - 0 1');
    const fen = boardGridToFen(grid, 'w', { K: true, Q: true, k: true, q: true });
    expect(fen).toBe('4k3/8/8/8/8/8/8/4K3 w - - 0 1');
  });

  it('rejects positions missing a king or with opponent king in check', () => {
    expect(validateEditorFen('8/8/8/8/8/8/8/4K3 w - - 0 1').ok).toBe(false);
    expect(validateEditorFen('4k3/4R3/8/8/8/8/8/4K3 w - - 0 1').ok).toBe(false);
    expect(validateEditorFen('4k3/4R3/8/8/8/8/8/4K3 b - - 0 1').ok).toBe(true);
  });
});
