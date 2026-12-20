import 'fake-indexeddb/auto';
import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { LibraryService } from './library.service';
import { I18nService } from '../i18n/i18n.service';
import { famousTacticsItemId } from '../utils/pgn-parser';
import type { PgnLibraryItem } from '../models/library.models';

function builtinItem(asset: string, name: string): PgnLibraryItem {
  return {
    id: famousTacticsItemId(asset),
    name,
    pgn: '1. e4 e5',
    mode: 'puzzle',
    games: [],
  };
}

describe('LibraryService built-in collection names', () => {
  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [provideZonelessChangeDetection()],
    });
  });

  it('retranslates built-in collection names when the language changes', () => {
    const library = TestBed.inject(LibraryService);
    const i18n = TestBed.inject(I18nService);

    library.famous.set([
      builtinItem('puzzle-misti.pgn', 'Puzzle misti'),
      builtinItem('finali-vol-1.pgn', 'Finali essenziali · Vol. 1'),
      builtinItem('tattiche-vol-1.pgn', 'Tattiche Vol 1'),
    ]);
    TestBed.tick();

    expect(library.famous().map((item) => item.name)).toEqual([
      'Puzzle misti',
      'Finali essenziali · Vol. 1',
      'Tattiche Vol 1',
    ]);

    i18n.setLanguage('en');
    TestBed.tick();

    expect(library.famous().map((item) => item.name)).toEqual([
      'Mixed puzzles',
      'Essential endgames · Vol. 1',
      'Tactics Vol 1',
    ]);

    i18n.setLanguage('it');
    TestBed.tick();

    expect(library.famous().map((item) => item.name)).toEqual([
      'Puzzle misti',
      'Finali essenziali · Vol. 1',
      'Tattiche Vol 1',
    ]);
  });

  it('leaves non built-in items untouched when the language changes', () => {
    const library = TestBed.inject(LibraryService);
    const i18n = TestBed.inject(I18nService);

    library.famous.set([
      { id: 'user-generated-id', name: 'Raccolta personale', pgn: '1. e4 e5', mode: 'puzzle', games: [] },
    ]);
    TestBed.tick();

    i18n.setLanguage('en');
    TestBed.tick();

    expect(library.famous()[0].name).toBe('Raccolta personale');
  });
});
