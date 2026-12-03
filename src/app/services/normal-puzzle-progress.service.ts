import { DestroyRef, Injectable, inject, signal } from '@angular/core';
import type { PgnLibraryItem } from '../models/library.models';

export const NORMAL_PROGRESS_STORAGE_KEY = 'puzzle-droid-normal-progress-v1';

interface NormalProgress {
  resumeGameId: string | null;
  solved: ReadonlySet<string>;
}

function decodeProgress(raw: string | null): Map<string, NormalProgress> {
  const result = new Map<string, NormalProgress>();
  try {
    const stored = JSON.parse(raw ?? '{}');
    for (const [id, value] of Object.entries(stored)) {
      const entry = value as Partial<{ resumeGameId: string | null; solved: unknown[] }> | null;
      if (!entry || !Array.isArray(entry.solved)) continue;
      result.set(id, {
        resumeGameId: typeof entry.resumeGameId === 'string' ? entry.resumeGameId : null,
        solved: new Set(entry.solved.filter((gameId): gameId is string => typeof gameId === 'string')),
      });
    }
  } catch {
    // Discard malformed data. The next save writes a valid snapshot.
  }
  return result;
}

@Injectable({ providedIn: 'root' })
export class NormalPuzzleProgressService {
  private readonly entries = signal(new Map<string, NormalProgress>());
  private lastStored: string | null = null;

  constructor() {
    this.refresh();
    const onStorage = (event: StorageEvent) => {
      if (event.key === NORMAL_PROGRESS_STORAGE_KEY || event.key === null) this.refresh();
    };
    if (typeof window !== 'undefined') {
      window.addEventListener('storage', onStorage);
      inject(DestroyRef).onDestroy(() => window.removeEventListener('storage', onStorage));
    }
  }

  get(itemId: string): NormalProgress | undefined {
    return this.entries().get(itemId);
  }

  open(itemId: string, gameId: string): boolean {
    this.refresh();
    const entry = this.get(itemId);
    if (entry?.resumeGameId === gameId) return true;
    return this.save(itemId, { resumeGameId: gameId, solved: entry?.solved ?? new Set() });
  }

  solve(item: PgnLibraryItem, index: number, nextInBatch?: number): { nextIndex: number | null; saved: boolean } {
    this.refresh();
    const solved = new Set(this.get(item.id)?.solved);
    const replay = solved.size === item.games.length;
    solved.add(item.games[index].id);
    let nextIndex: number | null = nextInBatch ?? null;
    if (nextInBatch === undefined) {
      if (replay) {
        nextIndex = index + 1 < item.games.length ? index + 1 : null;
      } else {
        for (let offset = 1; offset < item.games.length; offset++) {
          const candidate = (index + offset) % item.games.length;
          if (!solved.has(item.games[candidate].id)) {
            nextIndex = candidate;
            break;
          }
        }
      }
    }
    const resumeGameId = nextIndex === null ? null : item.games[nextIndex].id;
    return { nextIndex, saved: this.save(item.id, { resumeGameId, solved }) };
  }

  remove(itemId: string): void {
    this.refresh();
    if (this.get(itemId)) this.save(itemId, null);
  }

  private refresh(): void {
    try {
      const raw = localStorage.getItem(NORMAL_PROGRESS_STORAGE_KEY);
      if (raw !== this.lastStored) {
        this.entries.set(decodeProgress(raw));
        this.lastStored = raw;
      }
    } catch {
      // Keep the in-memory session when storage is unavailable.
    }
  }

  private save(itemId: string, progress: NormalProgress | null): boolean {
    const entries = new Map(this.entries());
    if (progress) entries.set(itemId, progress);
    else entries.delete(itemId);
    this.entries.set(entries);
    try {
      const raw = JSON.stringify(Object.fromEntries(entries), (_key, value) =>
        value instanceof Set ? [...value] : value,
      );
      localStorage.setItem(NORMAL_PROGRESS_STORAGE_KEY, raw);
      this.lastStored = raw;
      return true;
    } catch {
      return false;
    }
  }
}
