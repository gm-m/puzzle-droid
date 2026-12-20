import { chromium, type Browser, type Page } from 'playwright';
import { afterAll, beforeAll, inject, test as base } from 'vitest';

let browser: Browser;

const mode = process.env['E2E_MODE'];

const COMPLETED_ONBOARDING = JSON.stringify({
  version: 2,
  selectedGoal: null,
  completedSteps: [],
  seenHints: [],
  dismissedSections: ['library', 'library-detail', 'puzzle', 'analysis', 'rush', 'woodpecker'],
  welcomeCompletedAt: '2026-01-01T00:00:00.000Z',
  tourCompletedAt: '2026-01-01T00:00:00.000Z',
  completedAt: '2026-01-01T00:00:00.000Z',
  dismissedAt: null,
  preexistingActivity: false,
});

export const test = base.extend<{ page: Page; freshPage: Page }>({
  page: async ({}, use) => {
    const context = await browser.newContext({
      baseURL: inject('baseURL'),
      viewport: { width: 1280, height: 720 },
    });
    await context.addInitScript((state: string) => {
      if (!localStorage.getItem('puzzle-droid-onboarding-v2')) {
        localStorage.setItem('puzzle-droid-onboarding-v2', state);
      }
    }, COMPLETED_ONBOARDING);
    try {
      const page = await context.newPage();
      if (mode === 'debug') await page.pause();
      await page.goto('/');
      await use(page);
    } finally {
      await context.close();
    }
  },
  freshPage: async ({}, use) => {
    const context = await browser.newContext({
      baseURL: inject('baseURL'),
      viewport: { width: 1280, height: 720 },
    });
    try {
      const page = await context.newPage();
      if (mode === 'debug') await page.pause();
      await page.goto('/');
      await use(page);
    } finally {
      await context.close();
    }
  },
});

beforeAll(async () => {
  browser = await chromium.launch({ headless: mode !== 'headed' && mode !== 'debug' });
});

afterAll(async () => {
  await browser?.close();
});
