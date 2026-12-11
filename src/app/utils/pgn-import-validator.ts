import { pgnParser } from './pgn-parser';

let nextRequestId = 1;

function validateSync(pgn: string): boolean {
  const games = pgnParser.parsePgnGames(pgn, 'sync-validate');
  return games.some((game) => game.positions.length > 1 || Boolean(game.headers?.['FEN']));
}

export function validatePgnInBackground(pgn: string): Promise<boolean> {
  if (typeof Worker === 'undefined') {
    return Promise.resolve(validateSync(pgn));
  }

  return new Promise<boolean>((resolve) => {
    let worker: Worker;
    try {
      worker = new Worker(new URL('./pgn-import.worker', import.meta.url), { type: 'module' });
    } catch {
      resolve(validateSync(pgn));
      return;
    }

    const id = nextRequestId++;
    const finish = (valid: boolean) => {
      worker.terminate();
      resolve(valid);
    };

    worker.onmessage = (event: MessageEvent<{ id: number; valid: boolean }>) => {
      if (event.data?.id === id) {
        finish(Boolean(event.data.valid));
      }
    };
    worker.onerror = () => {
      finish(validateSync(pgn));
    };
    worker.postMessage({ id, pgn });
  });
}
