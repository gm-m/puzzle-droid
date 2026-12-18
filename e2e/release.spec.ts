import { expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { Chess } from 'chess.js';
import { test } from './browser-fixture';
import { FAMOUS_TACTICS_ASSETS, pgnParser, STARTING_FEN } from '../src/app/utils/pgn-parser';

test('ships 135 playable tactics and preserves the original 35 games', () => {
  let total = 0;
  for (const file of FAMOUS_TACTICS_ASSETS) {
    const games = pgnParser.parsePgnGames(readFileSync('public/assets/pgn/'+file,'utf8'),file);
    if (file === 'partite-integrali.pgn') {
      expect(games).toHaveLength(35);
      expect(games.every(game => game.uciMoves.length)).toBe(true);
      continue;
    }
    for (const game of games) {
      expect(game.initialFen).not.toBe(STARTING_FEN);
      expect(game.uciMoves.length % 2).toBe(1);
      const board = new Chess(game.initialFen);
      for (const uci of game.uciMoves) board.move(uci);
      if (file !== 'tattiche-vol-1.pgn') expect(board.isCheckmate()).toBe(true);
      total++;
    }
  }
  expect(total).toBe(135);
});

test('starts practice from home, pauses, plays an accessible move and resumes after restart', async ({page}) => {
  await page.setViewportSize({width:360,height:640});
  await page.getByRole('button',{name:'Inizia con 5 puzzle'}).click();
  const bar = page.locator('app-eval-bar .eval-bar');
  expect(await bar.evaluate(el => getComputedStyle(el).transitionDuration)).toBe('0s');
  expect((await bar.boundingBox())?.width).toBe(0);
  await page.getByRole('button',{name:/Pausa ·/}).click();
  await page.getByRole('button',{name:'Riprendi',exact:true}).click();
  const from = page.getByLabel('Pezzo e casa di partenza');
  await from.selectOption('h6',{force:true});
  await page.getByLabel('Casa di arrivo').selectOption('b6',{force:true});
  await page.getByRole('button',{name:'Muovi', exact:true}).press('Enter');
  await expect.poll(()=>page.locator('.puzzle-title h1').innerText()).toContain('Puzzle 2 di 5');
  await page.goto('/');
  await page.getByRole('button',{name:'Riprendi dal puzzle 2'}).click();
  await expect.poll(()=>page.locator('.puzzle-title h1').innerText()).toContain('Puzzle 2 di 5');
  for (const [index, move] of ['a2c3', 'f3h3', 'f7h5', 'f4f1'].entries()) {
    await expect.poll(() => page.locator('.puzzle-title h1').innerText()).toContain(`Puzzle ${index + 2} di 5`);
    await from.selectOption(move.slice(0, 2), {force:true});
    await page.getByLabel('Casa di arrivo').selectOption(move.slice(2), {force:true});
    await page.getByRole('button', {name:'Muovi', exact:true}).press('Enter');
  }
  await page.getByText('Raccolta completata').waitFor();
  await page.getByRole('dialog').getByRole('button', {name:'Analizza con Stockfish'}).click();
  await page.getByRole('dialog').waitFor({state:'hidden'});
});

test('keeps the Rush action and all squares visible across rotation', async ({page}) => {
  await page.setViewportSize({width:360,height:640});
  await page.goto('/rush');
  const start = page.getByRole('button',{name:'Inizia',exact:true});
  await start.waitFor();
  expect(await start.evaluate(el=>{
    const rect=el.getBoundingClientRect();
    return el.contains(document.elementFromPoint(rect.x+rect.width/2,rect.bottom-5));
  })).toBe(true);
  await start.click();
  await page.setViewportSize({width:740,height:360});
  const board = page.locator('cg-board');
  await board.waitFor();
  await expect.poll(async()=>{ const box=await board.boundingBox();return box && box.y>=0 && box.y+box.height<=360; }).toBe(true);
  await page.keyboard.press('Escape');
  await page.reload();
  await page.getByRole('button',{name:'Riprendi la sfida'}).click();
  await page.locator('cg-board').waitFor();
  await page.keyboard.press('Escape');
  await page.getByRole('button',{name:'Termina la partita',exact:true}).click();
  await page.getByText('Partita finita').waitFor();
});

test('restores a full export only after confirmation and refreshes the library',async ({page})=>{
  await page.locator('input[type=file]').setInputFiles({name:'Test.pgn',mimeType:'application/x-chess-pgn',buffer:Buffer.from('[Event "Test"]\n\n1.e4 *')});
  await page.locator('.file-open').waitFor();
  await page.goto('/settings');
  const download=page.waitForEvent('download');
  await page.getByRole('button',{name:'Esporta JSON'}).click();
  const file=await (await download).path();
  const input=page.locator('input[type=file]');
  await input.setInputFiles({name:'prova.json',mimeType:'application/json',buffer:Buffer.from('{"version":2,"libraryItems":[]}')});
  await page.getByText(/Nessun dato modificato/).waitFor();
  await input.setInputFiles(file);
  await page.getByRole('button',{name:'Annulla'}).click();
  await input.setInputFiles(file);
  await page.getByRole('button',{name:'Sostituisci dati'}).click();
  await page.locator('.file-open').waitFor();
  expect(await page.locator('.file-open').innerText()).toContain('Test');
});
