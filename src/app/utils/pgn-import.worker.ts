/// <reference lib="webworker" />

import { pgnParser } from './pgn-parser';

addEventListener('message', ({ data }: MessageEvent<{ id: number; pgn: string }>) => {
  try {
    const games = pgnParser.parsePgnGames(data.pgn, 'worker-validate');
    const valid = games.some((game) => game.positions.length > 1 || Boolean(game.headers?.['FEN']));
    postMessage({ id: data.id, valid });
  } catch {
    postMessage({ id: data.id, valid: false });
  }
});
