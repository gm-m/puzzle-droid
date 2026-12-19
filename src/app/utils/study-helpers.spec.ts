import { describe, expect, it } from 'vitest';
import { parsePgnTree } from './pgn-tree-parser';
import {
  buildVariationPreview,
  collectStudyVariationChips,
  findAuthorMistakeVariation,
  formatNags,
  tokenizeCommentReferences,
} from './study-helpers';

describe('study-helpers', () => {
  const samplePgn = [
    '[Event "Test"]',
    '[SetUp "1"]',
    '[FEN "8/4k3/8/8/3KP3/8/8/8 w - - 0 1"]',
    '',
    '{Trova la mossa che prende l\'opposizione.}',
    '1. Ke5! {Unica mossa vincente: prende l\'opposizione diretta.}',
    '(1. Kd5? {Permette al Nero di prendere l\'opposizione con Kd7. [%csl Rd7]} 1... Kd7 2. e5 Ke7)',
    '(1. e5? {Spinge troppo presto.} 1... Ke6)',
    '1... Kd7 2. Kf6 Ke8 3. Ke6 1-0',
  ].join('\n');

  it('formats NAG symbols cleanly', () => {
    expect(formatNags([1])).toBe('!');
    expect(formatNags([2])).toBe('?');
    expect(formatNags([3])).toBe('!!');
    expect(formatNags([4])).toBe('??');
    expect(formatNags([5])).toBe('!?');
    expect(formatNags([6])).toBe('?!');
    expect(formatNags(undefined)).toBe('');
  });

  it('finds commented author mistake variation when user plays a trap move', () => {
    const tree = parsePgnTree(samplePgn);
    const mistake = findAuthorMistakeVariation(tree, 'd4d5');
    expect(mistake).not.toBeNull();
    expect(mistake?.san).toBe('Kd5');
    expect(mistake?.nagSymbol).toBe('?');
    expect(mistake?.commentText).toContain('opposizione');
    expect(mistake?.shapes).toEqual([{ orig: 'd7', brush: 'red' }]);
    expect(mistake?.linePreview).toContain('1. Kd5?');
  });

  it('returns null when played move is not a documented variation', () => {
    const tree = parsePgnTree(samplePgn);
    expect(findAuthorMistakeVariation(tree, 'd4c4')).toBeNull();
  });

  it('collects variation chips for siblings of the just-played mainline move', () => {
    const tree = parsePgnTree(samplePgn);
    const mainline = [tree, tree.children[0], tree.children[0].children[0]];
    expect(collectStudyVariationChips(mainline, 0)).toEqual([]);
    const chips = collectStudyVariationChips(mainline, 1);
    expect(chips.map((c) => c.label)).toEqual(['1. Kd5?', '1. e5?']);
    expect(chips[0].hasComment).toBe(true);
  });

  it('builds a step-by-step variation preview from the tree', () => {
    const tree = parsePgnTree(samplePgn);
    const trapNode = tree.children[1];
    const preview = buildVariationPreview(tree, trapNode.id);
    expect(preview).not.toBeNull();
    expect(preview?.frames.length).toBe(4);
    expect(preview?.frames[0].san).toBe('Kd5');
    expect(preview?.frames[0].lastMove).toEqual(['d4', 'd5']);
    expect(preview?.frames[0].shapes).toEqual([{ orig: 'd7', brush: 'red' }]);
    expect(preview?.frames[1].san).toBe('Kd7');
    expect(preview?.frames[2].san).toBe('e5');
    expect(preview?.frames[3].san).toBe('Ke7');
  });

  it('tokenizes square paths, SAN moves, and standalone squares into board shapes', () => {
    const fen = '8/4k3/8/P7/8/8/8/4K3 w - - 0 1';
    const tokens = tokenizeCommentReferences('Il quadrato a6-c6-c8-a8 resta fuori dal Re su e7 e dopo Ke2 o Kd7 vince.', fen);
    const refs = tokens.filter((t): t is Extract<typeof t, { kind: 'ref' }> => t.kind === 'ref');
    expect(refs.map((r) => r.text)).toEqual(['a6-c6-c8-a8', 'e7', 'Ke2', 'Kd7']);
    expect(refs[0].shapes.some((s) => s.orig === 'a6' && s.dest === 'c6')).toBe(true);
    expect(refs[1].shapes).toEqual([{ orig: 'e7', brush: 'yellow' }]);
    // Ke2 is legal for White on this FEN, so it resolves to an arrow e1 -> e2
    expect(refs[2].shapes).toEqual([{ orig: 'e1', dest: 'e2', brush: 'blue' }]);
    // Kd7 is legal for Black (opposite turn), so it resolves to an arrow e7 -> d7
    expect(refs[3].shapes).toEqual([{ orig: 'e7', dest: 'd7', brush: 'blue' }]);
  });
});
