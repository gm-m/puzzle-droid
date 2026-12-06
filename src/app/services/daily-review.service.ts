import { Injectable, computed, inject, signal } from '@angular/core';
import type { PgnLibraryItem } from '../models/library.models';
import type { WoodpeckerSession } from '../models/woodpecker.models';
import { tacticalThemes } from '../utils/tactical-themes';
import { updatePuzzleStatsOnFailure, updatePuzzleStatsOnSuccess } from '../utils/woodpecker-srs';
import { LibraryService } from './library.service';
import { LibraryPuzzleOptionsService } from './library-puzzle-options.service';
import { PuzzleRushRecordsService } from './puzzle-rush-records.service';
import { WoodpeckerAnalyticsService } from './woodpecker-analytics.service';

const SESSION_KEY = 'puzzle-droid-woodpecker-sessions-v1';
export interface DailyReviewItem {
  id: string; source: 'woodpecker' | 'rush-mistake' | 'bookmark'; pgnId?: string; puzzleIndex?: number;
  sessionKey?: string; fen: string; solutionUci: string[]; dueAt: number; priority: number; label: string;
}

const keys = new WeakMap<PgnLibraryItem, string>();
export function woodpeckerKey(item: PgnLibraryItem) {
  let key = keys.get(item);
  if (!key) {
    let hash = 0;
    for (let i = 0; i < item.pgn.length; i++) hash = ((hash << 5) - hash + item.pgn.charCodeAt(i)) | 0;
    key = [item.name, item.games.length, Math.abs(hash).toString(36)].join('|');
    keys.set(item, key);
  }
  return key;
}

@Injectable({ providedIn: 'root' })
export class DailyReviewService {
  private library = inject(LibraryService);
  private rush = inject(PuzzleRushRecordsService);
  private analytics = inject(WoodpeckerAnalyticsService);
  private options = inject(LibraryPuzzleOptionsService);
  readonly now = signal(Date.now());
  refresh() { this.now.set(Date.now()); }

  private sessions(): Record<string, WoodpeckerSession> {
    try { return JSON.parse(localStorage.getItem(SESSION_KEY) ?? '{}') ?? {}; } catch { return {}; }
  }
  readonly dueItems = computed(() => {
    const now = this.now();
    const due: DailyReviewItem[] = this.rush.mistakes().filter(m => m.dueAt <= now).map(m => ({
      ...m, source: 'rush-mistake', solutionUci: m.moves, priority: m.wrongCount,
    }));
    for (const b of this.library.bookmarks()) if (b.dueAt !== undefined && b.dueAt <= now) {
      due.push({id:b.id, source:'bookmark', fen:b.fen, dueAt:b.dueAt, solutionUci:[], label:b.title, priority:0});
    }
    const sessions = this.sessions();
    for (const item of this.library.all()) {
      const sessionKey = sessions[woodpeckerKey(item)] ? woodpeckerKey(item) : item.id;
      const session = sessions[sessionKey];
      for (const [index, stats] of Object.entries(session?.puzzleStatsByIndex ?? {})) {
        if (stats.dueAt > now) continue;
        const entry = this.puzzle(item, Number(index), sessionKey);
        if (entry) due.push({...entry, dueAt:stats.dueAt, priority:stats.wrongAttempts});
      }
    }
    return due.sort((a,b) => a.dueAt - b.dueAt || b.priority - a.priority);
  });

  puzzle(item: PgnLibraryItem, index: number, sessionKey: string): DailyReviewItem | null {
    const game = item.games[index];
    if (!game) return null;
    const start = this.options.get(item.id).autoFirstMove ? 1 : 0;
    if (game.uciMoves.length <= start) return null;
    return { id:item.id + ':' + index, source:'woodpecker', sessionKey, pgnId:item.id, puzzleIndex:index,
      fen:game.positions[start].fen, solutionUci:game.uciMoves.slice(start), dueAt:0, priority:0, label:item.name + ' · ' + (index + 1) };
  }

  async markBookmark(id: string) {
    this.library.bookmarks.update(rows => rows.map(b => b.id === id ? {...b, dueAt: b.dueAt == null ? Date.now() : undefined} : b));
    this.refresh();
    await this.library.persistBookmarks();
  }

  async recordOutcome(item: DailyReviewItem, solved: boolean, elapsedMs: number) {
    if (item.source === 'rush-mistake') this.rush.reviewMistake(item.id, solved);
    if (item.source === 'bookmark') {
      this.library.bookmarks.update(rows => rows.map(b => {
        if (b.id !== item.id) return b;
        const intervalDays = solved ? Math.max(1, Math.round((b.intervalDays ?? 0.5) * 2.2)) : 1;
        return {...b, intervalDays, dueAt: Date.now() + (solved ? intervalDays * 86400000 : 900000)};
      }));
      await this.library.persistBookmarks();
    }
    if (item.source === 'woodpecker') {
      const sessions = this.sessions();
      const session = sessions[item.sessionKey!];
      const index = item.puzzleIndex!;
      const collection = this.library.all().find(i => i.id === item.pgnId);
      if (session && collection) {
        const stats = (solved ? updatePuzzleStatsOnSuccess : updatePuzzleStatsOnFailure)(session, index, elapsedMs);
        session.puzzleStatsByIndex[index] = stats;
        session.failedQueue = [...new Set([...session.failedQueue.filter(i => i !== index), ...solved ? [] : [index]])];
        localStorage.setItem(SESSION_KEY, JSON.stringify(sessions));
        this.analytics.recordAttempt({pgnId:collection.id, pgnName:collection.name, puzzleIndex:index, correct:solved, elapsedMs,
          cycle:session.cycle, targetDays:session.targetDays, theme:tacticalThemes(collection.games[index])[0], skipped:false, session});
      }
    }
    this.refresh();
  }
}
