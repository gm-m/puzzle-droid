import { validateFen } from 'chess.js';
import { DEFAULT_SETTINGS } from '../models/settings.models';
import { TRAINING_STORES, LEGACY_LIBRARY_STORAGE_KEY, type PersistedLibraryItem, type TrainingStore } from './library-storage.service';
import { NORMAL_PROGRESS_STORAGE_KEY } from './normal-puzzle-progress.service';
import { PUZZLE_OPTIONS_STORAGE_KEY } from './library-puzzle-options.service';

export const BACKUP_KEYS = {
  settings: 'puzzle-droid-settings-v1',
  rushRecords: 'puzzle-droid-puzzle-rush-v1',
  normalPuzzleProgress: NORMAL_PROGRESS_STORAGE_KEY,
  libraryPuzzleOptions: PUZZLE_OPTIONS_STORAGE_KEY,
  woodpeckerSessions: 'puzzle-droid-woodpecker-sessions-v1',
  woodpeckerAnalytics: 'puzzle-droid-woodpecker-analytics-v1',
  playerColors: 'puzzle-droid-puzzle-player-colors-v1',
  lastItem: 'puzzle-droid-last-item',
  activity: 'puzzle-droid-activity',
};

export interface BackupPreview {
  exportedAt: number;
  currentCount: number;
  items: PersistedLibraryItem[];
  training: Partial<Record<TrainingStore, object[]>>;
  local: Map<string, string | null>;
}

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function check(valid: unknown): asserts valid {
  if (!valid) throw Error('Backup incompleto o non valido.');
}

function unique(rows: unknown, key: string): asserts rows is Record<string, unknown>[] {
  check(Array.isArray(rows) && rows.every(r => record(r) && typeof r[key] === 'string' && r[key].trim()));
  check(new Set(rows.map(r => r[key])).size === rows.length);
}

export function validateBackup(raw: string): BackupPreview {
  const bundle: unknown = JSON.parse(raw);
  check(record(bundle) && (bundle['version'] === 1 || bundle['version'] === 2));
  check(typeof bundle['exportedAt'] === 'number' && Number.isFinite(new Date(bundle['exportedAt']).getTime()));
  check('settings' in bundle && 'woodpeckerSessions' in bundle && record(bundle['woodpeckerAnalytics']));
  unique(bundle['libraryItems'], 'id');
  for (const row of bundle['libraryItems']) {
    check(typeof row['pgn'] === 'string' && row['pgn'].trim() && typeof row['name'] === 'string' &&
      (row['mode'] === 'puzzle' || row['mode'] === 'view'));
  }
  const training: BackupPreview['training'] = {};
  if (bundle['version'] === 2) {
    check(record(bundle['trainingStores']) && 'normalPuzzleProgress' in bundle && 'rushRecords' in bundle && 'libraryPuzzleOptions' in bundle);
    for (const name of Object.keys(TRAINING_STORES) as TrainingStore[]) {
      const rows = bundle['trainingStores'][name];
      unique(rows, TRAINING_STORES[name]);
      if (name === 'bookmarks') {
        check(rows.every(row => typeof row['title'] === 'string' && typeof row['fen'] === 'string' && validateFen(row['fen']).ok));
      }
      training[name] = rows;
    }
  }
  const local = new Map<string, string | null>();
  for (const [field, key] of Object.entries(BACKUP_KEYS)) {
    if (!(field in bundle)) continue;
    const value = bundle[field];
    if (value !== null) {
      if (field === 'lastItem') check(typeof value === 'string');
      else {
        check(record(value));
        if (field === 'settings') {
          for (const [k,v] of Object.entries(DEFAULT_SETTINGS)) {
            if (k in value) check(typeof value[k] === typeof v);
          }
          if ('pieceSet' in value) check(['cburnett','merida','alpha','kosal'].includes(String(value['pieceSet'])));
          if ('boardTheme' in value) check(['brown','green','grey','blue'].includes(String(value['boardTheme'])));
        }
        if (field === 'normalPuzzleProgress') check(Object.values(value).every(v=>record(v) && Array.isArray(v['solved'])));
        if (field === 'woodpeckerSessions') check(Object.values(value).every(v=>record(v) && Array.isArray(v['solvedIndexes']) && Array.isArray(v['failedQueue'])));
        if (field === 'woodpeckerAnalytics') check(Object.values(value).every(v=>record(v) && Array.isArray(v['attempts']) && record(v['cycleSnapshots']) && record(v['puzzlePerformance'])));
        if (field === 'activity') check(Object.values(value).every(Number.isSafeInteger));
      }
    }
    local.set(key, value === null ? null : JSON.stringify(value));
  }
  local.set('puzzle-droid-rush-checkpoint', null);
  local.set(LEGACY_LIBRARY_STORAGE_KEY, null);
  if (training.bookmarks) local.set('puzzle-droid-position-bookmarks-v1',null);
  return { exportedAt: bundle['exportedAt'], currentCount: 0, items: bundle['libraryItems'] as unknown as PersistedLibraryItem[], training, local };
}
