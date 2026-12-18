import { validateGames, type ValidatedPgn } from './pgn-validation';

export async function validatePgnInBackground(pgn: string): Promise<ValidatedPgn> {
  if (typeof Worker === 'undefined') return validateGames(pgn);
  let worker: Worker;
  try {
    worker = new Worker(new URL('./pgn-import.worker', import.meta.url), { type: 'module' });
  } catch {
    return validateGames(pgn);
  }
  try {
    return await new Promise<ValidatedPgn>((resolve, reject) => {
      worker.onmessage = event => resolve(event.data);
      worker.onerror = () => reject(Error('Verifica del file non riuscita.'));
      worker.postMessage({ pgn });
    });
  } finally {
    worker.terminate();
  }
}
