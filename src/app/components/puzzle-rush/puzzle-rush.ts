import { ActivityService } from '../../services/activity.service';
import { AppDialogComponent } from '../ui/app-dialog/app-dialog';
import { validatePgnInBackground } from '../../utils/pgn-import-validator';
import { ChangeDetectionStrategy, Component, ElementRef, HostListener, Injector, OnDestroy, OnInit, afterNextRender, computed, inject, signal, viewChild } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Chess } from 'chess.js';
import type { Key } from 'chessground/types';
import { ChessBoardComponent, type BoardMove } from '../chess-board/chess-board';
import { AppIconComponent } from '../ui/app-icon/app-icon';
import { AppBottomSheetComponent } from '../ui/app-bottom-sheet/app-bottom-sheet';
import { MetadataFilterFieldsComponent } from '../library-panel/metadata-filter-fields';
import { buildMetadataFields, matchesMetadata, NO_METADATA_FILTERS, toggleMetadataFilter, type MetadataFilters } from '../../utils/metadata-filters';
import { EmptyStateComponent } from '../ui/empty-state/empty-state';
import { LoadingIndicatorComponent } from '../ui/loading-indicator/loading-indicator';
import { OnboardingGuideComponent } from '../ui/onboarding-guide/onboarding-guide';
import {
  RUSH_MODES,
  RUSH_MODE_ORDER,
  type RushBest,
  type RushMode,
  type RushSummary,
} from '../../models/puzzle-rush.models';
import { HapticsService } from '../../services/haptics.service';
import { SoundService } from '../../services/sound.service';
import { LibraryService } from '../../services/library.service';
import { PuzzleRushRecordsService } from '../../services/puzzle-rush-records.service';
import { PuzzleRushReviewService } from '../../services/puzzle-rush-review.service';
import { SettingsService } from '../../services/settings.service';
import { I18nService, type TranslationKey } from '../../i18n/i18n.service';
import { ShellLayoutService } from '../../services/shell-layout.service';
import { PuzzleRushRun, buildRushPuzzles, orderRushPuzzles, type RushMoveOutcome, type RushPuzzle } from './puzzle-rush-run';
import { PuzzleRushReviewComponent } from './puzzle-rush-review';

interface RushCollection {
  id: string;
  name: string;
  puzzles: RushPuzzle[];
}

const RUSH_CHECKPOINT = 'puzzle-droid-rush-checkpoint';
type SavedRun = ReturnType<PuzzleRushRun['checkpoint']> & {
  collectionId: string; mode: RushMode; opponentFirst: boolean; elapsed: number; filters: MetadataFilters;
};
type RushPhase = 'setup' | 'playing' | 'finished';

const OPPONENT_MOVE_DELAY_MS = 300;
const NEXT_PUZZLE_DELAY_MS = 350;
const FAILED_PUZZLE_DELAY_MS = 900;
const CLOCK_TICK_MS = 200;
const LOW_TIME_MS = 15_000;

