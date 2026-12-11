# Puzzle Droid

Puzzle Droid is a local-first chess training and analysis app focused on **fast analysis, structured tactical repetition, and active game study** across desktop, mobile web, and Android.

All collections, bookmarks, training progress, and statistics are stored locally on your device, with full JSON backup and restore support.

## Features

- **Engine Analysis & Free Board**: Analyze any position with Stockfish, Multi-PV candidate lines, configurable depth/lines/skill level, evaluation bar, best-move arrow, FEN/PGN loading, PGN comments, and position bookmarks.
- **PGN Library & Built-in Tactics**: Import multi-game `.pgn` files into local IndexedDB storage with duplicate detection, search, sorting, advanced metadata filters, curated famous tactics, and searchable position bookmarks with notes.
- **Puzzle Training & Woodpecker Method**: Train in Normal or Woodpecker mode with per-collection options (auto first move, auto advance, board auto-rotation, and blindfold / visual memory mode), Micro-Set range drills (with loop & shuffle), optional engine verification of equivalent alternative moves, and instant Stockfish move refutations (*Why is it wrong?*).
- **Woodpecker Dashboard**: Track cycle progress, accuracy, solve speed, streak, deadline risk, accuracy by tactical theme (with one-tap thematic drills), 14-day accuracy trends, spaced-repetition review queues, and cycle-over-cycle deltas.
- **Puzzle Rush**: Play 3-minute, 5-minute, or Survival runs (3 strikes) on any FEN-based puzzle collection with metadata filtering, personal records, and post-run puzzle review.
- **Daily Review (Spaced Repetition)**: Review a unified daily queue of due Woodpecker puzzles, Puzzle Rush mistakes, and bookmarked positions.
- **Game Review & Mistake-to-Puzzle Generator**: Run full Stockfish game analysis with an interactive evaluation graph, White/Black accuracy percentages, blunder/mistake/inaccuracy classification, and one-click extraction of critical mistakes into a trainable puzzle collection.
- **Opening Repertoire Trainer**: Drill PGN variation trees chapter by chapter for White or Black using guided learning and spaced-repetition review, with PGN theoretical notes and coverage/accuracy metrics.
- **Guess the Move (Solitaire Chess)**: Play through master games guessing White, Black, or both sides, with optional Stockfish evaluation of strong alternative moves and a summary of missed moments.
- **Play vs Stockfish & Endgame Gym**: Spar against Stockfish across 4 difficulty presets from any analysis position, bookmark, completed puzzle (*Convert vs Stockfish*), or FEN endgame position, with Free / Win / Draw goals, advantage-loss retries, and post-game analysis.
- **Board & UI Customization**: Light and dark themes, 4 board color themes, 4 piece sets, 3D piece mode, coordinates, last-move highlight, optional auto-queen in analysis, and full JSON backup export/import.

## Getting Started

Install dependencies and start a local development server:

```bash
npm install
npm start
```

Open `http://localhost:4200/` in your browser.

To create a production build in `dist/`:

```bash
npm run build
```

## Running Tests

Unit tests run on Vitest with jsdom. End-to-end tests use Vitest and Playwright's Chromium. Install Chromium once after installing dependencies:

```bash
npx playwright install chromium
```

- `npm test` runs the unit tests in watch mode.
- `npm run test:ci` runs the unit tests once. Add `-- --coverage` for an HTML report and terminal summary.
- `npm run e2e` builds the app and runs the end-to-end suite in headless Chromium.
- `npm run e2e:headed` runs the end-to-end suite with a visible browser window.
- `npm run e2e:debug` opens the Playwright Inspector.

## Android Build

To build the web bundle, sync it with Capacitor, and open the Android project:

```bash
npm run android
```

## GitHub Pages Deployment

This repository is configured to deploy automatically to GitHub Pages using the `gh-pages` branch.

To generate a production build locally with the GitHub Pages base URL:

```bash
npm run build:gh-pages
```

To enable the hosted site on GitHub:

1. Push the repository to GitHub.
2. Open `Settings > Pages` in the GitHub repository.
3. Set the source to `Deploy from a branch`.
4. Select the `gh-pages` branch and the `/ (root)` folder.
5. Save the configuration.

The workflow in `.github/workflows/deploy-gh-pages.yml` publishes the production build to `gh-pages` on each push to `main` or `master` and generates a `404.html` fallback so client-side routes work on GitHub Pages.
