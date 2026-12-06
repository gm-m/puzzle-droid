import { Injectable, computed, inject, signal } from '@angular/core';
import type { PositionBookmark } from '../components/analysis-panel/analysis-panel';
import type { LibraryMode, PgnLibraryItem } from '../models/library.models';
import { FAMOUS_TACTICS_ASSETS, famousTacticsItemId, formatAssetPgnName, pgnParser } from '../utils/pgn-parser';
import { LibraryStorageService, type PersistedLibraryItem } from './library-storage.service';

const BOOKMARK_KEY = 'puzzle-droid-position-bookmarks-v1';

@Injectable({ providedIn: 'root' })
export class LibraryService {
  private readonly storage = inject(LibraryStorageService);
  readonly items = signal<PgnLibraryItem[]>([]);
  readonly famous = signal<PgnLibraryItem[]>([]);
  readonly all = computed(() => [...this.items(), ...this.famous()]);
  readonly bookmarks = signal<PositionBookmark[]>([]);
  readonly isLoading = signal(true);
  private loadPromise?: Promise<void>;
  private bookmarksEdited = false;

  load(): Promise<void> {
    return this.loadPromise ??= Promise.all([
      this.storage.loadAll().then(rows => this.items.set(rows.filter(row => row?.pgn?.trim()).map(row => this.parse(row)))),
      Promise.all(FAMOUS_TACTICS_ASSETS.map(async asset => {
        const response = await fetch('assets/pgn/' + asset).catch(() => null);
        return response?.ok ? this.parse({ id: famousTacticsItemId(asset), name: formatAssetPgnName(asset),
          pgn: await response.text(), mode: 'puzzle' }) : null;
      })).then(rows => this.famous.set(rows.filter(row => row !== null))),
      this.loadBookmarks(),
    ]).then(() => {}).finally(() => this.isLoading.set(false));
  }

  private async loadBookmarks(): Promise<void> {
    const saved = await this.storage.records<PositionBookmark>('bookmarks');
    let legacy: PositionBookmark[] = [];
    try { legacy = JSON.parse(localStorage.getItem(BOOKMARK_KEY) ?? '[]'); } catch { /* Invalid legacy JSON. */ }
    if (this.bookmarksEdited) return;
    const merged = new Map([...Array.isArray(legacy) ? legacy : [], ...saved]
      .filter(b => b?.fen && b.title).map(b => [b.id, b]));
    this.bookmarks.set([...merged.values()].sort((a, b) => b.createdAt - a.createdAt));
    if (legacy?.length) await this.persistBookmarks();
  }

  async persistBookmarks(): Promise<void> {
    this.bookmarksEdited = true;
    await this.storage.saveRecords('bookmarks', this.bookmarks(), true);
    localStorage.removeItem(BOOKMARK_KEY);
  }

  private parse(row: PersistedLibraryItem): PgnLibraryItem {
    const games = pgnParser.parsePgnGames(row.pgn, row.id);
    const first = games[0];
    return { ...row, name: row.name || 'PGN importato', mode: row.mode === 'puzzle' ? 'puzzle' : 'view',
      games, event: first?.event, white: first?.white, black: first?.black, result: first?.result };
  }

  async importPgn(name: string, pgn: string, mode: LibraryMode): Promise<PgnLibraryItem> {
    await this.load();
    if (this.items().some(item => item.pgn.trim() === pgn.trim())) throw Error('PGN già presente in libreria.');
    const item = this.parse({ id: crypto.randomUUID(), name, pgn, mode, createdAt: Date.now() });
    if (!item.games.some(game => game.positions.length > 1 || game.headers?.['FEN'])) throw Error('Nessuna partita valida.');
    await this.save([item]);
    return item;
  }

  async appendGames(id: string, games: string[]): Promise<PgnLibraryItem> {
    const original = this.items().find(item => item.id === id && item.mode === 'puzzle');
    if (!original) throw Error('Collezione puzzle non trovata.');
    const item = this.parse({ ...original, pgn: [original.pgn, ...games].join('\n\n') });
    await this.save([item]);
    return item;
  }

  createGeneratedCollection(name: string, games: string[], mode: LibraryMode) {
    return this.importPgn(name, games.join('\n\n'), mode);
  }

  async save(items: PgnLibraryItem[]): Promise<void> {
    await this.load();
    await this.storage.putItems(items.map(({id,name,pgn,mode,woodpeckerInitialTargetDays,createdAt}) =>
      ({id,name,pgn,mode,woodpeckerInitialTargetDays,createdAt})));
    const updates = new Map(items.map(item => [item.id, item]));
    this.items.update(current => [...updates.values(), ...current.filter(item => !updates.has(item.id))]
      .sort((a,b) => (b.createdAt ?? 0) - (a.createdAt ?? 0)));
  }

  async updateMode(id: string, mode: LibraryMode): Promise<void> {
    const item = this.items().find(entry => entry.id === id);
    if (item) await this.save([{ ...item, mode }]);
  }

  async deleteItem(id: string): Promise<void> {
    await this.storage.deleteItem(id);
    this.items.update(items => items.filter(item => item.id !== id));
  }
}
