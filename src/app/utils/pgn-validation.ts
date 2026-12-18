import { validateFen } from 'chess.js';
import { pgnParser } from './pgn-parser';

export interface ValidatedPgn {
  pgn: string;
  skipped: number[];
  lengths: number[];
}

// Preserve the original blocks (including variations, comments and annotations).
export function validateGames(pgn: string): ValidatedPgn {
  const skipped: number[] = [];
  const lengths: number[] = [];
  const valid = pgnParser.splitPgnIntoGames(pgn).filter((block, index) => {
    const game = pgnParser.parseSinglePgnGame(block, 'validate', index);
    const fen = game?.headers?.['FEN'];
    if (!game || (fen !== undefined && !validateFen(fen).ok) || !game.uciMoves.length) {
      skipped.push(index + 1);
      return false;
    }
    lengths.push(game.uciMoves.length);
    return true;
  });
  return { pgn: skipped.length ? valid.join('\n\n') : pgn, skipped, lengths };
}
