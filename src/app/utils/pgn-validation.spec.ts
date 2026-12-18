import {validateGames} from './pgn-validation';

it('keeps only games with a playable line and reports the original numbers', () => {
  const games = ['[Event "Ok"]\n\n1.e4 (1.d4) e5 *','[Event "Empty"]\n[FEN "6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1"]\n\n*','[Event "Invalid"]\n\n1. Qh7 *'];
  const result = validateGames(games.join('\n\n'));
  expect(result.skipped).toEqual([2,3]);
  expect(result.lengths).toEqual([2]);
  expect(result.pgn).toBe(games[0]);
});
