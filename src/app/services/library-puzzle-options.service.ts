import { Injectable } from '@angular/core';

export interface PuzzleItemOptions {
  autoFirstMove: boolean;
  autoAdvance: boolean;
  autoRotate: boolean;
  woodpecker: boolean;
  studyMode: boolean;
  blindfold: boolean;
  blindfoldSeconds: number;
  blindfoldShowAfterAutoMove: boolean;
  batchEnabled: boolean;
  batchFrom: number;
  batchTo: number | null;
  batchLoop: boolean;
  batchShuffle: boolean;
}

const DEFAULT_PUZZLE_OPTIONS: PuzzleItemOptions = {
  autoFirstMove: false,
  autoAdvance: true,
  autoRotate: true,
  woodpecker: false,
  studyMode: false,
  blindfold: false,
  blindfoldSeconds: 2,
  blindfoldShowAfterAutoMove: false,
  batchEnabled: false,
  batchFrom: 1,
  batchTo: null,
  batchLoop: true,
  batchShuffle: true,
};

export const PUZZLE_OPTIONS_STORAGE_KEY = 'puzzle-droid-library-puzzle-options-v1';

@Injectable({ providedIn: 'root' })
export class LibraryPuzzleOptionsService {
  private readonly byItem = new Map(loadPersistedPuzzleOptions());

  get(itemId: string): PuzzleItemOptions {
    return this.byItem.get(itemId) ?? DEFAULT_PUZZLE_OPTIONS;
  }

  woodpeckerSelected(itemId: string, hasSession: boolean): boolean {
    return this.byItem.get(itemId)?.woodpecker ?? hasSession;
  }

  update(itemId: string, patch: Partial<PuzzleItemOptions>): void {
    this.byItem.set(itemId, { ...this.get(itemId), ...patch });
    persistPuzzleOptions(this.byItem);
  }

  clear(itemId: string): void {
    if (this.byItem.delete(itemId)) persistPuzzleOptions(this.byItem);
  }
}

function loadPersistedPuzzleOptions(): [string, PuzzleItemOptions][] {
  if (typeof localStorage === 'undefined') {
    return [];
  }

  try {
    const parsed = JSON.parse(localStorage.getItem(PUZZLE_OPTIONS_STORAGE_KEY) ?? 'null') as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return [];
    }

    return Object.entries(parsed as Record<string, unknown>).flatMap(([itemId, raw]) => {
      if (!raw || typeof raw !== 'object') return [];
      const stored = raw as Partial<Record<keyof PuzzleItemOptions, unknown>>;
      const options = { ...DEFAULT_PUZZLE_OPTIONS };
      for (const key of Object.keys(DEFAULT_PUZZLE_OPTIONS) as (keyof PuzzleItemOptions)[]) {
        const value = stored[key];
        const expected = typeof DEFAULT_PUZZLE_OPTIONS[key];
        if (typeof value === expected || (key === 'batchTo' && typeof value === 'number')) {
          (options as Record<string, unknown>)[key] = value;
        }
      }
      return [[itemId, options] as [string, PuzzleItemOptions]];
    });
  } catch {
    return [];
  }
}

function persistPuzzleOptions(optionsByItem: Map<string, PuzzleItemOptions>): void {
  if (typeof localStorage === 'undefined') {
    return;
  }

  try {
    localStorage.setItem(PUZZLE_OPTIONS_STORAGE_KEY, JSON.stringify(Object.fromEntries(optionsByItem)));
  } catch {
    // Ignore persistence errors (private mode / quota).
  }
}
