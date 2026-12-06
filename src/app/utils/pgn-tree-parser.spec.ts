import { normalizedFen, parsePgnTree } from './pgn-tree-parser';

describe('repertoire PGN tree', () => {
  it('resumes nested variations at the correct parent and attaches annotations to the played move', () => {
    const root = parsePgnTree('[Event "Study"]\n\n1.e4 (1.d4 d5 (1...Nf6 $1 {Indian}) 2.c4) e5 2.Nf3!? *');
    expect(root.children.map(n => n.san)).toEqual(['e4','d4']);
    expect(root.children[0].children[0].children[0].nags).toEqual([5]);
    const d4 = root.children[1];
    expect(d4.children.map(n => n.san)).toEqual(['d5','Nf6']);
    expect(d4.children[1]).toMatchObject({comment:'Indian',nags:[1]});
    expect(d4.children[0].children[0].san).toBe('c4');
  });
  it('shares progress for transpositions while retaining castling and en passant rights', () => {
    const a = parsePgnTree('1.Nf3 d5 2.g3');
    const b = parsePgnTree('1.g3 d5 2.Nf3');
    const fen = (tree: typeof a) => tree.children[0].children[0].children[0].fen;
    expect(normalizedFen(fen(a))).toBe(normalizedFen(fen(b)));
    expect(normalizedFen(fen(b).replace('KQkq','-'))).not.toBe(normalizedFen(fen(a)));
  });
});
