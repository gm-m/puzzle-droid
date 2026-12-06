import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { IDBFactory } from 'fake-indexeddb';
import { vi } from 'vitest';

import { LEGACY_LIBRARY_STORAGE_KEY, LibraryStorageService, type PersistedLibraryItem } from './library-storage.service';

const item = (id: string, createdAt: number): PersistedLibraryItem => ({
  id,
  name: `${id}.pgn`,
  pgn: '1. e4 *',
  mode: 'view',
  createdAt,
});

describe('LibraryStorageService', () => {
  const createService = () => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [provideZonelessChangeDetection()] });
    return TestBed.inject(LibraryStorageService);
  };

  beforeEach(() => {
    vi.stubGlobal('indexedDB', new IDBFactory());
    localStorage.removeItem(LEGACY_LIBRARY_STORAGE_KEY);
  });

  afterEach(() => vi.unstubAllGlobals());

  it('should migrate legacy localStorage items preserving order and remove the legacy key', async () => {
    localStorage.setItem(
      LEGACY_LIBRARY_STORAGE_KEY,
      JSON.stringify([
        { id: 'newest', name: 'a', pgn: '1. e4 *', mode: 'view' },
        { id: 'oldest', name: 'b', pgn: '1. d4 *', mode: 'puzzle' },
      ]),
    );

    const items = await createService().loadAll();

    expect(items.map((entry) => entry.id)).toEqual(['newest', 'oldest']);
    expect(localStorage.getItem(LEGACY_LIBRARY_STORAGE_KEY)).toBeNull();
    expect((await createService().loadAll()).map((entry) => entry.id)).toEqual(['newest', 'oldest']);
  });

  it('should put, update and delete items per id', async () => {
    const service = createService();
    await service.putItems([item('one', 1), item('two', 2)]);
    await service.putItems([{ ...item('one', 1), mode: 'puzzle' }]);
    await service.deleteItem('two');

    const reloaded = await createService().loadAll();

    expect(reloaded.map((entry) => [entry.id, entry.mode])).toEqual([['one', 'puzzle']]);
    expect(service.snapshot().map((entry) => entry.id)).toEqual(['one']);
  });

  it('upgrades a version 1 database in place and rolls back an invalid multi-store restore', async () => {
    await new Promise<void>((resolve,reject) => {
      const open = indexedDB.open('puzzle-droid',1);
      open.onupgradeneeded = () => open.result.createObjectStore('library-items',{keyPath:'id'}).put(item('original',1));
      open.onsuccess = () => { open.result.close(); resolve(); };
      open.onerror = () => reject(open.error);
    });
    const service = createService();
    expect((await service.loadAll())[0].id).toBe('original');
    await service.saveRecords('repertoire-progress',[{nodeKey:'chapter:A',dueAt:1}]);
    await expect(service.replaceAll([item('new',2)],{'repertoire-progress':[{missingKey:1}]})).rejects.toThrow();
    expect((await service.loadAll())[0].id).toBe('original');
    expect(await service.record('repertoire-progress','chapter:A')).toEqual({nodeKey:'chapter:A',dueAt:1});
  });

  it('should replace all items', async () => {
    const service = createService();
    await service.putItems([item('old', 1)]);
    await service.replaceAll([item('a', 5), item('b', 9)]);

    expect((await createService().loadAll()).map((entry) => entry.id)).toEqual(['b', 'a']);
  });
});
