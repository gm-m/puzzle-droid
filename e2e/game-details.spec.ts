import { expect } from 'vitest';
import { test } from './browser-fixture';

const pgn = `[Event "Prima partita"]
[White "Anna"]
[Black "Luca"]
[Result "*"]
[Motif "Forchetta"]

1. e4 e5 *

[Event "Seconda partita"]
[White "Marta"]
[Black "Paolo"]
[Result "*"]
[Motif "Inchiodatura"]

1. d4 d5 *`;

test('shows the current game headers in view and puzzle modes', async ({ page }) => {
  page.setDefaultTimeout(5000);
  const library = page.getByRole('link', { name: 'Libreria' });
  const collection = page.getByRole('button', { name: /^Partite di prova/ });
  await library.click();
  await page.locator('input[type="file"]').setInputFiles({
    name: 'Partite di prova.pgn',
    mimeType: 'application/x-chess-pgn',
    buffer: Buffer.from(pgn),
  });
  await collection.click();
  await page.locator('.game-open').filter({ hasText: 'Anna' }).click();

  const details = page.getByRole('button', { name: /Dettagli della partita/ });
  const dialog = page.getByRole('dialog', { name: 'Dettagli della partita' });
  await details.click();
  await expect.poll(() => dialog.getByText('Forchetta', { exact: true }).isVisible()).toBe(true);
  await page.keyboard.press('Escape');
  await expect.poll(() => dialog.isVisible()).toBe(false);
  await expect.poll(() => details.evaluate((button) => button === document.activeElement)).toBe(true);

  await page.locator('.app-topbar').getByRole('button', { name: 'Apri elenco partite' }).click();
  await page.getByRole('complementary', { name: 'Elenco partite libreria' })
    .getByRole('button', { name: /Marta vs Paolo/ }).click();
  await details.click();
  await expect.poll(() => dialog.getByText('Inchiodatura', { exact: true }).isVisible()).toBe(true);
  expect(await dialog.getByText('Forchetta', { exact: true }).count()).toBe(0);
  await dialog.getByRole('button', { name: 'Chiudi finestra' }).click();

  await library.click();
  await collection.click();
  const puzzleMode = page.getByRole('button', { name: 'Puzzle', exact: true });
  await puzzleMode.click();
  await page.locator('.game-open').filter({ hasText: 'Anna' }).click();
  await details.click();
  await expect.poll(() => dialog.getByText('Forchetta', { exact: true }).isVisible()).toBe(true);
  await page.keyboard.press('Escape');
  await expect.poll(() => dialog.isVisible()).toBe(false);
  await expect.poll(() => page.getByRole('button', { name: 'Chiudi sessione puzzle' }).isVisible()).toBe(true);
});
