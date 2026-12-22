import { expect } from 'vitest';
import type { Locator, Page } from 'playwright';
import { test } from './browser-fixture';

async function openCollection(page: Page, pgn: string) {
  page.setDefaultTimeout(5000);
  await page.getByRole('link', {name:'Libreria'}).click();
  await page.locator('input[type=file]').setInputFiles({name:'Studio.pgn', mimeType:'application/x-chess-pgn', buffer:Buffer.from(pgn)});
  await page.locator('.file-open').filter({hasText:'Studio'}).click();
}

async function play(board: Locator, from: string, to: string) {
  const box = await board.boundingBox();
  if (!box) throw Error('Scacchiera non visibile');
  for (const square of [from,to]) await board.click({position:{
    x:(square.charCodeAt(0)-97+0.5)*box.width/8,
    y:(8.5-Number(square[1]))*box.height/8,
  }});
}

test('keeps the mobile board still after solving and returns to the included files after resuming', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  const collections = page.getByRole('button', { name: 'Raccolte incluse' });
  const file = page.locator('.file-open').filter({ hasText: 'Finali essenziali · Vol. 1' });
  const close = page.getByRole('button', { name: 'Chiudi sessione puzzle' });
  const navigation = page.getByRole('navigation', { name: 'Navigazione principale' });
  await collections.click();
  await file.click();
  await page.getByRole('button', { name: /Opzioni puzzle/ }).click();
  await page.getByRole('checkbox', { name: /Puzzle successivo automatico/ }).uncheck();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Avvia puzzle' }).click();

  const board = page.locator('cg-board');
  await board.waitFor();
  await page.evaluate(() => document.fonts.ready);
  const initial = await board.boundingBox();
  await play(board, 'a1', 'a8');
  await page.getByRole('button', { name: 'Analizza con Stockfish' }).waitFor();
  await page.getByRole('button', { name: 'Gioca contro Stockfish' }).waitFor();
  expect(await board.boundingBox()).toEqual(initial);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360);
  await close.click();

  await file.click();
  await page.getByRole('button', { name: 'Riprendi dal puzzle 2' }).click();
  await close.click();
  await file.waitFor();
  expect(await collections.getAttribute('aria-pressed')).toBe('true');
  expect(await navigation.isVisible()).toBe(true);
  expect(new URL(page.url()).searchParams.has('libraryItem')).toBe(false);
  await navigation.getByRole('link', { name: 'Analisi' }).click();
  await page.getByRole('heading', { name: 'Varianti del motore' }).waitFor();
});

test('keeps the analysis board still when both sides capture', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/analysis');
  const board = page.locator('cg-board');
  await play(board, 'e2', 'e4');
  await play(board, 'd7', 'd5');
  const before = await board.boundingBox();
  await play(board, 'e4', 'd5');
  await page.locator('.history-move-button').filter({ hasText: 'exd5' }).waitFor();
  expect(await board.boundingBox()).toEqual(before);
  await play(board, 'd8', 'd5');
  await page.locator('.history-move-button').filter({ hasText: 'Qxd5' }).waitFor();
  expect(await board.boundingBox()).toEqual(before);
});

test('studies a sideline, repeats it and persists its coverage', async ({page}) => {
  await openCollection(page, '[Event "Aperture"]\n\n1.e4 (1.d4 d5) e5 *');
  await page.getByRole('button',{name:'Studia repertorio aperture'}).click();
  await page.getByRole('button',{name:'Impara nuove linee'}).click();
  const board = page.locator('app-training-board cg-board');
  await play(board,'d2','d4');
  await page.getByText('Ripeti la mossa senza aiuti.').waitFor();
  await play(board,'d2','d4');
  await page.getByText('Linea completata.').waitFor();
  await page.reload();
  await page.getByText(/Copertura 1 \/ 1/).waitFor();
});

