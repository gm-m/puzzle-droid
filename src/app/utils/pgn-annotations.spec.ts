import { describe, expect, it } from 'vitest';
import { parsePgnComment } from './pgn-annotations';

describe('parsePgnComment', () => {
  it('returns empty text and shapes for empty input', () => {
    expect(parsePgnComment('')).toEqual({ text: '', shapes: [] });
    expect(parsePgnComment(undefined)).toEqual({ text: '', shapes: [] });
  });

  it('extracts [%cal] arrows and [%csl] square highlights while cleaning readable prose', () => {
    const raw =
      'La Torre taglia la colonna. [%cal Gf3e5,Ra1a8,Be2d3,Yc4c5] [%csl Ge4,Rd7,Bf6,Ya1] [%eval +2.4] [%clk 0:04:12]';
    const parsed = parsePgnComment(raw);

    expect(parsed.text).toBe('La Torre taglia la colonna.');
    expect(parsed.shapes).toEqual([
      { orig: 'f3', dest: 'e5', brush: 'green' },
      { orig: 'a1', dest: 'a8', brush: 'red' },
      { orig: 'e2', dest: 'd3', brush: 'blue' },
      { orig: 'c4', dest: 'c5', brush: 'yellow' },
      { orig: 'e4', brush: 'green' },
      { orig: 'd7', brush: 'red' },
      { orig: 'f6', brush: 'blue' },
      { orig: 'a1', brush: 'yellow' },
    ]);
  });

  it('ignores malformed square tokens without throwing', () => {
    const parsed = parsePgnComment('[%cal Gz9a1,Ga1a8] [%csl R99,Be5] Nota utile');
    expect(parsed.text).toBe('Nota utile');
    expect(parsed.shapes).toEqual([
      { orig: 'a1', dest: 'a8', brush: 'green' },
      { orig: 'e5', brush: 'blue' },
    ]);
  });
});
