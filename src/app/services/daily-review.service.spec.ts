import 'fake-indexeddb/auto';
import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { DailyReviewService } from './daily-review.service';
import { LibraryService } from './library.service';
import { LibraryStorageService } from './library-storage.service';
import { normalizedFen, parsePgnTree } from '../utils/pgn-tree-parser';

describe('DailyReviewService (repertoire SRS integration)', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('includes due opening repertoire positions and updates their SRS schedule', async () => {
    TestBed.configureTestingModule({
      providers: [provideZonelessChangeDetection()],
    });
    const library = TestBed.inject(LibraryService);
    const storage = TestBed.inject(LibraryStorageService);
    const daily = TestBed.inject(DailyReviewService);

    const pgn = '[Event "Italian"]\n\n1. e4 e5 (1... c5 2. Nf3) 2. Nf3 Nc6 *';
    const item = await library.importPgn('Repertorio Test', pgn, 'view');
    const root = parsePgnTree(pgn);
    const afterE4 = root.children[0];
    const nodeKey = `${item.id}:${normalizedFen(afterE4.fen)}`;

    await storage.saveRecords('repertoire-progress', [
      {
        nodeKey,
        ease: 2.5,
        intervalDays: 1,
        dueAt: Date.now() - 10_000,
        correctStreak: 1,
        wrongCount: 0,
        lastReviewedAt: Date.now() - 86_400_000,
        attempts: 1,
      },
    ]);

    await daily.loadRepertoireProgress();
    daily.refresh();

    const repItems = daily.dueItems().filter((entry) => entry.source === 'repertoire');
    expect(repItems.length).toBe(1);
    expect(repItems[0].acceptedMoves).toEqual(['e7e5', 'c7c5']);

    await daily.recordOutcome(repItems[0], true, 1200);
    expect(daily.dueItems().filter((entry) => entry.source === 'repertoire').length).toBe(0);
  });
});
