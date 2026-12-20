import { Injectable, computed, effect, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { LibraryService } from './library.service';
import { NORMAL_PROGRESS_STORAGE_KEY } from './normal-puzzle-progress.service';

export const ONBOARDING_STORAGE_KEY = 'puzzle-droid-onboarding-v2';
export const LEGACY_ONBOARDING_STORAGE_KEY = 'puzzle-droid-onboarding-v1';

export type OnboardingGoal = 'sample' | 'import' | 'analysis';
export type OnboardingMilestone =
  | 'starter-launched'
  | 'pgn-imported'
  | 'collection-opened'
  | 'analysis-visited'
  | 'first-puzzle-solved';
export type OnboardingHintId = 'import-next' | 'first-puzzle-next' | 'analysis-bookmarks';
export type OnboardingSection =
  | 'library'
  | 'library-detail'
  | 'puzzle'
  | 'analysis'
  | 'rush'
  | 'woodpecker';

export interface OnboardingState {
  version: 2;
  selectedGoal: OnboardingGoal | null;
  completedSteps: OnboardingMilestone[];
  seenHints: OnboardingHintId[];
  dismissedSections: OnboardingSection[];
  welcomeCompletedAt: string | null;
  tourCompletedAt: string | null;
  completedAt: string | null;
  dismissedAt: string | null;
  /** True when library/training data already existed before onboarding first ran. */
  preexistingActivity: boolean;
}

const GOALS: readonly OnboardingGoal[] = ['sample', 'import', 'analysis'];
const MILESTONES: readonly OnboardingMilestone[] = [
  'starter-launched',
  'pgn-imported',
  'collection-opened',
  'analysis-visited',
  'first-puzzle-solved',
];
const HINTS: readonly OnboardingHintId[] = ['import-next', 'first-puzzle-next', 'analysis-bookmarks'];
const SECTIONS: readonly OnboardingSection[] = [
  'library',
  'library-detail',
  'puzzle',
  'analysis',
  'rush',
  'woodpecker',
];

function emptyState(): OnboardingState {
  return {
    version: 2,
    selectedGoal: null,
    completedSteps: [],
    seenHints: [],
    dismissedSections: [],
    welcomeCompletedAt: null,
    tourCompletedAt: null,
    completedAt: null,
    dismissedAt: null,
    preexistingActivity: false,
  };
}

function readJson(key: string): unknown {
  if (typeof localStorage === 'undefined') {
    return null;
  }
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function readStoredState(): OnboardingState | null {
  if (typeof localStorage === 'undefined') {
    return null;
  }

  const stored = readJson(ONBOARDING_STORAGE_KEY) as Partial<OnboardingState> | null;
  if (stored?.version === 2) {
    const completedAt = typeof stored.completedAt === 'string' ? stored.completedAt : null;
    const dismissedAt = typeof stored.dismissedAt === 'string' ? stored.dismissedAt : null;
    return {
      ...emptyState(),
      ...stored,
      selectedGoal: GOALS.includes(stored.selectedGoal as OnboardingGoal) ? stored.selectedGoal as OnboardingGoal : null,
      completedSteps: Array.isArray(stored.completedSteps)
        ? stored.completedSteps.filter((step): step is OnboardingMilestone => MILESTONES.includes(step as OnboardingMilestone))
        : [],
      seenHints: Array.isArray(stored.seenHints)
        ? stored.seenHints.filter((hint): hint is OnboardingHintId => HINTS.includes(hint as OnboardingHintId))
        : [],
      dismissedSections: Array.isArray(stored.dismissedSections)
        ? stored.dismissedSections.filter((section): section is OnboardingSection => SECTIONS.includes(section as OnboardingSection))
        : [],
      welcomeCompletedAt: typeof stored.welcomeCompletedAt === 'string'
        ? stored.welcomeCompletedAt
        : (completedAt ?? dismissedAt ?? (stored.selectedGoal ? new Date().toISOString() : null)),
      tourCompletedAt: typeof stored.tourCompletedAt === 'string' ? stored.tourCompletedAt : null,
      completedAt,
      dismissedAt,
      preexistingActivity: stored.preexistingActivity === true,
    };
  }

  try {
    const legacy = localStorage.getItem(LEGACY_ONBOARDING_STORAGE_KEY);
    if (legacy === 'completed' || legacy === 'dismissed') {
      const now = new Date().toISOString();
      return {
        ...emptyState(),
        welcomeCompletedAt: now,
        completedAt: legacy === 'completed' ? now : null,
        dismissedAt: legacy === 'dismissed' ? now : null,
      };
    }
  } catch {
    // Ignore storage quota or private-mode restrictions.
  }
  return null;
}

function writeStoredState(state: OnboardingState): void {
  if (typeof localStorage === 'undefined') {
    return;
  }
  try {
    localStorage.setItem(ONBOARDING_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota or private-mode restrictions.
  }
}

function objectHasEntries(value: unknown): boolean {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).length);
}

function hasStoredTrainingActivity(): boolean {
  if (typeof localStorage === 'undefined') {
    return false;
  }

  if (objectHasEntries(readJson(NORMAL_PROGRESS_STORAGE_KEY))) return true;
  if (objectHasEntries(readJson('puzzle-droid-woodpecker-sessions-v1'))) return true;

  const activity = readJson('puzzle-droid-activity');
  if (activity && typeof activity === 'object' && Object.values(activity).some((count) => Number(count) > 0)) return true;

  const rush = readJson('puzzle-droid-puzzle-rush-v1') as Partial<{
    mistakes: unknown[];
    best: Record<string, unknown>;
    history: unknown[];
  }> | null;
  return Boolean(
    rush && (
      (Array.isArray(rush.mistakes) && rush.mistakes.length) ||
      (Array.isArray(rush.history) && rush.history.length) ||
      objectHasEntries(rush.best)
    ),
  );
}

@Injectable({
  providedIn: 'root',
})
export class OnboardingService {
  private readonly library = inject(LibraryService);
  private readonly router = inject(Router, { optional: true });
  private readonly storedState = signal<OnboardingState | null>(readStoredState());
  private readonly startedAt = Date.now();
  private readonly storedTrainingActivity = hasStoredTrainingActivity();

  readonly sheetOpen = signal(false);
  readonly welcomeModalRequested = signal(false);
  readonly tourActive = signal(false);
  readonly tourStepIndex = signal(0);
  readonly state = this.storedState.asReadonly();
  readonly selectedGoal = computed(() => this.storedState()?.selectedGoal ?? null);

  constructor() {
    // Persist the preexisting-activity verdict once, as soon as the library has
    // loaded: data created later by onboarding itself must not suppress it.
    effect(() => {
      if (this.storedState() || this.library.isLoading()) {
        return;
      }
      if (this.activityDetected()) {
        this.setState({ ...emptyState(), preexistingActivity: true });
      }
    });
  }

  /** Data created before this app instance means the person is returning, even if the onboarding key was lost. */
  private readonly activityDetected = computed(() => {
    const hasUserItems = this.library.items().some((item) => item.createdAt == null || item.createdAt < this.startedAt);
    const hasBookmarks = this.library.bookmarks().some((bookmark) => bookmark.createdAt < this.startedAt);
    return hasUserItems || hasBookmarks || this.storedTrainingActivity;
  });

  readonly showWelcomeModal = computed(() => {
    if (this.tourActive()) {
      return false;
    }
    if (this.welcomeModalRequested()) {
      return true;
    }
    if (this.library.isLoading()) {
      return false;
    }
    const state = this.storedState();
    if (state) {
      return !state.preexistingActivity && !state.welcomeCompletedAt && !state.completedAt && !state.dismissedAt;
    }
    return !this.activityDetected();
  });

  readonly showInlineGuide = computed(() => {
    if (this.library.isLoading() || this.tourActive() || this.showWelcomeModal()) {
      return false;
    }
    const state = this.storedState();
    if (state) {
      return !state.preexistingActivity && !state.completedAt && !state.dismissedAt;
    }
    return !this.activityDetected();
  });

  canShowSectionGuide(section: OnboardingSection): boolean {
    if (this.library.isLoading() || this.tourActive() || this.showWelcomeModal()) {
      return false;
    }
    const state = this.storedState();
    if (state) {
      if (state.preexistingActivity || state.dismissedAt) {
        return false;
      }
      return !state.dismissedSections.includes(section);
    }
    return !this.activityDetected();
  }

  hasMilestone(milestone: OnboardingMilestone): boolean {
    return this.storedState()?.completedSteps.includes(milestone) ?? false;
  }

  hasSeenHint(hint: OnboardingHintId): boolean {
    return this.storedState()?.seenHints.includes(hint) ?? false;
  }

  canShowHint(hint: OnboardingHintId): boolean {
    const state = this.storedState();
    if (!state || state.preexistingActivity || state.dismissedAt) {
      return false;
    }
    return !this.hasSeenHint(hint);
  }

  selectGoal(goal: OnboardingGoal): void {
    const current = this.currentOrEmptyState();
    this.setState({ ...current, selectedGoal: goal });
  }

  resetGoal(): void {
    const current = this.currentOrEmptyState();
    this.setState({ ...current, selectedGoal: null });
  }

  completeMilestone(milestone: OnboardingMilestone): void {
    const current = this.currentOrEmptyState();
    const completedSteps = current.completedSteps.includes(milestone)
      ? current.completedSteps
      : [...current.completedSteps, milestone];
    const selectedGoal = current.selectedGoal ?? this.inferGoal(milestone);
    const next: OnboardingState = {
      ...current,
      selectedGoal,
      completedSteps,
    };

    if (!next.completedAt && this.isActivationComplete(selectedGoal, completedSteps)) {
      next.completedAt = new Date().toISOString();
    }
    this.setState(next);
  }

  markHintSeen(hint: OnboardingHintId): void {
    const current = this.currentOrEmptyState();
    if (current.seenHints.includes(hint)) {
      return;
    }
    this.setState({ ...current, seenHints: [...current.seenHints, hint] });
  }

  completeWelcome(): void {
    const current = this.currentOrEmptyState();
    this.welcomeModalRequested.set(false);
    this.setState({
      ...current,
      welcomeCompletedAt: current.welcomeCompletedAt ?? new Date().toISOString(),
    });
  }

  openWelcomeModal(): void {
    this.sheetOpen.set(false);
    this.tourActive.set(false);
    this.welcomeModalRequested.set(true);
  }

  dismissSection(section: OnboardingSection): void {
    const current = this.currentOrEmptyState();
    if (current.dismissedSections.includes(section)) {
      return;
    }
    this.setState({
      ...current,
      welcomeCompletedAt: current.welcomeCompletedAt ?? new Date().toISOString(),
      dismissedSections: [...current.dismissedSections, section],
    });
  }

  resetSectionGuides(): void {
    const current = this.currentOrEmptyState();
    this.setState({
      ...current,
      dismissedSections: [],
      dismissedAt: null,
      preexistingActivity: false,
      welcomeCompletedAt: current.welcomeCompletedAt ?? new Date().toISOString(),
    });
  }

  startPuzzleTour(): void {
    const current = this.currentOrEmptyState();
    this.sheetOpen.set(false);
    this.welcomeModalRequested.set(false);
    this.setState({
      ...current,
      welcomeCompletedAt: current.welcomeCompletedAt ?? new Date().toISOString(),
    });
    if (this.router) {
      void this.router.navigate(['/analysis'], { queryParams: { onboardingTour: '1' } });
    } else {
      this.activatePuzzleTour();
    }
  }

  startSamplePuzzle(): void {
    const current = this.currentOrEmptyState();
    this.sheetOpen.set(false);
    this.welcomeModalRequested.set(false);
    this.setState({
      ...current,
      selectedGoal: 'sample',
      welcomeCompletedAt: current.welcomeCompletedAt ?? new Date().toISOString(),
    });
    if (this.router) {
      void this.router.navigate(['/analysis'], { queryParams: { onboardingStarter: '1' } });
    }
  }

  activatePuzzleTour(): void {
    this.sheetOpen.set(false);
    this.welcomeModalRequested.set(false);
    this.tourStepIndex.set(0);
    this.tourActive.set(true);
  }

  setTourStep(index: number): void {
    this.tourStepIndex.set(Math.max(0, index));
  }

  completeTour(): void {
    const current = this.currentOrEmptyState();
    const now = new Date().toISOString();
    const dismissedSections = current.dismissedSections.includes('puzzle')
      ? current.dismissedSections
      : [...current.dismissedSections, 'puzzle' as const];
    this.tourActive.set(false);
    this.setState({
      ...current,
      welcomeCompletedAt: current.welcomeCompletedAt ?? now,
      tourCompletedAt: now,
      dismissedSections,
    });
  }

  cancelTour(): void {
    this.tourActive.set(false);
  }

  dismiss(): void {
    const current = this.currentOrEmptyState();
    const now = new Date().toISOString();
    this.sheetOpen.set(false);
    this.welcomeModalRequested.set(false);
    this.tourActive.set(false);
    this.setState({
      ...current,
      welcomeCompletedAt: current.welcomeCompletedAt ?? now,
      dismissedAt: current.dismissedAt ?? now,
    });
  }

  complete(): void {
    const current = this.currentOrEmptyState();
    const now = new Date().toISOString();
    this.sheetOpen.set(false);
    this.welcomeModalRequested.set(false);
    this.setState({
      ...current,
      welcomeCompletedAt: current.welcomeCompletedAt ?? now,
      completedAt: current.completedAt ?? now,
    });
  }

  openGuide(): void {
    this.sheetOpen.set(true);
  }

  closeSheet(): void {
    this.sheetOpen.set(false);
  }

  private currentOrEmptyState(): OnboardingState {
    return this.storedState() ?? emptyState();
  }

  private setState(state: OnboardingState): void {
    this.storedState.set(state);
    writeStoredState(state);
  }

  private inferGoal(milestone: OnboardingMilestone): OnboardingGoal | null {
    if (milestone === 'starter-launched') return 'sample';
    if (milestone === 'pgn-imported') return 'import';
    if (milestone === 'analysis-visited') return 'analysis';
    return null;
  }

  private isActivationComplete(goal: OnboardingGoal | null, steps: OnboardingMilestone[]): boolean {
    if (goal === 'analysis') return steps.includes('analysis-visited');
    if (goal === 'import') return steps.includes('pgn-imported') && steps.includes('collection-opened');
    if (goal === 'sample') return steps.includes('first-puzzle-solved');
    return steps.includes('first-puzzle-solved');
  }
}