@Component({
  selector: 'app-puzzle-rush',
  imports: [AppDialogComponent, RouterLink, ChessBoardComponent, AppIconComponent, AppBottomSheetComponent, MetadataFilterFieldsComponent, EmptyStateComponent, LoadingIndicatorComponent, PuzzleRushReviewComponent, OnboardingGuideComponent],
  templateUrl: './puzzle-rush.html',
  styleUrl: './puzzle-rush.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PuzzleRushComponent implements OnInit, OnDestroy {
  private readonly activity = inject(ActivityService);
  protected readonly i18n = inject(I18nService);
  readonly saved = signal<SavedRun|null>(null);
  readonly saveWarning = signal('');
  private checkpoint() {
    if (!this.run || !this.runCollection || this.phase() !== 'playing') return;
    const now = this.pausedAt() ?? Date.now();
    const snapshot: SavedRun = {
      ...this.run.checkpoint(now), collectionId:this.runCollection.id, mode:this.mode(),
      opponentFirst:this.opponentMovesFirst(), elapsed:now-this.startedAt, filters:this.runFilters,
    };
    try {
      localStorage.setItem(RUSH_CHECKPOINT, JSON.stringify(snapshot));
      this.saveWarning.set('');
    } catch { this.saveWarning.set(this.i18n.t('rush.error.storage')); }
  }

  discardSaved() {
    this.saved.set(null);
    try { localStorage.removeItem(RUSH_CHECKPOINT); } catch { /* Storage unavailable. */ }
  }

  continueSaved() {
    const saved = this.saved();
    const collection = this.collections().find(c => c.id === saved?.collectionId);
    if (!saved || !collection) return;
    const byIndex = new Map(collection.puzzles.map(p => [p.gameIndex,p]));
    const queue = saved.queue.map(index => byIndex.get(index)).filter(p => p !== undefined);
    const config = RUSH_MODES[saved.mode];
    this.mode.set(saved.mode);
    this.preferredCollectionId.set(collection.id);
    this.opponentMovesFirst.set(saved.opponentFirst);
    this.runCollection = collection;
    this.runFilters = saved.filters;
    const run = new PuzzleRushRun(queue,{opponentMovesFirst:saved.opponentFirst,maxStrikes:config.maxStrikes});
    this.run = run;
    this.startedAt = Date.now() - saved.elapsed;
    this.endsAt = config.durationMs === null ? null : this.startedAt + config.durationMs;
    this.phase.set('playing');
    this.saved.set(null);
    if (!run.restore(saved.results, saved.cursor, saved.puzzleMs)) {
      this.finish(run.isOutOfStrikes ? 'strikes' : 'exhausted');
      return;
    }
    this.score.set(run.score);
    this.strikes.set(run.strikes);
    this.tick();
    if (this.phase() !== 'playing') return;
    this.shell.tabBarVisible.set(false);
    this.clockTimer = setInterval(() => this.tick(), CLOCK_TICK_MS);
    this.displayPuzzle(run);
    document.scrollingElement?.scrollTo?.(0,0);
  }

  readonly pausedAt = signal<number|null>(null);
  readonly loadError = signal('');
  private pendingStep?: () => void;

  pause(): void {
    if (this.phase() !== 'playing' || this.pausedAt() !== null) return;
    this.tick();
    if (this.phase() === 'playing') { this.pausedAt.set(Date.now()); this.checkpoint(); }
  }

  resume(): void {
    const at = this.pausedAt();
    if (at === null) return;
    const duration = Date.now() - at;
    this.startedAt += duration;
    if (this.endsAt !== null) this.endsAt += duration;
    this.run?.compensatePause(duration);
    this.pausedAt.set(null);
    const step = this.pendingStep;
    this.pendingStep = undefined;
    step?.();
  }

  @HostListener('document:visibilitychange')
  onVisibility(): void {
    if (document.hidden) this.pause();
  }

  private readonly storage = inject(LibraryService);
  private readonly records = inject(PuzzleRushRecordsService);
  private readonly review = inject(PuzzleRushReviewService);
  private readonly injector = inject(Injector);
  private readonly shell = inject(ShellLayoutService);
  private readonly haptics = inject(HapticsService);
  private readonly sound = inject(SoundService);
  readonly settings = inject(SettingsService).settings;

  readonly modes: ReadonlyArray<{ id: RushMode; labelKey: TranslationKey; descKey: TranslationKey }> = RUSH_MODE_ORDER.map((id) => ({
    id,
    labelKey: `rush.mode.${id}.label` as TranslationKey,
    descKey: `rush.mode.${id}.desc` as TranslationKey,
  }));
  readonly maxStrikesSlots = computed(() => Array.from({ length: RUSH_MODES[this.mode()].maxStrikes }, (_, index) => index));

  readonly isLoading = signal(true);
  readonly collections = signal<RushCollection[]>([]);
  readonly phase = signal<RushPhase>(this.review.summary() ? 'finished' : 'setup');
  readonly mode = signal<RushMode>(this.records.prefs().mode);
  readonly opponentMovesFirst = signal(this.records.prefs().opponentMovesFirst);
  private readonly preferredCollectionId = signal<string | null>(this.records.prefs().collectionId);

  readonly playableCollections = computed(() => this.collections()
    .filter(collection => collection.puzzles.length > 0)
    .map(collection => this.opponentMovesFirst()
      ? {...collection, puzzles: collection.puzzles.filter(p => p.plyCount > 1)}
      : collection));
  readonly selectedCollection = computed(() => {
    const playable = this.playableCollections();
    return playable.find(collection => collection.puzzles.length && collection.id === this.preferredCollectionId())
      ?? playable.find(collection => collection.puzzles.length && collection.id.endsWith('matto-in-una.pgn'))
      ?? playable.find(collection => collection.puzzles.length) ?? null;
  });
  readonly filtersOpen = signal(false);
  readonly filterFields = computed(() => buildMetadataFields(this.selectedCollection()?.puzzles ?? []));
  readonly selectedFilters = computed(() => {
    const collection = this.selectedCollection();
    return collection ? this.records.filtersFor(collection.id) : NO_METADATA_FILTERS;
  });
  readonly filteredPuzzles = computed(() => {
    const puzzles = this.selectedCollection()?.puzzles ?? [];
    const filters = this.selectedFilters();
    return filters.length ? puzzles.filter(puzzle => matchesMetadata(puzzle, filters)) : puzzles;
  });
  readonly selectedBest = computed(() => {
    const collection = this.selectedCollection();
    return collection ? this.bestFor(collection.id) : null;
  });

  readonly fen = signal(new Chess().fen());
  readonly turnColor = signal<'white' | 'black'>('white');
  readonly orientation = signal<'white' | 'black'>('white');
  readonly legalDests = signal<Map<Key, Key[]>>(new Map());
  readonly lastMove = signal<[Key, Key] | null>(null);
  readonly score = signal(0);
  readonly strikes = signal(0);
  readonly puzzleNumber = signal(1);
  readonly remainingMs = signal<number | null>(null);
  readonly elapsedMs = signal(0);
  readonly feedback = signal<{ tone: 'good' | 'bad'; text: string } | null>(null);
  readonly summary = this.review.summary;
  readonly reviewedPuzzle = computed(() => this.summary()?.results[this.review.selection()?.index ?? -1] ?? null);
  readonly reviewOrder = computed(() => {
    const results = this.summary()?.results ?? [];
    const onlyMistakes = this.review.selection()?.onlyMistakes;
    return results.flatMap((entry, index) => onlyMistakes && entry.solved ? [] : [index]);
  });
  readonly reviewPosition = computed(() => this.reviewOrder().indexOf(this.review.selection()?.index ?? -1));

  readonly isLowTime = computed(() => {
    const remaining = this.remainingMs();
    return remaining !== null && remaining <= LOW_TIME_MS;
  });
  readonly timeProgressPercent = computed(() => {
    const remaining = this.remainingMs();
    const duration = RUSH_MODES[this.mode()].durationMs;
    return remaining === null || !duration ? 100 : Math.max(0, Math.min(100, (remaining / duration) * 100));
  });

  private readonly board = viewChild(ChessBoardComponent);
  private readonly reviewPanel = viewChild(PuzzleRushReviewComponent);
  private readonly reviewHeading = viewChild<ElementRef<HTMLElement>>('reviewHeading');
  private readonly summaryHeading = viewChild<ElementRef<HTMLElement>>('summaryHeading');
  private run: PuzzleRushRun | null = null;
  private runCollection: RushCollection | null = null;
  private runFilters: MetadataFilters = NO_METADATA_FILTERS;
  private startedAt = 0;
  private endsAt: number | null = null;
  private clockTimer: ReturnType<typeof setInterval> | null = null;
  private stepTimer: ReturnType<typeof setTimeout> | null = null;
  private feedbackTimer: ReturnType<typeof setTimeout> | null = null;

  ngOnInit(): void {
    void this.loadCollections();
  }

  ngOnDestroy(): void {
    this.checkpoint();
    this.clearTimers();
    this.shell.tabBarVisible.set(true);
  }

  selectCollection(collectionId: string): void {
    this.preferredCollectionId.set(collectionId);
    this.records.updatePrefs({ collectionId });
  }

  selectMode(mode: RushMode): void {
    this.mode.set(mode);
    this.records.updatePrefs({ mode });
  }

  onOpponentMovesFirstChange(event: Event): void {
    const value = (event.target as HTMLInputElement).checked;
    this.opponentMovesFirst.set(value);
    this.records.updatePrefs({ opponentMovesFirst: value });
  }

  bestFor(collectionId: string): RushBest | null {
    return this.records.best(collectionId, this.mode(), this.records.filtersFor(collectionId));
  }

  toggleFilter(collectionId: string, tag: string, value: string): void {
    this.records.setFilters(collectionId, toggleMetadataFilter(this.records.filtersFor(collectionId), tag, value));
    this.haptics.tap();
  }

  clearFilters(collectionId: string): void {
    this.records.setFilters(collectionId, NO_METADATA_FILTERS);
  }

  start(): void {
    const collection = this.selectedCollection();
    const puzzles = this.filteredPuzzles();
    if (!collection || !puzzles.length) {
      return;
    }

    this.clearTimers();
    const config = RUSH_MODES[this.mode()];
    this.review.clear();
    this.discardSaved();
    this.runCollection = collection;
    this.runFilters = this.selectedFilters();
    this.run = new PuzzleRushRun(orderRushPuzzles(puzzles), {
      opponentMovesFirst: this.opponentMovesFirst(),
      maxStrikes: config.maxStrikes,
    });
    this.score.set(0);
    this.strikes.set(0);
    this.feedback.set(null);
    this.startedAt = Date.now();
    this.endsAt = config.durationMs === null ? null : this.startedAt + config.durationMs;
    this.remainingMs.set(config.durationMs);
    this.elapsedMs.set(0);
    this.phase.set('playing');
    document.scrollingElement?.scrollTo?.(0,0);
    this.shell.tabBarVisible.set(false);
    this.clockTimer = setInterval(() => this.tick(), CLOCK_TICK_MS);
    this.loadNextPuzzle();
  }

  stop(): void {
    if (this.phase() === 'playing') {
      this.finish('stopped');
    }
  }

  /** Escape / Android back pauses the run before confirming exit. */
  @HostListener('document:keydown', ['$event'])
  onDocumentKeydown(event: KeyboardEvent): void {
    if (event.key !== 'Escape' || event.defaultPrevented) {
      return;
    }
    if (this.reviewedPuzzle() && !this.reviewPanel()?.board()?.pendingPromotion()) {
      event.preventDefault();
      this.closeReview();
    } else if (this.phase() === 'playing' && !this.board()?.pendingPromotion()) {
      event.preventDefault();
      if (this.pausedAt() !== null) this.resume(); else this.pause();
    }
  }

  backToSetup(): void {
    this.review.clear();
    this.phase.set('setup');
  }

  reviewPuzzle(index: number, onlyMistakes = false): void {
    if (this.summary()?.results[index]) {
      this.review.selection.set({ index, onlyMistakes });
      afterNextRender(() => this.reviewHeading()?.nativeElement.focus(), { injector: this.injector });
    }
  }

  reviewMistakes(): void {
    const index = this.summary()?.results.findIndex((entry) => !entry.solved) ?? -1;
    this.reviewPuzzle(index, true);
  }

  stepReview(delta: number): void {
    const index = this.reviewOrder()[this.reviewPosition() + delta];
    if (index !== undefined) {
      this.review.selection.set({ index, onlyMistakes: this.review.selection()?.onlyMistakes ?? false });
    }
  }

  closeReview(): void {
    this.review.selection.set(null);
    afterNextRender(() => this.summaryHeading()?.nativeElement.focus(), { injector: this.injector });
  }

  onBoardMove(move: BoardMove): void {
    const run = this.run;
    if (!run || this.pausedAt() !== null || this.phase() !== 'playing' || this.stepTimer !== null) {
      this.syncBoard();
      return;
    }

    this.handleOutcome(run.playMove(move));
  }

  formatClock(ms: number | null): string {
    const totalSeconds = Math.max(0, Math.ceil((ms ?? 0) / 1000));
    const minutes = Math.floor(totalSeconds / 60);
    return `${minutes}:${String(totalSeconds % 60).padStart(2, '0')}`;
  }

  formatSeconds(ms: number): string {
    return `${(ms / 1000).toFixed(1)}s`;
  }

  endReasonLabel(reason: RushSummary['endReason']): string {
    switch (reason) {
      case 'time':
        return this.i18n.t('rush.end.time');
      case 'strikes':
        return this.i18n.t('rush.end.strikes');
      case 'exhausted':
        return this.i18n.t('rush.end.exhausted');
      default:
        return this.i18n.t('rush.end.stopped');
    }
  }

  private handleOutcome(outcome: RushMoveOutcome): void {
    if (outcome.kind !== 'ignored') this.checkpoint();
    const run = this.run!;
    switch (outcome.kind) {
      case 'correct':
        this.lastMove.set([outcome.move.from as Key, outcome.move.to as Key]);
        this.sound.playMove(outcome.move);
        this.syncBoard();
        if (run.isOpponentToMove) {
          this.scheduleStep(OPPONENT_MOVE_DELAY_MS, () => this.handleOutcome(run.playOpponentMove()));
        }
        return;
      case 'solved':
        this.activity.solved();
        this.lastMove.set([outcome.move.from as Key, outcome.move.to as Key]);
        this.score.set(run.score);
        this.syncBoard();
        this.haptics.success();
        this.sound.play('success');
        this.showFeedback('good', this.i18n.t('rush.feedback.solved'));
        this.scheduleStep(NEXT_PUZZLE_DELAY_MS, () => this.loadNextPuzzle());
        return;
      case 'failed':
        this.strikes.set(run.strikes);
        this.syncBoard();
        this.haptics.error();
        this.sound.play('error');
        this.showFeedback('bad', this.i18n.t('rush.feedback.wrong', { move: outcome.expectedSan }));
        this.scheduleStep(FAILED_PUZZLE_DELAY_MS, () =>
          run.isOutOfStrikes ? this.finish('strikes') : this.loadNextPuzzle(),
        );
        return;
      case 'skipped':
        this.scheduleStep(0, () => this.loadNextPuzzle());
        return;
      default:
        this.syncBoard();
    }
  }

  private loadNextPuzzle(): void {
    const run = this.run;
    if (!run || this.phase() !== 'playing') {
      return;
    }

    if (!run.nextPuzzle()) {
      this.finish(run.isOutOfStrikes ? 'strikes' : 'exhausted');
      return;
    }

    this.displayPuzzle(run);
    this.checkpoint();
  }

  private displayPuzzle(run: PuzzleRushRun) {
    this.puzzleNumber.set(run.puzzleNumber);
    this.orientation.set(run.playerColor);
    this.lastMove.set(null);
    this.syncBoard();
    if (run.isOpponentToMove) {
      this.scheduleStep(OPPONENT_MOVE_DELAY_MS, () => this.handleOutcome(run.playOpponentMove()));
    }
  }

  private scheduleStep(delayMs: number, step: () => void): void {
    if (this.stepTimer !== null) {
      clearTimeout(this.stepTimer);
    }

    this.legalDests.set(new Map());
    this.stepTimer = setTimeout(() => {
      this.stepTimer = null;
      if (this.phase() === 'playing') {
        if (this.pausedAt() !== null) this.pendingStep = step;
        else step();
      }
    }, delayMs);
  }

  private syncBoard(): void {
    const run = this.run;
    if (!run) {
      return;
    }

    const chess = run.chess;
    this.fen.set(chess.fen());
    this.turnColor.set(chess.turn() === 'w' ? 'white' : 'black');

    const dests = new Map<Key, Key[]>();
    if (this.phase() === 'playing' && this.stepTimer === null && !run.isOpponentToMove && this.turnColor() === run.playerColor) {
      for (const move of chess.moves({ verbose: true })) {
        const targets = dests.get(move.from as Key) ?? [];
        targets.push(move.to as Key);
        dests.set(move.from as Key, targets);
      }
    }
    this.legalDests.set(dests);
  }

  private tick(): void {
    if (this.pausedAt() !== null) return;
    const now = Date.now();
    this.elapsedMs.set(now - this.startedAt);
    if (this.endsAt === null) {
      return;
    }

    const remaining = Math.max(0, this.endsAt - now);
    this.remainingMs.set(remaining);
    if (remaining <= 0) {
      this.finish('time');
    }
  }

  private finish(endReason: RushSummary['endReason']): void {
    const run = this.run;
    const collection = this.runCollection;
    this.clearTimers();
    this.discardSaved();
    const ended = this.pausedAt() ?? Date.now();
    this.pendingStep = undefined;
    this.pausedAt.set(null);
    this.phase.set('finished');
    document.scrollingElement?.scrollTo?.(0,0);
    this.legalDests.set(new Map());
    this.shell.tabBarVisible.set(true);
    if (!run || !collection) {
      return;
    }

    const durationMs = ended - this.startedAt;
    const solved = run.results.filter((result) => result.solved);
    this.records.saveMistakes(run.results.filter(r => !r.solved && r.review.moves.length).map(r => ({
      id: [collection.id, r.gameIndex, r.review.fen].join(':'), fen: r.review.fen, moves: r.review.moves,
      label: r.title, dueAt: Date.now(), wrongCount: 1,
    })));
    const recorded =
      run.results.length > 0
        ? this.records.recordRun({
            collectionId: collection.id,
            collectionName: collection.name,
            mode: this.mode(),
            filters: this.runFilters,
            score: run.score,
            mistakes: run.strikes,
            durationMs,
            at: Date.now(),
          })
        : { isNewBest: false, previousBest: this.records.best(collection.id, this.mode(), this.runFilters) };

    this.summary.set({
      score: run.score,
      mistakes: run.strikes,
      durationMs,
      averageSolveMs: solved.length > 0 ? solved.reduce((sum, result) => sum + result.elapsedMs, 0) / solved.length : 0,
      isNewBest: recorded.isNewBest,
      previousBest: recorded.previousBest,
      results: [...run.results],
      endReason,
    });
    if (recorded.isNewBest) {
      this.haptics.success();
    }
  }

  private showFeedback(tone: 'good' | 'bad', text: string): void {
    if (this.feedbackTimer !== null) {
      clearTimeout(this.feedbackTimer);
    }

    this.feedback.set({ tone, text });
    this.feedbackTimer = setTimeout(() => {
      this.feedbackTimer = null;
      this.feedback.set(null);
    }, tone === 'bad' ? FAILED_PUZZLE_DELAY_MS + 400 : 900);
  }

  private clearTimers(): void {
    for (const timer of [this.stepTimer, this.feedbackTimer]) {
      if (timer !== null) clearTimeout(timer);
    }
    if (this.clockTimer !== null) clearInterval(this.clockTimer);
    this.stepTimer = null;
    this.feedbackTimer = null;
    this.clockTimer = null;
  }

  private async loadCollections(): Promise<void> {
    try {
      await this.storage.load();
      const sources: RushCollection[] = [];
      for (const source of this.storage.all()) {
        if (source.id === 'famous-tactics-partite-integrali.pgn') continue;
        if (!source.games.some(game => game.headers?.['FEN'])) continue;
        // Included files are validated at build time. Keep expensive imports off the UI thread.
        let lengths: number[] | undefined;
        if (source.id.startsWith('famous-tactics-')) {
          lengths = source.games.map(game => game.plyCount ?? 0);
        } else {
          const result = await validatePgnInBackground(source.pgn);
          const invalid = new Set(result.skipped);
          let i = 0;
          lengths = source.games.map((_,index) => invalid.has(index+1) ? 0 : result.lengths[i++] ?? 0);
        }
        sources.push({id: source.id, name:source.name, puzzles: buildRushPuzzles(source.games,lengths)});
      }
      this.collections.set(sources);
      try {
        const saved: SavedRun | null = JSON.parse(localStorage.getItem(RUSH_CHECKPOINT) ?? 'null');
        if (saved && sources.some(c=>c.id === saved.collectionId) && Array.isArray(saved.queue)
            && Array.isArray(saved.results) && Object.hasOwn(RUSH_MODES,saved.mode)) this.saved.set(saved);
      } catch { this.discardSaved(); }
    } catch {
      this.loadError.set(this.i18n.t('rush.error.load'));
    } finally {
      this.isLoading.set(false);
    }
  }
}
