import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import type { LibraryMode, PgnLibraryItem, PositionBookmark } from '../models/library.models';
import { FAMOUS_TACTICS_ASSETS, famousTacticsItemId, formatAssetPgnName, pgnParser } from '../utils/pgn-parser';
import { validatePgnInBackground } from '../utils/pgn-import-validator';
import { woodpeckerKey } from '../utils/woodpecker-key';
import type { WoodpeckerSession } from '../models/woodpecker.models';
import { I18nService, type TranslationKey } from '../i18n/i18n.service';
import { LibraryStorageService, type PersistedLibraryItem } from './library-storage.service';

const BOOKMARK_KEY = 'puzzle-droid-position-bookmarks-v1';

const BUILTIN_ASSET_NAME_KEYS: Record<string, TranslationKey> = {
  'puzzle-misti.pgn': 'builtin.puzzleMisti.name',
  'finali-vol-1.pgn': 'builtin.finaliVol1.name',
  'tattiche-vol-1.pgn': 'builtin.tatticheVol1.name',
  'partite-integrali.pgn': 'builtin.partiteIntegrali.name',
};

@Injectable({ providedIn: 'root' })
export class LibraryService {
  private readonly storage = inject(LibraryStorageService);
  private readonly i18n = inject(I18nService);
  readonly items = signal<PgnLibraryItem[]>([]);
  readonly famous = signal<PgnLibraryItem[]>([]);
  readonly all = computed(() => [...this.items(), ...this.famous()]);
  readonly bookmarks = signal<PositionBookmark[]>([]);
  readonly isLoading = signal(true);
  private loadPromise?: Promise<void>;
  private bookmarksReady?: Promise<void>;
  private bookmarkWrite: Promise<void> = Promise.resolve();
  private libraryWrite: Promise<unknown> = Promise.resolve();

  constructor() {
    // Built-in collections are not persisted: retranslate their names when the language changes.
    effect(() => {
      this.i18n.lang();
      untracked(() => {
        const list = this.famous();
        if (!list.length) {
          return;
        }
        let changed = false;
        const next = list.map((item) => {
          const asset = FAMOUS_TACTICS_ASSETS.find((entry) => famousTacticsItemId(entry) === item.id);
          if (!asset) {
            return item;
          }
          const name = this.builtinAssetName(asset);
          if (item.name === name) {
            return item;
          }
          changed = true;
          return { ...item, name };
        });
        if (changed) {
          this.famous.set(next);
        }
      });
    });
  }

  private builtinAssetName(asset: string): string {
    const key = BUILTIN_ASSET_NAME_KEYS[asset];
    return key ? this.i18n.t(key) : formatAssetPgnName(asset);
  }

  load(): Promise<void> {
    return this.loadPromise ??= Promise.all([
      this.storage.loadAll().then(rows => this.items.set(rows.filter(row => row?.pgn?.trim()).map(row => this.parse(row)))),
      Promise.all(FAMOUS_TACTICS_ASSETS.map(async asset => {
        const response = await fetch('assets/pgn/' + asset).catch(() => null);
        return response?.ok ? this.parse({ id: famousTacticsItemId(asset), name: this.builtinAssetName(asset),
          pgn: await response.text(), mode: asset === 'partite-integrali.pgn' ? 'view' : 'puzzle' }) : null;
      })).then(rows => this.famous.set(rows.filter(row => row !== null))),
      this.bookmarksReady ??= this.loadBookmarks(),
    ]).then(() => {}).finally(() => this.isLoading.set(false));
  }

  private async loadBookmarks(): Promise<void> {
    const saved = await this.storage.records<PositionBookmark>('bookmarks');
    let legacy: PositionBookmark[] = [];
    try { legacy = JSON.parse(localStorage.getItem(BOOKMARK_KEY) ?? '[]'); } catch { /* Invalid legacy JSON. */ }
    const merged = new Map<string, PositionBookmark>();
    for (const [index,b] of [...(Array.isArray(legacy) ? legacy : []), ...saved, ...this.bookmarks()].entries()) {
      if (typeof b?.fen !== 'string' || typeof b.title !== 'string' || !b.title.trim()) continue;
      const id = b.id || 'legacy-' + index;
      merged.set(id, {...b, id, note: b.note || '', createdAt: Number(b.createdAt) || 0});
    }
    this.bookmarks.set([...merged.values()].sort((a, b) => b.createdAt - a.createdAt));
    if (Array.isArray(legacy) && legacy.length) {
      await this.storage.saveRecords('bookmarks', this.bookmarks(), true);
      localStorage.removeItem(BOOKMARK_KEY);
    }
  }

  persistBookmarks(): Promise<void> {
    this.bookmarksReady ??= this.loadBookmarks();
    const write = this.bookmarkWrite.then(async () => {
      await this.bookmarksReady;
      await this.storage.saveRecords('bookmarks', this.bookmarks(), true);
    });
    this.bookmarkWrite = write.catch(() => {});
    return write;
  }

  private enqueue<T>(action: () => Promise<T>): Promise<T> {
    const next = this.libraryWrite.then(action);
    this.libraryWrite = next.catch(() => {});
    return next;
  }

  private parse(row: PersistedLibraryItem): PgnLibraryItem {
    const games = pgnParser.parsePgnGames(row.pgn, row.id);
    const first = games[0];
    return { ...row, name: row.name || 'PGN importato', mode: row.mode === 'puzzle' ? 'puzzle' : 'view',
      games, event: first?.event, white: first?.white, black: first?.black, result: first?.result };
  }

  async importPgn(name: string, pgn: string, mode: LibraryMode): Promise<PgnLibraryItem & { skipped: number[] }> {
    return this.enqueue(async () => {
      await this.load();
      const validated = await validatePgnInBackground(pgn);
      pgn = validated.pgn;
      const duplicate = this.items().find(item => item.pgn.trim() === pgn.trim());
      if (duplicate) throw Error('Già presente in libreria come "' + duplicate.name + '".');
      if (!validated.lengths.length) {
        throw Error('Nessuna partita con mosse valide trovata.');
      }
      const item = this.parse({ id: crypto.randomUUID(), name, pgn, mode, createdAt: Date.now() });
      await this.save([item]);
      return { ...item, skipped: validated.skipped };
    });
  }

  appendGames(id: string, games: string[]): Promise<PgnLibraryItem> {
    return this.enqueue(async () => {
      const original = this.items().find(item => item.id === id && item.mode === 'puzzle');
      if (!original) throw Error('Collezione puzzle non trovata.');
      const item = this.parse({ ...original, pgn: [original.pgn, ...games].join('\n\n') });
      // Legacy sessions include the content hash in their key. Preserve the existing
      // puzzle statistics when appending changes both the count and hash.
      const storageKey = 'puzzle-droid-woodpecker-sessions-v1';
      const sessions: Record<string, WoodpeckerSession> = JSON.parse(localStorage.getItem(storageKey) ?? '{}') ?? {};
      const previousKey = woodpeckerKey(original);
      const session = sessions[previousKey] ?? sessions[id];
      await this.save([item]);
      if (session) {
        delete sessions[previousKey];
        sessions[id] = {...session, gameCount:item.games.length, completed:false};
        localStorage.setItem(storageKey, JSON.stringify(sessions));
      }
      return item;
    });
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
    else this.famous.update(list => list.map(row => row.id === id ? {...row, mode} : row));
  }

  async deleteItem(id: string): Promise<void> {
    await this.storage.deleteItem(id);
    this.items.update(items => items.filter(item => item.id !== id));
  }
}
