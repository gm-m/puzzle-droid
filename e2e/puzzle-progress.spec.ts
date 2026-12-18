import { expect } from 'vitest';
import { test } from './browser-fixture';

test('resumes each puzzle track independently after reloading the library', async ({ page }) => {
  const pgn = [1, 2, 3].map((n) => `[Event "Puzzle ${n}"]\n[Result "*"]\n\n1. e4 *`).join('\n\n');
  await page.getByRole('link', { name: 'Libreria' }).click();
  await page.locator('input[type="file"]').setInputFiles({
    name: 'Percorsi.pgn', mimeType: 'application/x-chess-pgn', buffer: Buffer.from(pgn),
  });
  const file = page.locator('.file-open').filter({ hasText: 'Percorsi' });
  await file.click();
  await page.getByRole('button', { name: 'Puzzle', exact: true }).click();
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const close = button('Chiudi sessione puzzle');
  const returnToLibrary = async () => {
    await close.click();
    await file.waitFor();
    expect(await page.getByRole('navigation', { name: 'Navigazione principale' }).isVisible()).toBe(true);
  };
  expect(await button('Normale').getAttribute('aria-pressed')).toBe('true');

  await page.locator('.game-open').nth(1).click();
  const board = page.locator('cg-board');
  const box = await board.boundingBox();
  if (!box) throw new Error('Scacchiera non visibile');
  const square = (file: number, rank: number) => ({
    x: (file - 0.5) * box.width / 8, y: (8.5 - rank) * box.height / 8,
  });
  await board.click({ position: square(5, 2) });
  await board.click({ position: square(5, 4) });
  await expect.poll(() => page.locator('.puzzle-title h1').textContent()).toContain('Puzzle 3 di 3');
  await returnToLibrary();
  await page.reload();
  await file.click();
  await button('Riprendi dal puzzle 3').waitFor();
  expect(await page.locator('.game-row').allTextContents()).toEqual([
    expect.stringContaining('Da fare'), expect.stringContaining('Risolto'), expect.stringContaining('Da fare'),
  ]);

  await button('Woodpecker').click();
  await button('Avvia il primo ciclo').waitFor();
  await button('Normale').click();
  await button('Riprendi dal puzzle 3').waitFor();
  await button('Woodpecker').click();
  await button('Avvia il primo ciclo').click();
  await button('Apri elenco partite').click();
  await page.getByRole('complementary', { name: 'Elenco partite libreria' })
    .getByRole('button', { name: /Partita 2/ }).click();
  await returnToLibrary();
  await page.reload();
  await file.click();
  await button('Riprendi il ciclo 1').waitFor();
  expect(await button('Woodpecker').getAttribute('aria-pressed')).toBe('true');
  expect(await page.locator('.game-row').nth(1).textContent()).toContain('Da fare');
  await button('Riprendi il ciclo 1').click();
  await expect.poll(() => page.locator('.puzzle-title h1').textContent()).toContain('Puzzle 2 di 3');
  await returnToLibrary();
  await file.click();
  await button('Normale').click();
  await button('Riprendi dal puzzle 3').click();
  await expect.poll(() => page.locator('.puzzle-title h1').textContent()).toContain('Puzzle 3 di 3');
  expect(await page.locator('.puzzle-title p').textContent()).not.toContain('Ciclo');
});
