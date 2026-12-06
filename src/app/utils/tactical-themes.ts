import { Chess } from 'chess.js';
import type { PgnLibraryGame } from '../models/library.models';

export function tacticalThemes(game: PgnLibraryGame | undefined, fen?: string, uci?: string): string[] {
  const headers = game?.headers ?? {};
  const labels = ['Themes', 'Theme', 'Motif'].flatMap(key => (headers[key] ?? '').split(/[,;\s]+/).filter(Boolean));
  if (!labels.length) {
    const chess = new Chess(fen ?? game?.initialFen);
    const move = uci ?? game?.uciMoves[0];
    const endgame = chess.board().flat().filter(Boolean).length <= 10;
    if (move) {
      try {
        const played = chess.move(move);
        if (played.san.endsWith('#') || game?.positions.at(-1)?.san.endsWith('#')) labels.push('Scacco matto');
        if (played.promotion) labels.push('Promozione');
        if (played.san.endsWith('+')) labels.push(chess.attackers(chess.findPiece({type:'k',color:chess.turn()})[0], played.color).length > 1 ? 'Scacco doppio' : 'Scacco');
        if (played.captured) labels.push('Cattura');
        if (played.san.startsWith('O-O')) labels.push('Arrocco');
      } catch { /* Missing or truncated mainline. */ }
    }
    if (endgame) labels.push('Finale');
    if (!labels.length) labels.push('Manovra');
  }
  for (const key of ['Opening', 'ECO', 'Rating']) if (headers[key]) labels.push(headers[key]);
  return [...new Set(labels)];
}