test('scores a guess with future PGN comments hidden', async ({page}) => {
  await openCollection(page,'[Event "Studio"]\n\n1.e4 {Controlla il centro} e5 2.Nf3 *');
  await page.locator('.game-more').click();
  await page.getByRole('button',{name:'Indovina la mossa'}).click();
  await page.getByRole('button',{name:'Inizia',exact:true}).click();
  expect(await page.getByText('Controlla il centro',{exact:true}).count()).toBe(0);
  const board = page.locator('app-training-board cg-board');
  await play(board,'e2','e4');
  await page.getByText('Controlla il centro',{exact:true}).waitFor();
  await expect.poll(() => page.locator('app-training-board [data-fen]').getAttribute('data-fen')).toMatch(/ w KQkq - 0 2/);
  await play(board,'g1','f3');
  await page.getByText(/100% · 2 mosse del maestro/).waitFor();
});

test('runs a review with the real worker, extracts a blunder and restores the cache', async ({page}) => {
  await openCollection(page,'[Event "Matto mancato"]\n[FEN "6k1/1p3ppp/8/8/8/8/5PPP/R5K1 w - - 0 1"]\n\n1.Ra6 bxa6 *');
  await page.locator('.game-more').click();
  await page.getByRole('button',{name:'Analizza partita'}).click();
  await page.getByRole('button',{name:'Analizza partita'}).click();
  await page.getByText('Analisi salvata sul dispositivo.').waitFor();
  expect(await page.locator('app-eval-graph circle').count()).toBe(2);
  await page.reload();
  await page.getByText('Analisi salvata sul dispositivo.').waitFor();
  await page.getByRole('button',{name:'Crea collezione puzzle dai tuoi errori'}).click();
  await page.getByRole('button',{name:'Salva collezione'}).click();
  await page.getByRole('link',{name:'Allena ora · Woodpecker'}).click();
  await page.getByRole('button',{name:'Chiudi sessione puzzle'}).waitFor();
});

test('explains an incorrect puzzle move and restores its exact position', async ({page}) => {
  await openCollection(page,'[Event "Prova"]\n\n1.e4 e5 *');
  await page.getByRole('button',{name:'Puzzle',exact:true}).click();
  await page.locator('.game-open').click();
  const board = page.locator('.board-section cg-board');
  const before = await page.locator('.board-section [data-fen]').getAttribute('data-fen');
  await play(board,'d2','d4');
  await page.getByRole('button',{name:'Perché è sbagliata?'}).click();
  const dialog = page.getByRole('dialog',{name:'Confutazione'});
  const arrowLine = dialog.locator('.cg-shapes line').first();
  await arrowLine.waitFor({ state: 'attached' });
  for (const attr of ['x1', 'y1', 'x2', 'y2']) {
    expect(Number.isFinite(Number(await arrowLine.getAttribute(attr)))).toBe(true);
  }
  await dialog.getByRole('button',{name:'Mossa successiva'}).click();
  await dialog.press('Escape');
  await dialog.waitFor({state:'hidden'});
  expect(await page.locator('.board-section [data-fen]').getAttribute('data-fen')).toBe(before);
});

test('updates a marked bookmark at its source after daily review', async ({page}) => {
  await page.getByRole('link',{name:'Libreria'}).click();
  await page.getByRole('button',{name:'Segnalibri',exact:true}).click();
  await page.getByRole('button',{name:'Nuovo segnalibro'}).click();
  const dialog = page.getByRole('dialog',{name:'Nuovo segnalibro'});
  await dialog.getByLabel('Titolo').fill('Finale da ripassare');
  await dialog.getByRole('button',{name:'Salva segnalibro'}).click();
  await page.getByRole('button',{name:'Da ripassare',exact:true}).click();
  await page.getByRole('button',{name:/Ripasso del giorno.*1 posizione/}).click();
  await page.getByRole('button',{name:'Ricordata'}).click();
  await page.getByRole('button',{name:'Continua'}).click();
  await page.getByText('Ripasso completato.').waitFor();
  await page.reload();
  await page.getByText('Nessuna posizione in scadenza.').waitFor();
});

