/// <reference lib="webworker" />
import { validateGames } from './pgn-validation';

addEventListener('message', ({ data }: MessageEvent<{ pgn: string }>) => {
  postMessage(validateGames(data.pgn));
});
