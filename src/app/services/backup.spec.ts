import { IDBFactory } from 'fake-indexeddb';
import { vi } from 'vitest';
import { validateBackup } from './backup';
import { LibraryStorageService } from './library-storage.service';

describe('Backup', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  it('rejects partial, duplicate and unsupported backups before writing', () => {
    const row = {id:'x',name:'test',pgn:'1.e4 *',mode:'view'};
    const full = {version:1, exportedAt:1, libraryItems:[row], settings:null, woodpeckerSessions:null, woodpeckerAnalytics:{}};
    expect(validateBackup(JSON.stringify(full)).items).toHaveLength(1);
    for (const invalid of [{version:2,libraryItems:[]},{...full,version:3},{...full,version:2},{...full,libraryItems:[row,row]}]) {
      expect(() => validateBackup(JSON.stringify(invalid))).toThrow();
    }
  });

  it('rolls back both stores if local progress cannot be written', async () => {
    vi.stubGlobal('indexedDB',new IDBFactory());
    const storage = new LibraryStorageService();
    const row = {id:'old',name:'PGN',mode:'view' as const,pgn:'1. e4 *'};
    await storage.putItems([row]);
    localStorage.setItem('first','previous');
    const original = Storage.prototype.setItem;
    vi.spyOn(Storage.prototype,'setItem').mockImplementation(function(this:Storage,k,v) {
      if (k === 'progress') throw new DOMException('Full','QuotaExceededError');
      original.call(this,k,v);
    });
    await expect(storage.replaceAll([],{},new Map([['first','new'],['progress','x']]))).rejects.toThrow();
    expect(localStorage.getItem('first')).toBe('previous');
    expect(await new LibraryStorageService().loadAll()).toEqual([row]);
  });
});
