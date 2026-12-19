import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';

import type { WoodpeckerPuzzleStats, WoodpeckerSession } from '../models/woodpecker.models';
import { WoodpeckerAnalyticsService } from './woodpecker-analytics.service';

const stats = (overrides: Partial<WoodpeckerPuzzleStats>): WoodpeckerPuzzleStats => ({
  totalAttempts: 1,
  correctAttempts: 0,
  wrongAttempts: 0,
  skippedAttempts: 0,
  totalSolveTimeMs: 0,
  averageSolveTimeMs: 0,
  currentStreak: 0,
  bestStreak: 0,
  ease: 2.5,
  intervalDays: 1,
  dueAt: 0,
  lastAttemptAt: 2_000,
  lastElapsedMs: 5_000,
  lastOutcome: 'none',
  ...overrides,
});

describe('WoodpeckerAnalyticsService', () => {
  let service: WoodpeckerAnalyticsService;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideZonelessChangeDetection()] });
    service = TestBed.inject(WoodpeckerAnalyticsService);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('should return the current-cycle status of every puzzle', () => {
    const session: WoodpeckerSession = {
      cycle: 1,
      targetDays: 28,
      cycleStartedAt: 1_000,
      solvedIndexes: [0, 1],
      completed: false,
      gameCount: 4,
      failedQueue: [2],
      puzzleStatsByIndex: {
        '0': stats({ lastOutcome: 'solved', correctAttempts: 1 }),
        '1': stats({ lastOutcome: 'solved', correctAttempts: 1, lastElapsedMs: 60_000 }),
        '2': stats({ lastOutcome: 'failed', wrongAttempts: 1 }),
      },
    };

    expect(service.getPuzzleStatuses(session)).toEqual(['solved', 'slow', 'failed', 'unseen']);
    expect(service.getPuzzleStatuses(null)).toEqual([]);
  });

  it('counts each puzzle with an error once across cycles, including puzzles resolved later', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {});
    const storedSession: WoodpeckerSession = {
      cycle: 2,
      targetDays: 14,
      cycleStartedAt: 1_000,
      solvedIndexes: [0, 3],
      completed: false,
      gameCount: 4,
      failedQueue: [2],
      puzzleStatsByIndex: {
        '0': stats({ lastOutcome: 'solved', correctAttempts: 1, wrongAttempts: 2 }),
        '2': stats({ lastOutcome: 'failed', skippedAttempts: 1 }),
        '3': stats({ lastOutcome: 'solved', correctAttempts: 1, wrongAttempts: 1 }),
      },
    };
    vi.spyOn(Storage.prototype, 'getItem').mockReturnValue(JSON.stringify({ 'test-pgn': storedSession }));

    const attempt = {
      pgnId: 'test-pgn',
      pgnName: 'Test.pgn',
      puzzleIndex: 0,
      correct: false,
      skipped: false,
      elapsedMs: 1_000,
      cycle: 1,
      targetDays: 28,
      theme: 'Manovra',
      session: null,
    } as const;
    service.recordAttempt(attempt);
    service.recordAttempt({ ...attempt, cycle: 2 });
    service.recordAttempt({ ...attempt, cycle: 2, correct: true });
    service.recordAttempt({ ...attempt, puzzleIndex: 1 });
    service.recordAttempt({ ...attempt, puzzleIndex: 2, skipped: true });
    service.recordAttempt({ ...attempt, pgnId: 'other-pgn' });

    expect(service.getDashboardData('test-pgn')?.distinctWrongPuzzleCount).toBe(3);
    expect(service.getDashboardData('other-pgn')?.distinctWrongPuzzleCount).toBe(1);
  });

  it('excludes study mode attempts from Woodpecker speed averages while tracking their count', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {});
    vi.spyOn(Storage.prototype, 'getItem').mockReturnValue(null);

    const base = {
      pgnId: 'study-pgn',
      pgnName: 'Study.pgn',
      puzzleIndex: 0,
      correct: true,
      skipped: false,
      cycle: 1,
      targetDays: 28,
      theme: 'Manovra',
      session: null,
    } as const;

    service.recordAttempt({ ...base, elapsedMs: 10_000, studyMode: false });
    service.recordAttempt({ ...base, puzzleIndex: 1, elapsedMs: 120_000, studyMode: true });

    const dashboard = service.getDashboardData('study-pgn');
    expect(dashboard?.studyAttempts).toBe(1);
    expect(dashboard?.averageSolveTimeSeconds).toBe(10);
    expect(dashboard?.cycleTimeline[0].averageSolveTimeMs).toBe(10_000);
    expect(dashboard?.cycleTimeline[0].studyAttempts).toBe(1);
  });
});