test('plays a real engine reply, resigns and opens the played game', async ({page}) => {
  await page.goto('/analysis');
  await page.getByRole('button',{name:'Apri azioni rapide'}).click();
  await page.getByRole('button',{name:'Gioca da questa posizione'}).click();
  await page.getByRole('button',{name:'Inizia partita'}).click();
  await play(page.locator('app-training-board cg-board'),'e2','e4');
  await expect.poll(() => page.locator('app-training-board [data-fen]').getAttribute('data-fen')).toMatch(/ w \S+ \S+ \d+ 2/);
  await page.getByRole('button',{name:'Abbandona partita'}).click();
  await page.getByRole('button',{name:'Analizza questa partita'}).click();
  await page.getByRole('heading',{name:'Varianti del motore'}).waitFor();
  await expect.poll(() => page.locator('app-chess-board [data-fen]').getAttribute('data-fen')).toMatch(/ w \S+ \S+ \d+ 2/);
});

test('keeps the analysis board layout when playing from a position', async ({page}) => {
  await page.goto('/analysis');
  const board = page.locator('cg-board');
  await play(board, 'e2', 'e4');
  const position = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';
  const positionBoard = page.locator('app-chess-board [data-fen]');
  await expect.poll(() => positionBoard.getAttribute('data-fen')).toContain(position);
  const widths = [1280, 390];
  const analysisBoards = [];
  for (const width of widths) {
    await page.setViewportSize({width, height: 800});
    // Chessground updates its container in ResizeObserver, after viewport resizing.
    // Wait for the new square size before recording the reference dimensions.
    await expect.poll(() => board.evaluate(el => {
      const wrap = el.closest('.cg-wrap')!.getBoundingClientRect();
      const expected = Math.floor(wrap.width * devicePixelRatio / 8) * 8 / devicePixelRatio;
      return el.getBoundingClientRect().width === expected;
    })).toBe(true);
    analysisBoards.push(await board.boundingBox());
  }

  await page.getByRole('button', {name: 'Apri azioni rapide'}).click();
  await page.getByRole('button', {name: 'Gioca da questa posizione'}).click();
  await page.getByRole('checkbox', {name: /Mostra barra eval/}).check();
  await page.getByRole('button', {name: 'Inizia partita'}).click();
  await expect.poll(() => positionBoard.getAttribute('data-fen')).toContain(position);

  for (const [index, width] of widths.entries()) {
    await page.setViewportSize({width, height: 800});
    const classic = analysisBoards[index]!;
    // The evaluation bar animates its width after it is enabled in setup.
    await expect.poll(async () => (await board.boundingBox())?.x).toBeCloseTo(classic.x, 0);
    await expect.poll(async () => (await board.boundingBox())?.width).toBeCloseTo(classic.width, 0);
    const playing = (await board.boundingBox())!;
    const moves = (await page.getByRole('heading', {name: 'Mosse giocate'}).boundingBox())!;
    if (width > 900) {
      expect(moves.x).toBeGreaterThan(playing.x + playing.width);
    } else {
      expect(moves.y).toBeGreaterThan(playing.y + playing.height);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    }
  }
});

test('shows the study tools in analysis without horizontal scrolling on a phone', async ({ page }) => {
  page.setDefaultTimeout(8000);
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto('/analysis');
  await page.locator('cg-board').waitFor();
  await page.locator('.onboarding-hint-close').click();
  const trigger = page.getByRole('button', { name: 'Strumenti di studio' });
  expect(await page.locator('app-coach-tools').count()).toBe(0);
  await trigger.click();
  const status = page.locator('app-coach-tools [role=status]');
  await page.getByRole('button', { name: 'Inattivi', exact: true }).click();
  await status.filter({ hasText: 'da sviluppare' }).waitFor();
  await page.getByRole('button', { name: 'Minaccia', exact: true }).click();
  await status.filter({ hasText: 'Minaccia se passi' }).waitFor({ timeout: 20000 });
  expect(await page.getByRole('button', { name: 'Inattivi', exact: true }).getAttribute('aria-pressed')).toBe('false');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360);
  for (const name of ['Focus', 'Apri azioni rapide']) {
    const box = await page.getByRole('button', { name, exact: true }).boundingBox();
    expect(box!.x + box!.width).toBeLessThanOrEqual(348);
  }
  await trigger.click();
  await page.locator('app-coach-tools').waitFor({ state: 'detached' });
});
