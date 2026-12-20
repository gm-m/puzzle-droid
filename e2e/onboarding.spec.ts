import { expect } from 'vitest';
import { test } from './browser-fixture';

test('shows the first-run welcome modal on launch and runs the guided puzzle tour', async ({ freshPage: page }) => {
  const welcome = page.getByRole('dialog', { name: 'Percorso iniziale di Puzzle Droid' });
  await welcome.waitFor();
  expect(await welcome.textContent()).toContain('Benvenuto in Puzzle Droid');

  await welcome.getByRole('button', { name: 'Avvia tour guidato' }).click();
  await welcome.waitFor({ state: 'hidden' });

  const tour = page.getByRole('dialog', { name: 'Tour guidato della schermata puzzle' });
  await tour.waitFor();
  expect(await tour.textContent()).toContain('Scacchiera interattiva');
  expect(await page.locator('.puzzle-title h1').textContent()).toContain('Puzzle 1 di');

  await tour.getByRole('button', { name: 'Avanti' }).click();
  await expect.poll(() => tour.textContent()).toContain('Turno, dettagli e pausa');

  await tour.getByRole('button', { name: 'Avanti' }).click();
  await expect.poll(() => tour.textContent()).toContain('Indizio, salta mossa e arrenditi');

  await tour.getByRole('button', { name: 'Avanti' }).click();
  await expect.poll(() => tour.textContent()).toContain('Modalità Studio guidata');

  await tour.getByRole('button', { name: 'Avanti' }).click();
  await expect.poll(() => tour.textContent()).toContain('Navigazione, segnalibri e menu');

  await tour.getByRole('button', { name: 'Inizia a risolvere' }).click();
  await tour.waitFor({ state: 'hidden' });

  // After completing the tour, the puzzle board is ready to use normally.
  await page.locator('cg-board').waitFor();
});

test('shows contextual onboarding guides tailored to each section and dismisses them independently', async ({ freshPage: page }) => {
  const welcome = page.getByRole('dialog', { name: 'Percorso iniziale di Puzzle Droid' });
  await welcome.waitFor();
  await welcome.getByRole('button', { name: 'Scegli da dove iniziare' }).click();
  await welcome.getByRole('button', { name: 'Entra nella libreria' }).click();
  await welcome.waitFor({ state: 'hidden' });

  const sectionGuide = page.locator('.onboarding-section-card');
  await sectionGuide.waitFor();
  await expect.poll(() => sectionGuide.textContent()).toContain('La tua libreria scacchistica');
  await sectionGuide.getByRole('button', { name: 'Ho capito' }).click();
  await sectionGuide.waitFor({ state: 'hidden' });

  // Analysis section shows its own contextual guide
  await page.getByRole('link', { name: 'Analisi' }).click();
  await page.getByRole('heading', { name: 'Analisi con Stockfish' }).waitFor();

  // Puzzle Rush section shows its own contextual guide
  await page.getByRole('link', { name: 'Rush' }).click();
  await page.getByRole('heading', { name: 'Sfida Puzzle Rush' }).waitFor();

  // Woodpecker section shows its own contextual guide
  await page.getByRole('link', { name: 'Woodpecker' }).click();
  await page.getByRole('heading', { name: 'Metodo Woodpecker' }).waitFor();

  // Reloading library keeps the dismissed library guide hidden and does not reopen the welcome modal
  await page.goto('/library');
  await page.getByRole('heading', { name: 'Libreria', exact: true }).waitFor();
  expect(await welcome.count()).toBe(0);
  expect(await sectionGuide.count()).toBe(0);
});
