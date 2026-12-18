import type { Page } from 'playwright';
import { expect } from 'vitest';
import { test } from './browser-fixture';

const bookmarkTitle = 'E2E Bookmark';
const updatedBookmarkTitle = 'E2E Bookmark Updated';
const bookmarkNote = 'Creato da Playwright';
const updatedBookmarkNote = 'Aggiornato da Playwright';

async function openAnalysisBookmarkModal(page: Page) {
  await page.goto('/analysis');
  const analysisPanel = page.locator('app-analysis-panel.analysis-workspace-panel');
  await analysisPanel.getByRole('button', { name: 'Salva la posizione nei segnalibri' }).click();
  const dialog = page.getByRole('dialog', { name: 'Salva posizione nei segnalibri' });
  await expect.poll(() => dialog.isVisible()).toBe(true);
}

async function goToBookmarksTab(page: Page) {
  await page.getByRole('link', { name: 'Libreria' }).click();
  await expect.poll(() => new URL(page.url()).pathname).toMatch(/\/library/);
  const heading = page.getByRole('heading', { name: 'Libreria', exact: true });
  const bookmarkTab = page.getByRole('button', { name: 'Segnalibri', exact: true });
  await expect.poll(() => heading.isVisible()).toBe(true);
  await bookmarkTab.click();
  await expect.poll(() => bookmarkTab.getAttribute('aria-pressed')).toBe('true');
}

test('can create a bookmark for a FEN directly from the empty bookmarks tab', async ({ page }) => {
  const fen = '4k3/8/8/8/8/8/8/4K3 b - - 0 1';
  await goToBookmarksTab(page);
  await expect.poll(() => page.getByText('Nessun segnalibro', { exact: true }).isVisible()).toBe(true);

  await page.getByRole('button', { name: 'Nuovo segnalibro' }).click();
  const dialog = page.getByRole('dialog', { name: 'Nuovo segnalibro' });
  const fenInput = dialog.getByLabel('FEN della posizione');
  await expect.poll(() => fenInput.inputValue()).toMatch(/ w KQkq - 0 1$/);
  await dialog.getByLabel('Titolo').fill(bookmarkTitle);
  await fenInput.fill('FEN errata');
  await dialog.getByRole('button', { name: 'Salva segnalibro' }).click();
  await expect.poll(() => dialog.getByRole('alert').textContent()).toBe('Inserisci una FEN valida.');

  await fenInput.fill(fen);
  await dialog.getByLabel('Nota breve').fill(bookmarkNote);
  await dialog.getByRole('button', { name: 'Salva segnalibro' }).click();
  await expect.poll(() => dialog.isVisible()).toBe(false);
  const bookmark = page.locator('.bookmark-open').filter({ hasText: bookmarkTitle });
  await expect.poll(() => bookmark.textContent()).toContain(fen);
  await expect.poll(() => bookmark.textContent()).toContain(bookmarkNote);
  expect(new URL(page.url()).pathname).toMatch(/\/library/);

  await page.reload();
  await page.getByRole('button', { name: 'Segnalibri', exact: true }).click();
  await bookmark.click();
  await expect.poll(() => new URL(page.url()).pathname).toMatch(/\/analysis/);
  await expect.poll(() => page.getByText(`Segnalibro caricato: ${bookmarkTitle}`, { exact: true }).isVisible()).toBe(true);
});

test('can create a bookmark from analysis and reopen it from library', async ({ page }) => {
  await openAnalysisBookmarkModal(page);

  const dialog = page.getByRole('dialog', { name: 'Salva posizione nei segnalibri' });
  const title = dialog.getByLabel('Titolo');
  await expect.poll(() => title.evaluate((element) => element.matches(':focus'))).toBe(true);
  await title.fill(bookmarkTitle);
  await dialog.getByLabel('Nota breve').fill(bookmarkNote);
  await page.getByRole('button', { name: 'Salva posizione corrente' }).click();

  await goToBookmarksTab(page);
  await expect.poll(() => page.getByText(bookmarkTitle).isVisible()).toBe(true);
  await expect.poll(() => page.getByText(bookmarkNote).isVisible()).toBe(true);

  await page.locator('.bookmark-open').filter({ hasText: bookmarkTitle }).click();
  await expect.poll(() => new URL(page.url()).pathname).toMatch(/\/analysis/);
  const engineHeading = page.getByRole('heading', { name: 'Varianti del motore' });
  await expect.poll(() => engineHeading.isVisible()).toBe(true);
  await expect.poll(() => page.getByRole('link', { name: 'Analisi' }).isVisible()).toBe(true);
});

test('can edit and delete a bookmark from library', async ({ page }) => {
  await openAnalysisBookmarkModal(page);

  const dialog = page.getByRole('dialog', { name: 'Salva posizione nei segnalibri' });
  const title = dialog.getByLabel('Titolo');
  await expect.poll(() => title.evaluate((element) => element.matches(':focus'))).toBe(true);
  await title.fill(bookmarkTitle);
  await dialog.getByLabel('Nota breve').fill(bookmarkNote);
  await page.getByRole('button', { name: 'Salva posizione corrente' }).click();

  await goToBookmarksTab(page);
  const bookmarkCard = page.locator('.bookmark-card').filter({ hasText: bookmarkTitle });
  await bookmarkCard.getByRole('button', { name: 'Modifica' }).click();
  const editForm = page.locator('.bookmark-edit');
  await expect.poll(() => editForm.isVisible()).toBe(true);

  await editForm.getByLabel('Titolo').fill(updatedBookmarkTitle);
  await editForm.getByLabel('Nota breve').fill(updatedBookmarkNote);
  await editForm.getByRole('button', { name: 'Salva' }).click();

  await expect.poll(() => page.getByText(updatedBookmarkTitle).isVisible()).toBe(true);
  await expect.poll(() => page.getByText(updatedBookmarkNote).isVisible()).toBe(true);

  const updatedCard = page.locator('.bookmark-card').filter({ hasText: updatedBookmarkTitle });
  await updatedCard.getByRole('button', { name: 'Elimina' }).click();
  const confirmDialog = page.getByRole('dialog', { name: 'Eliminare il segnalibro?' });
  await expect.poll(() => confirmDialog.isVisible()).toBe(true);
  await confirmDialog.getByRole('button', { name: 'Elimina' }).click();

  await expect.poll(() => updatedCard.count()).toBe(0);
  await expect.poll(() => page.getByText('Nessun segnalibro', { exact: true }).isVisible()).toBe(true);
});
