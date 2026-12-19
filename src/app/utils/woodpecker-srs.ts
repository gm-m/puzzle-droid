import type { WoodpeckerPuzzleStats, WoodpeckerSession } from '../models/woodpecker.models';

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));

export function updatePuzzleStatsOnSuccess(
  session: WoodpeckerSession,
  puzzleIndex: number,
  elapsedMs: number,
  options?: { studyMode?: boolean },
): WoodpeckerPuzzleStats {
  const now = Date.now();
  const previous = getPuzzleStats(session, puzzleIndex);
  const nextTotalAttempts = previous.totalAttempts + 1;
  const isStudy = options?.studyMode === true;
  const nextTotalSolve = isStudy ? previous.totalSolveTimeMs : previous.totalSolveTimeMs + elapsedMs;
  const nextTimedAttempts = isStudy ? Math.max(0, previous.totalAttempts) : nextTotalAttempts;
  const speedFactor = isStudy ? 1 : elapsedMs <= 15000 ? 1.25 : elapsedMs <= 45000 ? 1 : 0.8;
  const nextEase = isStudy
    ? previous.ease
    : clamp(previous.ease + (elapsedMs <= 15000 ? 0.1 : elapsedMs > 90000 ? -0.15 : 0.02), 1.3, 2.8);
  const nextInterval = Math.max(1, Math.round(Math.max(1, previous.intervalDays) * nextEase * speedFactor));

  return {
    ...previous,
    totalAttempts: nextTotalAttempts,
    correctAttempts: previous.correctAttempts + 1,
    totalSolveTimeMs: nextTotalSolve,
    averageSolveTimeMs: isStudy ? previous.averageSolveTimeMs : Math.round(nextTotalSolve / Math.max(1, nextTimedAttempts)),
    currentStreak: previous.currentStreak + 1,
    bestStreak: Math.max(previous.bestStreak, previous.currentStreak + 1),
    ease: nextEase,
    intervalDays: nextInterval,
    dueAt: now + nextInterval * 86_400_000,
    lastAttemptAt: now,
    lastElapsedMs: isStudy ? previous.lastElapsedMs : elapsedMs,
    lastOutcome: 'solved',
    wrongAttempts: previous.wrongAttempts,
    skippedAttempts: previous.skippedAttempts,
  };
}

export function updatePuzzleStatsOnFailure(
  session: WoodpeckerSession,
  puzzleIndex: number,
  elapsedMs: number,
  skipped = false,
  options?: { studyMode?: boolean },
): WoodpeckerPuzzleStats {
  const now = Date.now();
  const previous = getPuzzleStats(session, puzzleIndex);
  const nextTotalAttempts = previous.totalAttempts + 1;
  const isStudy = options?.studyMode === true;
  const nextTotalSolve = isStudy ? previous.totalSolveTimeMs : previous.totalSolveTimeMs + elapsedMs;

  return {
    ...previous,
    totalAttempts: nextTotalAttempts,
    wrongAttempts: previous.wrongAttempts + (skipped ? 0 : 1),
    skippedAttempts: previous.skippedAttempts + (skipped ? 1 : 0),
    totalSolveTimeMs: nextTotalSolve,
    averageSolveTimeMs: isStudy ? previous.averageSolveTimeMs : Math.round(nextTotalSolve / Math.max(1, nextTotalAttempts)),
    currentStreak: 0,
    ease: Math.max(1.3, previous.ease - 0.2),
    intervalDays: 1,
    dueAt: now + 15 * 60 * 1000,
    lastAttemptAt: now,
    lastElapsedMs: isStudy ? previous.lastElapsedMs : elapsedMs,
    lastOutcome: 'failed',
    correctAttempts: previous.correctAttempts,
    bestStreak: previous.bestStreak,
  };
}

function getPuzzleStats(session: WoodpeckerSession, puzzleIndex: number): WoodpeckerPuzzleStats {
  const key = String(puzzleIndex);
  const existing = session.puzzleStatsByIndex[key];
  if (existing) {
    return {
      totalAttempts: Math.max(0, Math.trunc(Number(existing.totalAttempts ?? 0))),
      correctAttempts: Math.max(0, Math.trunc(Number(existing.correctAttempts ?? 0))),
      wrongAttempts: Math.max(0, Math.trunc(Number(existing.wrongAttempts ?? 0))),
      skippedAttempts: Math.max(0, Math.trunc(Number(existing.skippedAttempts ?? 0))),
      totalSolveTimeMs: Math.max(0, Math.trunc(Number(existing.totalSolveTimeMs ?? 0))),
      averageSolveTimeMs: Math.max(0, Math.trunc(Number(existing.averageSolveTimeMs ?? 0))),
      currentStreak: Math.max(0, Math.trunc(Number(existing.currentStreak ?? 0))),
      bestStreak: Math.max(0, Math.trunc(Number(existing.bestStreak ?? 0))),
      ease: clamp(Number(existing.ease ?? 2.1), 1.3, 2.8),
      intervalDays: Math.max(1, Math.trunc(Number(existing.intervalDays ?? 1))),
      dueAt: Number.isFinite(Number(existing.dueAt)) ? Number(existing.dueAt) : Date.now(),
      lastAttemptAt: Number.isFinite(Number(existing.lastAttemptAt)) ? Number(existing.lastAttemptAt) : 0,
      lastElapsedMs: Math.max(0, Math.trunc(Number(existing.lastElapsedMs ?? 0))),
      lastOutcome:
        existing.lastOutcome === 'solved' || existing.lastOutcome === 'failed' ? existing.lastOutcome : 'none',
    };
  }

  return {
    totalAttempts: 0,
    correctAttempts: 0,
    wrongAttempts: 0,
    skippedAttempts: 0,
    totalSolveTimeMs: 0,
    averageSolveTimeMs: 0,
    currentStreak: 0,
    bestStreak: 0,
    ease: 2.1,
    intervalDays: 1,
    dueAt: Date.now(),
    lastAttemptAt: 0,
    lastElapsedMs: 0,
    lastOutcome: 'none',
  };
}
