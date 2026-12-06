import { Injectable, signal } from '@angular/core';
import { NO_METADATA_FILTERS, type MetadataFilters } from '../utils/metadata-filters';
import { RUSH_MODES, type RushBest, type RushMode, type RushPrefs, type RushRunSummary } from '../models/puzzle-rush.models';

const STORAGE_KEY = 'puzzle-droid-puzzle-rush-v1';
const HISTORY_LIMIT = 50;

export interface RushMistake { id: string; fen: string; moves: string[]; label: string; dueAt: number; wrongCount: number }

interface RushStore {
  mistakes: RushMistake[];
  prefs: RushPrefs;
  filtersByCollection: Record<string, MetadataFilters>;
  best: Record<string, RushBest>;
  history: RushRunSummary[];
}

const DEFAULT_PREFS: RushPrefs = { collectionId: null, mode: 'blitz3', opponentMovesFirst: false };

/** Personal bests per collection, mode and filter selection, plus recent runs and setup preferences. */
@Injectable({ providedIn: 'root' })
export class PuzzleRushRecordsService {
  private readonly store = signal<RushStore>(readStore());

  readonly mistakes = () => this.store().mistakes;
  saveMistakes(entries: RushMistake[]) {
    const merged = new Map(this.mistakes().map(entry => [entry.id, entry]));
    for (const entry of entries) merged.set(entry.id, { ...entry, wrongCount: (merged.get(entry.id)?.wrongCount ?? 0) + 1 });
    this.write({ ...this.store(), mistakes: [...merged.values()].sort((a,b) => b.dueAt - a.dueAt).slice(0,200) });
  }
  reviewMistake(id: string, solved: boolean) {
    this.write({ ...this.store(), mistakes: this.mistakes().flatMap(entry => entry.id !== id ? [entry] : solved ? [] :
      [{ ...entry, dueAt: Date.now() + 900000, wrongCount: entry.wrongCount + 1 }]) });
  }

  readonly prefs = () => this.store().prefs;

  updatePrefs(partial: Partial<RushPrefs>): void {
    this.write({ ...this.store(), prefs: { ...this.store().prefs, ...partial } });
  }

  filtersFor(collectionId: string): MetadataFilters {
    const filters = this.store().filtersByCollection;
    return Object.hasOwn(filters, collectionId) ? filters[collectionId] : NO_METADATA_FILTERS;
  }

  setFilters(collectionId: string, filters: MetadataFilters): void {
    const current = this.store();
    const filtersByCollection = { ...current.filtersByCollection };
    if (filters.length) filtersByCollection[collectionId] = filters;
    else delete filtersByCollection[collectionId];
    this.write({ ...current, filtersByCollection });
  }

  best(collectionId: string, mode: RushMode, filters: MetadataFilters = NO_METADATA_FILTERS): RushBest | null {
    return this.store().best[recordKey(collectionId, mode, filters)] ?? null;
  }

  history(collectionId?: string): RushRunSummary[] {
    const history = this.store().history;
    return collectionId ? history.filter((run) => run.collectionId === collectionId) : history;
  }

  /** Saves a finished run and tells whether it beat the previous best. */
  recordRun(run: RushRunSummary): { isNewBest: boolean; previousBest: RushBest | null } {
    const key = recordKey(run.collectionId, run.mode, run.filters);
    const current = this.store();
    const previousBest = current.best[key] ?? null;
    const isNewBest = run.score > 0 && run.score > (previousBest?.score ?? 0);

    this.write({
      ...current,
      best: isNewBest ? { ...current.best, [key]: { score: run.score, at: run.at } } : current.best,
      history: [run, ...current.history].slice(0, HISTORY_LIMIT),
    });
    return { isNewBest, previousBest };
  }

  private write(next: RushStore): void {
    this.store.set(next);
    if (typeof localStorage === 'undefined') return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore persistence errors (private mode / quota): records stay in memory.
    }
  }
}

function recordKey(collectionId: string, mode: RushMode, filters: MetadataFilters = NO_METADATA_FILTERS): string {
  if (!filters.length) return `${collectionId}|${mode}`;
  const valuesByTag = new Map(filters);
  const sorted = [...valuesByTag.keys()].sort().map(tag => [tag, [...valuesByTag.get(tag)!].sort()]);
  return JSON.stringify([collectionId, mode, sorted]);
}

function isMetadataFilters(value: unknown): value is MetadataFilters {
  return Array.isArray(value) && value.every(entry =>
    Array.isArray(entry) && entry.length === 2 && typeof entry[0] === 'string' &&
    Array.isArray(entry[1]) && entry[1].length > 0 && entry[1].every(value => typeof value === 'string' && value.length > 0),
  );
}

function isMode(value: unknown): value is RushMode {
  return typeof value === 'string' && value in RUSH_MODES;
}

function readStore(): RushStore {
  const empty: RushStore = { mistakes: [], prefs: { ...DEFAULT_PREFS }, filtersByCollection: {}, best: {}, history: [] };
  if (typeof localStorage === 'undefined') return empty;

  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') as Partial<RushStore> | null;
    if (!raw || typeof raw !== 'object') return empty;

    const prefs = (raw.prefs ?? {}) as Partial<RushPrefs>;
    const best = Object.fromEntries(
      Object.entries(raw.best ?? {}).filter(
        ([, entry]) => entry && Number.isFinite(entry.score) && Number.isFinite(entry.at),
      ),
    );
    const history = (Array.isArray(raw.history) ? raw.history : []).filter(
      (run): run is RushRunSummary => Boolean(run) && typeof run.collectionId === 'string' && isMode(run.mode),
    );

    return {
      mistakes: Array.isArray(raw.mistakes) ? raw.mistakes.filter(m => m?.fen && Array.isArray(m.moves)) : [],
      prefs: {
        collectionId: typeof prefs.collectionId === 'string' ? prefs.collectionId : null,
        mode: isMode(prefs.mode) ? prefs.mode : DEFAULT_PREFS.mode,
        opponentMovesFirst: prefs.opponentMovesFirst === true,
      },
      filtersByCollection: Object.fromEntries(
        Object.entries(raw.filtersByCollection ?? {}).filter(([, filters]) => isMetadataFilters(filters)),
      ),
      best,
      history: history.slice(0, HISTORY_LIMIT),
    };
  } catch {
    return empty;
  }
}
