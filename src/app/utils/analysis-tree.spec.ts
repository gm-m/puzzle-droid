import {
  activeLineForNode,
  appendOrSelectMove,
  createAnalysisTree,
  isNodeOnMainline,
  parseAnalysisTree,
  treeToPgn,
  variationsAlongLine,
} from './analysis-tree';
import { STARTING_FEN } from './pgn-parser';

describe('analysis-tree utils', () => {
  it('parses PGN variations and exposes sibling branches along the active line', () => {
    const root = parseAnalysisTree('1. e4 e5 (1... c5 2. Nf3 d6) 2. Nf3 Nc6 *')!;
    expect(root).not.toBeNull();
    const mainline = activeLineForNode(root, root.id);
    expect(mainline.slice(1).map((n) => n.san)).toEqual(['e4', 'e5', 'Nf3', 'Nc6']);

    const vars = variationsAlongLine(mainline);
    expect(vars[1]).toBeDefined();
    expect(vars[1][0].label).toBe('1… c5');
    expect(vars[1][0].preview).toBe('1… c5 2. Nf3 d6');

    const sicilian = activeLineForNode(root, vars[1][0].id);
    expect(sicilian.slice(1).map((n) => n.san)).toEqual(['e4', 'c5', 'Nf3', 'd6']);
    expect(isNodeOnMainline(root, vars[1][0].id)).toBe(false);
    expect(isNodeOnMainline(root, mainline[2].id)).toBe(true);
  });

  it('adds a sub-variation without overwriting the mainline and exports PGN with variations', () => {
    const root = createAnalysisTree(STARTING_FEN, ['e2e4', 'e7e5', 'g1f3']);
    const afterE4 = root.children[0];
    const alt = appendOrSelectMove(root, afterE4.id, {
      san: 'c5',
      uci: 'c7c5',
      fen: 'rnbqkbnr/pp1ppppp/8/2p5/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2',
    });

    expect(afterE4.children.map((c) => c.san)).toEqual(['e5', 'c5']);
    expect(isNodeOnMainline(root, alt.id)).toBe(false);

    const pgn = treeToPgn(root, STARTING_FEN);
    expect(pgn).toContain('1. e4 e5 (1... c5) 2. Nf3');
  });
});
