import { ActivityService } from '../../services/activity.service';
import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, EventEmitter, Input, Output, inject, signal } from '@angular/core';
import { validateFen } from 'chess.js';
import type { LibraryMode, PgnLibraryGame, PgnLibraryItem, PgnLibraryPosition, PuzzleBatchConfig, PuzzlePlayerColor } from '../../models/library.models';
import type { WoodpeckerPuzzleCycleStatus } from '../../models/woodpecker.models';
import type { PositionBookmark } from '../analysis-panel/analysis-panel';
import { AppIconComponent } from '../ui/app-icon/app-icon';
import { AppDialogComponent } from '../ui/app-dialog/app-dialog';
import { AppBottomSheetComponent } from '../ui/app-bottom-sheet/app-bottom-sheet';
import { EmptyStateComponent } from '../ui/empty-state/empty-state';
import { LoadingIndicatorComponent } from '../ui/loading-indicator/loading-indicator';
import { OnboardingGuideComponent, type OnboardingAction } from '../ui/onboarding-guide/onboarding-guide';
import { StatusBadgeComponent, type StatusBadgeTone } from '../ui/status-badge/status-badge';
import { I18nService, type TranslationKey } from '../../i18n/i18n.service';
import { LibraryPuzzleOptionsService, type PuzzleItemOptions } from '../../services/library-puzzle-options.service';
import { NormalPuzzleProgressService } from '../../services/normal-puzzle-progress.service';
import { OnboardingService } from '../../services/onboarding.service';
import { HapticsService } from '../../services/haptics.service';
import { MetadataFilterFieldsComponent } from './metadata-filter-fields';
import { buildMetadataFields, matchesMetadata, NO_METADATA_FILTERS, toggleMetadataFilter, type MetadataField, type MetadataFilters } from '../../utils/metadata-filters';
import { STARTING_FEN } from '../../utils/pgn-parser';

export interface LibraryModeChange {
  id: string;
  mode: LibraryMode;
}

export interface LibraryGameSelection {
  guessGame?: PgnLibraryGame;
  guessEvalGame?: PgnLibraryGame;
  itemId: string;
  gameId: string;
  gameTitle: string;
  mode: LibraryMode;
  initialFen: string;
  fullUciHistory: string[];
  positions: PgnLibraryPosition[];
  rawPgn?: string;
  autoPlayFirstMove: boolean;
  autoAdvanceOnSuccess: boolean;
  autoRotateBoardOnTurn: boolean;
  woodpeckerEnabled: boolean;
  studyModeEnabled?: boolean;
  blindfoldEnabled: boolean;
  blindfoldObservationSeconds: number;
  blindfoldShowAfterAutoMove: boolean;
  batchConfig?: PuzzleBatchConfig;
}


export interface LibraryWoodpeckerSessionInfo {
  hasSession: boolean;
  resumePuzzleIndex: number | null;
  /** Current-cycle status per puzzle index. */
  puzzleStatuses?: WoodpeckerPuzzleCycleStatus[];
  /** Current cycle number, for the "IN CORSO · CICLO N" hero label. */
  cycle?: number;
  solvedCount?: number;
}

const PUZZLE_STATUS_BADGES: Record<WoodpeckerPuzzleCycleStatus, { labelKey: TranslationKey; tone: StatusBadgeTone }> = {
  solved: { labelKey: 'library.status.solved', tone: 'success' },
  slow: { labelKey: 'library.status.slow', tone: 'warning' },
  failed: { labelKey: 'library.status.failed', tone: 'danger' },
  unseen: { labelKey: 'library.status.unseen', tone: 'neutral' },
};

export interface LibraryResumeRequest {
  itemId: string;
  puzzleIndex: number;
  autoPlayFirstMove: boolean;
  autoAdvanceOnSuccess: boolean;
  autoRotateBoardOnTurn: boolean;
  woodpeckerEnabled: boolean;
  studyModeEnabled?: boolean;
  blindfoldEnabled: boolean;
  blindfoldObservationSeconds: number;
  blindfoldShowAfterAutoMove: boolean;
  batchConfig?: PuzzleBatchConfig;
}

export interface LibraryPuzzlePlayerColorChange {
  gameId: string;
  color: PuzzlePlayerColor;
}

export interface LibraryWoodpeckerTargetDaysChange {
  itemId: string;
  targetDays: number;
}

export interface LibraryUploadResult {
  fileName: string;
  status: 'success' | 'error';
  message: string;
}

export type LibraryViewTab = 'pgn' | 'famous-tactics' | 'bookmarks';

interface LibraryFilteredGameEntry {
  game: PgnLibraryGame;
  index: number;
  title: string;
  moveCount: number;
}

type BookmarkSortOption = 'newest' | 'oldest' | 'title';
type CollectionSortOption = 'recent' | 'name' | 'size';
type LibrarySheet = 'sort' | 'filters' | 'options' | 'file' | 'game' | 'repertoire' | 'training';

const COMPACT_LAYOUT_QUERY = '(max-width: 767px)';
const GAME_LIST_PAGE_SIZE = 100;
const SEARCH_DEBOUNCE_MS = 150;

interface GameSearchIndex {
  entries: LibraryFilteredGameEntry[];
  searchTexts: string[];
}
const DEFAULT_WOODPECKER_TARGET_DAYS = 28;

@Component({
  selector: 'app-library-panel',
  imports: [CommonModule, AppIconComponent, AppDialogComponent, AppBottomSheetComponent, EmptyStateComponent, LoadingIndicatorComponent, OnboardingGuideComponent, StatusBadgeComponent, MetadataFilterFieldsComponent],
  templateUrl: './library-panel.html',
  styleUrl: './library-panel.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LibraryPanelComponent {
  @Input() items: PgnLibraryItem[] = [];
  @Input() famousTacticsItems: PgnLibraryItem[] = [];
  @Input() dueCount = 0;
  @Output() dailyRequested = new EventEmitter<void>();
  @Output() readonly rushRequested = new EventEmitter<void>();
  @Output() readonly boardEditorRequested = new EventEmitter<void>();
  @Output() readonly onboardingAnalysisRequested = new EventEmitter<void>();
  @Output() bookmarkReview = new EventEmitter<string>();
  @Input() openedItemId: string | null = null;
  @Input() positionBookmarks: PositionBookmark[] = [];
  @Input() currentFen = '';
  @Input() woodpeckerSessionInfoByItemId: Record<string, LibraryWoodpeckerSessionInfo> = {};
  @Input() isLoading = false;
  @Input() isUploadInProgress = false;
  @Input() uploadResults: LibraryUploadResult[] = [];
  @Input() puzzlePlayerColorByGameId: Record<string, PuzzlePlayerColor> = {};

  @Output() readonly filesSelected = new EventEmitter<FileList | null>();
  @Output() readonly pgnPasted = new EventEmitter<{ name: string; pgn: string; mode: LibraryMode }>();
  @Output() readonly uploadResultsDismissed = new EventEmitter<void>();
  @Output() readonly modeChanged = new EventEmitter<LibraryModeChange>();
  @Output() repertoireRequested = new EventEmitter<string>();
  @Output() reviewRequested = new EventEmitter<{id: string; index: number}>();
  @Output() readonly playPosition = new EventEmitter<{fen: string; result?: string; title?: string}>();
  @Output() readonly gameSelected = new EventEmitter<LibraryGameSelection>();
  @Output() readonly itemRemoved = new EventEmitter<string>();
  @Output() readonly dashboardRequested = new EventEmitter<string>();
  @Output() readonly openRequested = new EventEmitter<string>();
  @Output() readonly closeRequested = new EventEmitter<void>();
  @Output() readonly resumeRequested = new EventEmitter<LibraryResumeRequest>();
  @Output() readonly positionBookmarkCreated = new EventEmitter<{ title: string; note: string; fen: string }>();
  @Output() readonly positionBookmarkSelected = new EventEmitter<string>();
  @Output() readonly positionBookmarkUpdated = new EventEmitter<{ id: string; title: string; note: string }>();
  @Output() readonly positionBookmarkDeleted = new EventEmitter<string>();
  @Output() readonly woodpeckerSessionDeleteRequested = new EventEmitter<string>();
  @Output() readonly woodpeckerTargetDaysChanged = new EventEmitter<LibraryWoodpeckerTargetDaysChange>();
  @Output() readonly puzzlePlayerColorChanged = new EventEmitter<LibraryPuzzlePlayerColorChange>();

  protected readonly i18n = inject(I18nService);
  private readonly haptics = inject(HapticsService);

  @Input() activeTab: LibraryViewTab = 'pgn';
  @Output() readonly activeTabChange = new EventEmitter<LibraryViewTab>();
  readonly activeSheet = signal<LibrarySheet | null>(null);
  readonly sheetItem = signal<PgnLibraryItem | null>(null);
  readonly sheetGame = signal<{ item: PgnLibraryItem; entry: LibraryFilteredGameEntry } | null>(null);
  woodpeckerSessionPendingDelete: PgnLibraryItem | null = null;
  editingBookmarkId: string | null = null;
  isBookmarkCreateOpen = false;
  bookmarkCreateError = '';
  isPastePgnOpen = false;
  pastePgnError = '';
  pastePgnMode: LibraryMode = 'view';
  bookmarkPendingDeleteId: string | null = null;
  bookmarkSearch = '';
  bookmarkSort: BookmarkSortOption = 'newest';
  itemPendingRemoval: PgnLibraryItem | null = null;
  collectionSearch = '';
  collectionSort: CollectionSortOption = 'recent';
  private displayedItemsCache: { source: PgnLibraryItem[]; query: string; sort: CollectionSortOption; items: PgnLibraryItem[] } | null = null;
  readonly isCompactLayout = signal(false);
  private readonly options = inject(LibraryPuzzleOptionsService);
  private readonly normalProgress = inject(NormalPuzzleProgressService);
  private readonly onboarding = inject(OnboardingService);
  private readonly gameFilterByItem = new Map<string, string>();
  private readonly metadataFiltersByItem = new Map<string, MetadataFilters>();
  private readonly metadataFieldsByGames = new WeakMap<PgnLibraryGame[], MetadataField[]>();
  private readonly visibleLimitByItem = new Map<string, number>();
  /** Bumped on every filter/paging change so OnPush templates re-render after debounced updates. */
  private readonly filterRevision = signal(0);
  private readonly searchIndexByGames = new WeakMap<PgnLibraryGame[], GameSearchIndex>();
  private readonly collectionStatsByGames = new WeakMap<PgnLibraryGame[], { events: string; averageMoves: string }>();
  private readonly filteredEntriesCache = new Map<string, { games: PgnLibraryGame[]; entries: LibraryFilteredGameEntry[] }>();
  private readonly visibleEntriesCache = new Map<
    string,
    { source: LibraryFilteredGameEntry[]; limit: number; entries: LibraryFilteredGameEntry[] }
  >();
  private gameFilterDebounceTimer: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    const destroyRef = inject(DestroyRef);
    destroyRef.onDestroy(() => clearTimeout(this.gameFilterDebounceTimer));

    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return;
    }

    const mediaQuery = window.matchMedia(COMPACT_LAYOUT_QUERY);
    const syncLayout = () => this.isCompactLayout.set(mediaQuery.matches);
    syncLayout();
    mediaQuery.addEventListener('change', syncLayout);
    destroyRef.onDestroy(() => mediaQuery.removeEventListener('change', syncLayout));
  }

  onFilesInput(event: Event): void {
    const input = event.target as HTMLInputElement;
    this.filesSelected.emit(input.files);
    input.value = '';
  }

  openPastePgn(): void {
    this.pastePgnError = '';
    this.pastePgnMode = 'view';
    this.isPastePgnOpen = true;
    this.haptics.tap();
  }

  closePastePgn(): void {
    this.isPastePgnOpen = false;
    this.pastePgnError = '';
  }

  submitPastePgn(nameInput: HTMLInputElement, pgnInput: HTMLTextAreaElement): void {
    const pgn = pgnInput.value.trim();
    if (!pgn) {
      this.pastePgnError = this.i18n.t('library.paste.errorEmpty');
      return;
    }
    const name = nameInput.value.trim() || this.i18n.t('library.paste.defaultName');
    this.pgnPasted.emit({ name, pgn, mode: this.pastePgnMode });
    this.closePastePgn();
  }

  setActiveTab(tab: LibraryViewTab): void {
    this.activeTab = tab;
    this.activeTabChange.emit(tab);
    this.haptics.tap();
  }

  allCollections(): PgnLibraryItem[] {
    return [...this.items, ...this.famousTacticsItems];
  }

  onQuickPlayEngine(): void {
    this.haptics.tap();
    this.playPosition.emit({ fen: STARTING_FEN });
  }

  onQuickRush(): void {
    this.haptics.tap();
    this.rushRequested.emit();
  }

  onQuickBoardEditor(): void {
    this.haptics.tap();
    this.boardEditorRequested.emit();
  }

  onQuickRepertoire(): void {
    this.haptics.tap();
    const collections = this.allCollections();
    if (collections.length === 1) {
      this.repertoireRequested.emit(collections[0].id);
      return;
    }
    this.openSheet('repertoire');
  }

  selectRepertoireItem(itemId: string): void {
    this.haptics.tap();
    this.closeSheet();
    this.repertoireRequested.emit(itemId);
  }

  /* ---------- Bottom sheets ---------- */

  openSheet(sheet: LibrarySheet, item: PgnLibraryItem | null = null): void {
    this.sheetItem.set(item);
    this.activeSheet.set(sheet);
  }

  openGameSheet(item: PgnLibraryItem, entry: LibraryFilteredGameEntry): void {
    this.haptics.tap();
    this.sheetGame.set({ item, entry });
    this.openSheet('game');
  }

  closeSheet(): void {
    this.activeSheet.set(null);
    this.sheetItem.set(null);
    this.sheetGame.set(null);
  }

  collectionTitle(name: string): string {
    return name.replace(/\.pgn$/i, '') || name;
  }

  sheetTitle(): string {
    switch (this.activeSheet()) {
      case 'training':
        return this.i18n.t('library.training');
      case 'sort':
        return this.i18n.t('library.sheet.titleSort');
      case 'filters':
        return this.i18n.t('library.games.filtersAria');
      case 'options':
        return this.i18n.t('library.detail.puzzleOptions');
      case 'file':
        return this.collectionTitle(this.sheetItem()?.name ?? 'File');
      case 'game': {
        const current = this.sheetGame();
        return current ? this.gameRowTitle(current.entry) : '';
      }
      case 'repertoire':
        return this.i18n.t('library.sheet.titleRepertoire');
      default:
        return '';
    }
  }

  runSheetGameAction(action: 'open' | 'guess-move' | 'guess-eval' | 'review' | 'endgame'): void {
    const current = this.sheetGame();
    if (!current) return;
    const { item, entry } = current;
    this.closeSheet();
    if (action === 'open') {
      this.onGameClick(item, entry.game, entry.index);
    } else if (action === 'guess-move') {
      this.onGameClick(item, entry.game, entry.index, true);
    } else if (action === 'guess-eval') {
      this.onGameClick(item, entry.game, entry.index, false, true);
    } else if (action === 'review') {
      this.haptics.tap();
      this.reviewRequested.emit({ id: item.id, index: entry.index });
    } else if (action === 'endgame') {
      this.haptics.tap();
      this.playPosition.emit({
        fen: entry.game.initialFen,
        result: entry.game.result,
        title: this.gameRowTitle(entry),
      });
    }
  }

  setCollectionSort(option: CollectionSortOption): void {
    this.collectionSort = option;
    this.haptics.tap();
    this.closeSheet();
  }

  collectionSortLabel(): string {
    switch (this.collectionSort) {
      case 'name':
        return this.i18n.t('library.sort.name');
      case 'size':
        return this.i18n.t('library.sort.size');
      default:
        return this.i18n.t('library.sort.recent');
    }
  }

  collectionSortOptions(): { value: CollectionSortOption; label: string }[] {
    return [
      { value: 'recent', label: this.i18n.t('library.sort.optionRecent') },
      { value: 'name', label: this.i18n.t('library.sort.optionName') },
      { value: 'size', label: this.i18n.t('library.sort.optionSize') },
    ];
  }

  openSheetItem(): void {
    const item = this.sheetItem();
    if (!item) return;
    this.closeSheet();
    this.onOpenItem(item.id);
  }

  openSheetItemDashboard(): void {
    const item = this.sheetItem();
    if (!item) return;
    this.closeSheet();
    this.onOpenDashboard(item.id);
  }

  removeSheetItem(): void {
    const item = this.sheetItem();
    if (!item) return;
    this.closeSheet();
    this.onRemoveItem(item);
  }

  /* ---------- Library summary / hero ---------- */

  libSummary(): string {
    const items = this.items;
    const games = items.reduce((sum, item) => sum + item.games.length, 0);
    return games === 1
      ? this.i18n.t('library.summary.one', { items: items.length })
      : this.i18n.t('library.summary.many', { items: items.length, games });
  }

  private readonly activity = inject(ActivityService);
  weeklyTotal() { return this.activity.week().reduce((sum, [,n]) => sum + n, 0); }
  activeDays() { return this.activity.week().filter(([,n]) => n > 0).length; }

  starter() {
    return this.famousTacticsItems.find(item => item.id.endsWith('finali-vol-1.pgn') && item.games.length);
  }

  startIntro(sample: PgnLibraryItem) {
    this.onboarding.completeMilestone('starter-launched');
    this.updatePuzzleOptions(sample.id, { woodpecker:false, autoFirstMove:false, autoAdvance:true, autoRotate:true, batchEnabled:false, blindfold:false });
    if (sample.mode !== 'puzzle') this.setItemMode(sample, 'puzzle');
    this.onGameClick({...sample,mode:'puzzle'}, sample.games[0], 0);
  }

  onOnboardingAction(action: OnboardingAction, fileInput?: HTMLInputElement): void {
    if (action === 'start-sample') {
      const sample = this.starter();
      if (!sample) return;
      this.startIntro(sample);
      return;
    }
    if (action === 'import-file') {
      fileInput?.click();
      return;
    }
    if (action === 'import-paste') {
      this.openPastePgn();
      return;
    }
    if (action === 'open-latest-collection') {
      const latest = this.items[0];
      if (latest) this.onOpenItem(latest.id);
      return;
    }
    if (action === 'open-analysis') {
      this.onboardingAnalysisRequested.emit();
    }
  }

  heroItem(): PgnLibraryItem | null {
    const all = this.allCollections();
    let last: string | null = null;
    try { last = JSON.parse(localStorage.getItem('puzzle-droid-last-item') ?? 'null'); } catch { /* No recent session. */ }
    const recent = all.find(item => item.id === last);
    if (recent && this.resumePuzzleIndexForItem(recent) !== null) return recent;
    return all.find(item => this.resumePuzzleIndexForItem(item) !== null) ?? null;
  }

  resumePuzzleIndexForItem(item: PgnLibraryItem): number | null {
    if (item.mode !== 'puzzle') return null;
    let index: number;
    if (this.isPuzzleWoodpecker(item.id)) {
      index = this.woodpeckerSessionInfoByItemId[item.id]?.resumePuzzleIndex ?? -1;
    } else {
      const gameId = this.normalProgress.get(item.id)?.resumeGameId;
      if (!gameId) return null;
      index = item.games.findIndex((game) => game.id === gameId);
    }
    if (index < 0 || index >= item.games.length) return null;
    if (this.isPuzzleBatchEnabled(item.id)) {
      const { from, to } = this.puzzleBatchRange(item);
      if (index + 1 < from || index + 1 > to) return null;
    }
    return index;
  }

  heroCycle(item: PgnLibraryItem): number {
    return this.woodpeckerSessionInfoByItemId[item.id]?.cycle ?? 1;
  }

  solvedCount(item: PgnLibraryItem): number {
    return this.isPuzzleWoodpecker(item.id)
      ? this.woodpeckerSessionInfoByItemId[item.id]?.solvedCount ?? 0
      : this.normalProgress.get(item.id)?.solved.size ?? 0;
  }

  sessionProgressPercent(item: PgnLibraryItem): number {
    return item.games.length ? Math.round((this.solvedCount(item) / item.games.length) * 1000) / 10 : 0;
  }

  /* ---------- Collection rows ---------- */

  itemGlyph(item: PgnLibraryItem): string {
    return item.mode === 'puzzle' ? '♞' : '♜';
  }

  rowMeta(item: PgnLibraryItem): string {
    const stats = this.collectionStats(item);
    const games = item.games.length === 1
      ? this.i18n.t('library.detail.gameOne')
      : this.i18n.t('library.detail.gameMany', { count: item.games.length });
    const mode = item.mode === 'puzzle'
      ? this.i18n.t('library.detail.modePuzzle')
      : this.i18n.t('library.detail.modeView');
    const avg = stats.averageMoves === '1'
      ? this.i18n.t('library.row.avgMoveOne')
      : this.i18n.t('library.row.avgMoveMany', { count: stats.averageMoves });
    return this.i18n.t('library.row.meta', { games, mode, avg });
  }

  /* ---------- Detail screen ---------- */

  setItemMode(item: PgnLibraryItem, mode: LibraryMode): void {
    if (item.mode === mode) return;
    this.haptics.tap();
    this.modeChanged.emit({ id: item.id, mode });
  }

  detailSessionLabel(item: PgnLibraryItem): string {
    if (!this.isPuzzleWoodpecker(item.id)) {
      return this.i18n.t('library.detail.normalSolved', {
        solved: this.solvedCount(item),
        total: item.games.length,
      });
    }
    const info = this.woodpeckerSessionInfoByItemId[item.id];
    if (!info?.hasSession) return this.i18n.t('library.detail.wpNotStarted');
    return info.resumePuzzleIndex === null
      ? this.i18n.t('library.detail.wpCompleted')
      : this.i18n.t('library.detail.wpCycleInProgress', { cycle: this.heroCycle(item) });
  }

  /** Active puzzle automation options, e.g. "Prima mossa auto · Rotazione auto". */
  puzzleOptionsSummary(itemId: string): string {
    const active: string[] = [];
    if (this.isPuzzleStudyMode(itemId)) active.push(this.i18n.t('library.opt.studyMode'));
    if (this.isPuzzleAutoFirstMove(itemId)) active.push(this.i18n.t('library.opt.autoFirst'));
    if (this.isPuzzleAutoAdvance(itemId)) active.push(this.i18n.t('library.opt.autoAdvance'));
    if (this.isPuzzleAutoRotate(itemId)) active.push(this.i18n.t('library.opt.autoRotate'));
    if (this.isPuzzleBlindfold(itemId)) active.push(this.i18n.t('library.opt.blindfold'));
    return active.length > 0 ? active.join(' · ') : this.i18n.t('library.opt.none');
  }

  puzzleOptionsActiveCount(itemId: string): number {
    return (
      Number(this.isPuzzleStudyMode(itemId)) +
      Number(this.isPuzzleAutoFirstMove(itemId)) +
      Number(this.isPuzzleAutoAdvance(itemId)) +
      Number(this.isPuzzleAutoRotate(itemId)) +
      Number(this.isPuzzleBlindfold(itemId))
    );
  }

  gameRowTitle(entry: LibraryFilteredGameEntry): string {
    const white = entry.game.white?.trim();
    const black = entry.game.black?.trim();
    if (white === '?' && black === '?' && entry.game.event) return entry.game.event;
    return white || black
      ? `${white || '?'} – ${black || '?'}`
      : this.i18n.t('library.game.untitled', { index: entry.index + 1 });
  }

  gameRowSub(entry: LibraryFilteredGameEntry): string {
    const event = entry.game.event?.trim();
    const plyLabel = entry.moveCount === 1
      ? this.i18n.t('library.game.plyOne')
      : this.i18n.t('library.game.plyMany', { count: entry.moveCount });
    const parts = [
      event && event !== '?' ? event : this.i18n.t('library.game.unknownPlayers'),
      plyLabel,
    ];
    const result = entry.game.result?.trim();
    if (result && result !== '*') {
      parts.push(result);
    }
    return parts.join(' · ');
  }

  readonly puzzleColorOptions: readonly PuzzlePlayerColor[] = ['auto', 'white', 'black'];

  puzzleColorLabel(color: PuzzlePlayerColor): string {
    return color === 'white'
      ? this.i18n.t('common.white')
      : color === 'black'
        ? this.i18n.t('common.black')
        : this.i18n.t('analysis.quick.auto');
  }

  playAsLabel(gameId: string): string {
    return this.puzzleColorLabel(this.puzzlePlayerColor(gameId));
  }

  setPuzzlePlayerColor(gameId: string, color: PuzzlePlayerColor): void {
    if (this.puzzlePlayerColor(gameId) === color) return;
    this.haptics.tap();
    this.puzzlePlayerColorChanged.emit({ gameId, color });
  }

  /** Cycles Auto → Bianco → Nero → Auto, as in the prototype's "GIOCA CON" button. */
  cyclePuzzlePlayerColor(gameId: string): void {
    const next = this.puzzleColorOptions[(this.puzzleColorOptions.indexOf(this.puzzlePlayerColor(gameId)) + 1) % this.puzzleColorOptions.length];
    this.setPuzzlePlayerColor(gameId, next);
  }

  ctaLabel(item: PgnLibraryItem): string {
    if (item.mode === 'view') return this.i18n.t('library.cta.openView');
    const index = this.resumePuzzleIndexForItem(item);
    if (this.isPuzzleWoodpecker(item.id)) {
      if (!this.hasWoodpeckerSession(item.id)) return this.i18n.t('library.cta.startFirstCycle');
      if (this.woodpeckerSessionInfoByItemId[item.id].resumePuzzleIndex === null) return this.i18n.t('library.cta.openStats');
      return this.i18n.t('library.cta.resumeCycle', { cycle: this.heroCycle(item) });
    }
    if (index !== null) return this.i18n.t('library.cta.resumePuzzle', { index: index + 1 });
    return this.solvedCount(item) === item.games.length
      ? this.i18n.t('library.cta.replayCollection')
      : this.i18n.t('library.cta.startPuzzle');
  }

  ctaSub(item: PgnLibraryItem): string {
    if (item.mode === 'puzzle' && this.isPuzzleBatchEnabled(item.id)) {
      return this.i18n.t('library.cta.batchSuffix');
    }
    return '';
  }

  /** Primary CTA of the detail screen. */
  onStartItem(item: PgnLibraryItem): void {
    if (item.games.length === 0) {
      return;
    }

    if (item.mode === 'puzzle') {
      if (this.isPuzzleWoodpecker(item.id) && this.woodpeckerSessionInfoByItemId[item.id]?.hasSession &&
          this.woodpeckerSessionInfoByItemId[item.id].resumePuzzleIndex === null) {
        this.onOpenDashboard(item.id);
        return;
      }
      const resumeIndex = this.resumePuzzleIndexForItem(item);
      if (resumeIndex !== null) {
        this.onResumeItem(item);
        return;
      }

      if (this.isPuzzleBatchEnabled(item.id)) {
        this.startBatchDrill(item);
        return;
      }
    }

    const first = this.visibleGameEntries(item)[0] ?? this.filteredGameEntries(item)[0];
    const game = first?.game ?? item.games[0];
    const index = first?.index ?? 0;
    this.onGameClick(item, game, index);
  }

  /* ---------- Filters sheet ---------- */

  activeAdvancedFilterCount(itemId: string): number {
    return this.metadataFilters(itemId).length;
  }

  metadataFields(item: PgnLibraryItem): MetadataField[] {
    const cached = this.metadataFieldsByGames.get(item.games);
    if (cached) return cached;

    const fields = buildMetadataFields(item.games);
    this.metadataFieldsByGames.set(item.games, fields);
    return fields;
  }

  metadataFilters(itemId: string): MetadataFilters {
    return this.metadataFiltersByItem.get(itemId) ?? NO_METADATA_FILTERS;
  }

  toggleMetadataValue(itemId: string, tag: string, value: string): void {
    this.metadataFiltersByItem.set(itemId, toggleMetadataFilter(this.metadataFilters(itemId), tag, value));
    this.onFiltersChanged(itemId);
    this.haptics.tap();
  }

  clearAdvancedFilters(itemId: string): void {
    this.metadataFiltersByItem.delete(itemId);
    this.onFiltersChanged(itemId);
  }

  closeBookmarkCreate(): void {
    this.isBookmarkCreateOpen = false;
    this.bookmarkCreateError = '';
  }

  createBookmark(titleInput: HTMLInputElement, fenInput: HTMLInputElement, noteInput: HTMLTextAreaElement): void {
    const title = titleInput.value.trim();
    const fen = fenInput.value.trim();
    if (!title) {
      this.bookmarkCreateError = this.i18n.t('library.bookmark.errorTitle');
      titleInput.focus();
      return;
    }
    if (!validateFen(fen).ok) {
      this.bookmarkCreateError = this.i18n.t('library.bookmark.errorFen');
      fenInput.focus();
      return;
    }

    this.positionBookmarkCreated.emit({ title, fen, note: noteInput.value.trim() });
    this.bookmarkSearch = '';
    this.closeBookmarkCreate();
  }

  onOpenBookmark(bookmarkId: string): void {
    this.positionBookmarkSelected.emit(bookmarkId);
  }

  startBookmarkEdit(bookmarkId: string): void {
    this.editingBookmarkId = bookmarkId;
  }

  cancelBookmarkEdit(): void {
    this.editingBookmarkId = null;
  }

  onBookmarkSearchInput(event: Event): void {
    this.bookmarkSearch = (event.target as HTMLInputElement).value;
  }

  onBookmarkSortChange(event: Event): void {
    this.bookmarkSort = (event.target as HTMLSelectElement).value as BookmarkSortOption;
  }

  filteredBookmarks(): PositionBookmark[] {
    const query = this.bookmarkSearch.trim().toLowerCase();

    return [...this.positionBookmarks]
      .filter((bookmark) => {
        if (!query) {
          return true;
        }

        return [bookmark.title, bookmark.note, bookmark.fen].join(' ').toLowerCase().includes(query);
      })
      .sort((left, right) => {
        switch (this.bookmarkSort) {
          case 'oldest':
            return left.createdAt - right.createdAt;
          case 'title':
            return left.title.localeCompare(right.title, this.i18n.lang());
          case 'newest':
          default:
            return right.createdAt - left.createdAt;
        }
      });
  }

  saveBookmarkEdit(bookmarkId: string, titleInput: HTMLInputElement, noteInput: HTMLTextAreaElement): void {
    this.positionBookmarkUpdated.emit({
      id: bookmarkId,
      title: titleInput.value,
      note: noteInput.value,
    });
    this.editingBookmarkId = null;
  }

  deleteBookmark(bookmarkId: string): void {
    this.bookmarkPendingDeleteId = bookmarkId;
  }

  cancelBookmarkDelete(): void {
    this.bookmarkPendingDeleteId = null;
  }

  confirmBookmarkDelete(): void {
    const bookmarkId = this.bookmarkPendingDeleteId;
    if (!bookmarkId) return;

    this.positionBookmarkDeleted.emit(bookmarkId);
    if (this.editingBookmarkId === bookmarkId) {
      this.editingBookmarkId = null;
    }
    this.bookmarkPendingDeleteId = null;
  }

  pendingBookmarkDeleteTitle(): string {
    return this.positionBookmarks.find((entry) => entry.id === this.bookmarkPendingDeleteId)?.title ?? this.i18n.t('library.bookmark.fallbackTitle');
  }

  isEditingBookmark(bookmarkId: string): boolean {
    return this.editingBookmarkId === bookmarkId;
  }

  onModeChange(id: string, event: Event): void {
    const mode = (event.target as HTMLSelectElement).value as LibraryMode;
    this.modeChanged.emit({ id, mode });
  }

  openedItem(): PgnLibraryItem | null {
    if (!this.openedItemId) {
      return null;
    }

    return this.allCollections().find((item) => item.id === this.openedItemId) ?? null;
  }

  visibleItems(): PgnLibraryItem[] {
    return this.activeTab === 'famous-tactics' ? this.famousTacticsItems : this.items;
  }

  /** Visible collections after the collection search and sort, memoized on their inputs. */
  displayedItems(): PgnLibraryItem[] {
    const source = this.visibleItems();
    const query = this.collectionSearch.trim().toLowerCase();
    const cached = this.displayedItemsCache;
    if (cached && cached.source === source && cached.query === query && cached.sort === this.collectionSort) {
      return cached.items;
    }

    const filtered = query ? source.filter((item) => item.name.toLowerCase().includes(query)) : source;
    const items =
      this.collectionSort === 'name'
        ? [...filtered].sort((left, right) => left.name.localeCompare(right.name, this.i18n.lang()))
        : this.collectionSort === 'size'
          ? [...filtered].sort((left, right) => right.games.length - left.games.length)
          : filtered;

    this.displayedItemsCache = { source, query, sort: this.collectionSort, items };
    return items;
  }

  onCollectionSearchInput(event: Event): void {
    this.collectionSearch = (event.target as HTMLInputElement).value;
  }

  onCollectionSortChange(event: Event): void {
    this.collectionSort = (event.target as HTMLSelectElement).value as CollectionSortOption;
  }

  activePgnTabLabel(): string {
    return this.activeTab === 'famous-tactics' ? this.i18n.t('library.empty.famousTitle') : 'PGN';
  }

  activeEmptyStateLabel(): string {
    return this.activeTab === 'famous-tactics'
      ? this.i18n.t('library.empty.famousDesc')
      : this.i18n.t('library.empty.pgnTitle');
  }

  canRemoveItem(): boolean {
    return this.activeTab === 'pgn' && !this.famousTacticsItems.some(item => item.id === this.openedItemId);
  }

  onOpenItem(itemId: string): void {
    this.openRequested.emit(itemId);
  }

  onCloseOpenedItem(): void {
    this.closeRequested.emit();
  }

  /** Card metadata: header details for single games, aggregated stats for collections. */
  cardSummary(item: PgnLibraryItem): { label: string; value: string }[] {
    if (item.games.length <= 1) {
      return [
        { label: this.i18n.t('library.card.event'), value: item.event || '-' },
        { label: this.i18n.t('library.card.result'), value: item.result || '-' },
        { label: this.i18n.t('common.white'), value: item.white || '-' },
        { label: this.i18n.t('common.black'), value: item.black || '-' },
      ];
    }

    const stats = this.collectionStats(item);
    return [
      { label: this.i18n.t('library.card.mode'), value: item.mode === 'puzzle' ? this.i18n.t('library.detail.modePuzzle') : this.i18n.t('library.detail.modeView') },
      { label: this.i18n.t('library.card.events'), value: stats.events },
      { label: this.i18n.t('library.card.avgMoves'), value: stats.averageMoves },
      { label: this.i18n.t('library.card.progress'), value: `${this.solvedCount(item)} / ${item.games.length}` },
    ];
  }

  trackByItem(_: number, item: PgnLibraryItem): string {
    return item.id;
  }

  trackByMetaLabel(_: number, meta: { label: string }): string {
    return meta.label;
  }

  private collectionStats(item: PgnLibraryItem): { events: string; averageMoves: string } {
    const cached = this.collectionStatsByGames.get(item.games);
    if (cached) {
      return cached;
    }

    const events = [...new Set(item.games.map((game) => game.event?.trim()).filter((event): event is string => Boolean(event) && event !== '?'))];
    const totalPlies = item.games.reduce((sum, game) => sum + (game.plyCount ?? 0), 0);
    const stats = {
      events: events.length === 0 ? '-' : events.length === 1 ? events[0] : this.i18n.t('library.card.eventsCount', { count: events.length }),
      averageMoves: String(Math.round(totalPlies / item.games.length / 2)),
    };
    this.collectionStatsByGames.set(item.games, stats);
    return stats;
  }

  onItemGameFilterInput(itemId: string, event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    clearTimeout(this.gameFilterDebounceTimer);
    this.gameFilterDebounceTimer = setTimeout(() => this.applyItemGameFilter(itemId, value), SEARCH_DEBOUNCE_MS);
  }

  applyItemGameFilter(itemId: string, value: string): void {
    clearTimeout(this.gameFilterDebounceTimer);
    this.gameFilterByItem.set(itemId, value);
    this.onFiltersChanged(itemId);
  }

  itemGameFilter(itemId: string): string {
    return this.gameFilterByItem.get(itemId) ?? '';
  }

  /** Filtered entries, memoized per item until its games or filters change. */
  filteredGameEntries(item: PgnLibraryItem): LibraryFilteredGameEntry[] {
    this.filterRevision();
    const cached = this.filteredEntriesCache.get(item.id);
    if (cached?.games === item.games) return cached.entries;

    const query = this.itemGameFilter(item.id).trim().toLowerCase();
    const criteria = this.metadataFilters(item.id);

    const index = this.searchIndex(item);
    const entries = index.entries.filter((entry, position) =>
      (!query || index.searchTexts[position].includes(query)) &&
      matchesMetadata(entry.game, criteria),
    );

    this.filteredEntriesCache.set(item.id, { games: item.games, entries });
    return entries;
  }

  /** First page(s) of the filtered entries: large collections are rendered incrementally. */
  visibleGameEntries(item: PgnLibraryItem): LibraryFilteredGameEntry[] {
    const entries = this.filteredGameEntries(item);
    const limit = this.visibleLimit(item.id);
    const cached = this.visibleEntriesCache.get(item.id);
    if (cached && cached.source === entries && cached.limit === limit) {
      return cached.entries;
    }

    const visible = entries.length <= limit ? entries : entries.slice(0, limit);
    this.visibleEntriesCache.set(item.id, { source: entries, limit, entries: visible });
    return visible;
  }

  hiddenGameEntriesCount(item: PgnLibraryItem): number {
    return Math.max(0, this.filteredGameEntries(item).length - this.visibleLimit(item.id));
  }

  showMoreGameEntries(itemId: string): void {
    this.visibleLimitByItem.set(itemId, this.visibleLimit(itemId) + GAME_LIST_PAGE_SIZE);
    this.filterRevision.update((value) => value + 1);
  }

  private visibleLimit(itemId: string): number {
    return this.visibleLimitByItem.get(itemId) ?? GAME_LIST_PAGE_SIZE;
  }

  private searchIndex(item: PgnLibraryItem): GameSearchIndex {
    const cached = this.searchIndexByGames.get(item.games);
    if (cached) {
      return cached;
    }

    const entries = item.games.map((game, index) => ({
      game,
      index,
      title: this.gameTitle(index, item),
      moveCount: game.plyCount ?? Math.max(0, game.positions.length - 1),
    }));
    const index: GameSearchIndex = {
      entries,
      searchTexts: entries.map(({ game, title }) =>
        [title, game.white, game.black, game.event, game.result].join(' ').toLowerCase(),
      ),
    };
    this.searchIndexByGames.set(item.games, index);
    return index;
  }

  private onFiltersChanged(itemId: string): void {
    this.filteredEntriesCache.delete(itemId);
    this.visibleLimitByItem.delete(itemId);
    this.filterRevision.update((value) => value + 1);
  }

  onRemoveItem(item: PgnLibraryItem): void {
    this.itemPendingRemoval = item;
  }

  cancelItemRemoval(): void {
    this.itemPendingRemoval = null;
  }

  confirmItemRemoval(): void {
    const item = this.itemPendingRemoval;
    if (!item) return;

    this.itemPendingRemoval = null;
    this.clearItemState(item.id);
    this.itemRemoved.emit(item.id);
  }

  onOpenDashboard(itemId: string): void {
    this.dashboardRequested.emit(itemId);
  }

  hasWoodpeckerSession(itemId: string): boolean {
    return this.woodpeckerSessionInfoByItemId[itemId]?.hasSession === true;
  }

  puzzleStatusBadge(itemId: string, puzzleIndex: number, gameId: string): { label: string; tone: StatusBadgeTone } | null {
    if (!this.isPuzzleWoodpecker(itemId)) {
      const badge = this.normalProgress.get(itemId)?.solved.has(gameId) ? PUZZLE_STATUS_BADGES.solved : PUZZLE_STATUS_BADGES.unseen;
      return { label: this.i18n.t(badge.labelKey), tone: badge.tone };
    }
    const status = this.woodpeckerSessionInfoByItemId[itemId]?.puzzleStatuses?.[puzzleIndex];
    if (!status) return null;
    const badge = PUZZLE_STATUS_BADGES[status];
    return { label: this.i18n.t(badge.labelKey), tone: badge.tone };
  }

  hasPuzzleStatuses(itemId: string): boolean {
    return (this.woodpeckerSessionInfoByItemId[itemId]?.puzzleStatuses?.length ?? 0) > 0;
  }

  onResumeItem(item: PgnLibraryItem): void {
    const puzzleIndex = this.resumePuzzleIndexForItem(item);
    if (puzzleIndex === null) {
      return;
    }

    this.resumeRequested.emit({
      itemId: item.id,
      puzzleIndex,
      autoPlayFirstMove: this.isPuzzleAutoFirstMove(item.id),
      autoAdvanceOnSuccess: this.isPuzzleAutoAdvance(item.id),
      autoRotateBoardOnTurn: this.isPuzzleAutoRotate(item.id),
      woodpeckerEnabled: this.isPuzzleWoodpecker(item.id),
      studyModeEnabled: this.isPuzzleStudyMode(item.id),
      blindfoldEnabled: this.isPuzzleBlindfold(item.id),
      blindfoldObservationSeconds: this.puzzleBlindfoldSeconds(item.id),
      blindfoldShowAfterAutoMove: this.isPuzzleBlindfoldShowAfterAutoMove(item.id),
      batchConfig: this.buildBatchConfig(item),
    });
  }

  onDeleteWoodpeckerSession(item: PgnLibraryItem): void {
    this.woodpeckerSessionPendingDelete = item;
  }

  cancelWoodpeckerSessionDelete(): void {
    this.woodpeckerSessionPendingDelete = null;
  }

  confirmWoodpeckerSessionDelete(): void {
    const item = this.woodpeckerSessionPendingDelete;
    if (!item) return;

    this.woodpeckerSessionPendingDelete = null;
    this.woodpeckerSessionDeleteRequested.emit(item.id);
  }

  woodpeckerInitialTargetDays(item: PgnLibraryItem): number {
    const candidate = Number(item.woodpeckerInitialTargetDays ?? DEFAULT_WOODPECKER_TARGET_DAYS);
    if (!Number.isFinite(candidate)) {
      return DEFAULT_WOODPECKER_TARGET_DAYS;
    }

    return Math.max(1, Math.trunc(candidate));
  }

  onWoodpeckerTargetDaysInput(itemId: string, event: Event): void {
    const value = Number((event.target as HTMLInputElement).value);
    if (!Number.isFinite(value)) {
      return;
    }

    this.woodpeckerTargetDaysChanged.emit({
      itemId,
      targetDays: Math.max(1, Math.trunc(value)),
    });
  }

  onGameClick(item: PgnLibraryItem, game: PgnLibraryGame, gameIndex: number, guess = false, guessEval = false): void {
    const batchConfig = this.buildBatchConfig(item);

    this.gameSelected.emit({
      guessGame: guess ? game : undefined,
      guessEvalGame: guessEval ? game : undefined,
      itemId: item.id,
      gameId: game.id,
      gameTitle: this.gameTitle(gameIndex, item),
      mode: item.mode,
      initialFen: game.initialFen,
      fullUciHistory: game.uciMoves,
      positions: game.positions,
      autoPlayFirstMove: this.isPuzzleAutoFirstMove(item.id),
      autoAdvanceOnSuccess: this.isPuzzleAutoAdvance(item.id),
      autoRotateBoardOnTurn: this.isPuzzleAutoRotate(item.id),
      woodpeckerEnabled: this.isPuzzleWoodpecker(item.id),
      studyModeEnabled: this.isPuzzleStudyMode(item.id),
      blindfoldEnabled: this.isPuzzleBlindfold(item.id),
      blindfoldObservationSeconds: this.puzzleBlindfoldSeconds(item.id),
      blindfoldShowAfterAutoMove: this.isPuzzleBlindfoldShowAfterAutoMove(item.id),
      batchConfig,
    });
  }

  startBatchDrill(item: PgnLibraryItem): void {
    if (item.games.length === 0) {
      return;
    }

    const from = this.puzzleBatchRange(item).from - 1;
    const targetGame = item.games[from] ?? item.games[0];
    if (!targetGame) {
      return;
    }

    this.onGameClick(item, targetGame, from);
  }

  puzzlePlayerColor(gameId: string): PuzzlePlayerColor {
    return this.puzzlePlayerColorByGameId[gameId] ?? 'auto';
  }

  onPuzzlePlayerColorChange(gameId: string, event: Event): void {
    const color = (event.target as HTMLSelectElement).value as PuzzlePlayerColor;
    this.puzzlePlayerColorChanged.emit({ gameId, color });
  }

  onPuzzleStudyModeChange(itemId: string, event: Event): void {
    this.updatePuzzleOptions(itemId, { studyMode: (event.target as HTMLInputElement).checked });
  }

  isPuzzleStudyMode(itemId: string): boolean {
    return this.puzzleOptions(itemId).studyMode;
  }

  onPuzzleAutoFirstMoveChange(itemId: string, event: Event): void {
    this.updatePuzzleOptions(itemId, { autoFirstMove: (event.target as HTMLInputElement).checked });
  }

  isPuzzleAutoFirstMove(itemId: string): boolean {
    return this.puzzleOptions(itemId).autoFirstMove;
  }

  onPuzzleAutoAdvanceChange(itemId: string, event: Event): void {
    this.updatePuzzleOptions(itemId, { autoAdvance: (event.target as HTMLInputElement).checked });
  }

  isPuzzleAutoAdvance(itemId: string): boolean {
    return this.puzzleOptions(itemId).autoAdvance;
  }

  onPuzzleAutoRotateChange(itemId: string, event: Event): void {
    this.updatePuzzleOptions(itemId, { autoRotate: (event.target as HTMLInputElement).checked });
  }

  isPuzzleAutoRotate(itemId: string): boolean {
    return this.puzzleOptions(itemId).autoRotate;
  }

  onPuzzleBlindfoldChange(itemId: string, event: Event): void {
    this.updatePuzzleOptions(itemId, { blindfold: (event.target as HTMLInputElement).checked });
  }

  isPuzzleBlindfold(itemId: string): boolean {
    return this.puzzleOptions(itemId).blindfold;
  }

  onPuzzleBlindfoldSecondsChange(itemId: string, event: Event): void {
    const seconds = Number((event.target as HTMLInputElement).value);
    if (Number.isFinite(seconds)) this.updatePuzzleOptions(itemId, { blindfoldSeconds: Math.min(60, Math.max(1, Math.trunc(seconds))) });
  }

  puzzleBlindfoldSeconds(itemId: string): number {
    return this.puzzleOptions(itemId).blindfoldSeconds;
  }

  onPuzzleBlindfoldShowAfterAutoMoveChange(itemId: string, event: Event): void {
    this.updatePuzzleOptions(itemId, { blindfoldShowAfterAutoMove: (event.target as HTMLInputElement).checked });
  }

  isPuzzleBlindfoldShowAfterAutoMove(itemId: string): boolean {
    return this.puzzleOptions(itemId).blindfoldShowAfterAutoMove;
  }

  selectPuzzleTrack(itemId: string, woodpecker: boolean): void {
    this.updatePuzzleOptions(itemId, { woodpecker });
  }

  isPuzzleWoodpecker(itemId: string): boolean {
    return this.options.woodpeckerSelected(itemId, this.hasWoodpeckerSession(itemId));
  }

  onPuzzleBatchEnabledChange(itemId: string, event: Event): void {
    this.updatePuzzleOptions(itemId, { batchEnabled: (event.target as HTMLInputElement).checked });
  }

  isPuzzleBatchEnabled(itemId: string): boolean {
    return this.puzzleOptions(itemId).batchEnabled;
  }

  /** Effective 1-based batch range, always within [1, games.length] and with from <= to. */
  puzzleBatchRange(item: PgnLibraryItem): { from: number; to: number } {
    const total = Math.max(1, item.games.length);
    const options = this.puzzleOptions(item.id);
    const from = Math.min(total, Math.max(1, Math.trunc(options.batchFrom)));
    const requestedTo = options.batchTo ?? Math.min(10, total);
    const to = Math.min(total, Math.max(from, Math.trunc(requestedTo)));
    return { from, to };
  }

  onPuzzleBatchRangeFromChange(item: PgnLibraryItem, event: Event): void {
    const input = event.target as HTMLInputElement;
    const value = Number(input.value);
    if (Number.isFinite(value)) {
      const total = Math.max(1, item.games.length);
      const batchFrom = Math.min(total, Math.max(1, Math.trunc(value)));
      const currentTo = this.puzzleOptions(item.id).batchTo;
      this.updatePuzzleOptions(item.id, {
        batchFrom,
        batchTo: currentTo !== null && currentTo < batchFrom ? batchFrom : currentTo,
      });
    }
    input.value = String(this.puzzleBatchRange(item).from);
  }

  onPuzzleBatchRangeToChange(item: PgnLibraryItem, event: Event): void {
    const input = event.target as HTMLInputElement;
    const value = Number(input.value);
    if (Number.isFinite(value)) {
      const total = Math.max(1, item.games.length);
      this.updatePuzzleOptions(item.id, { batchTo: Math.min(total, Math.max(this.puzzleBatchRange(item).from, Math.trunc(value))) });
    }
    input.value = String(this.puzzleBatchRange(item).to);
  }

  isPuzzleBatchLoop(itemId: string): boolean {
    return this.puzzleOptions(itemId).batchLoop;
  }

  onPuzzleBatchLoopChange(itemId: string, event: Event): void {
    this.updatePuzzleOptions(itemId, { batchLoop: (event.target as HTMLInputElement).checked });
  }

  isPuzzleBatchShuffle(itemId: string): boolean {
    return this.puzzleOptions(itemId).batchShuffle;
  }

  onPuzzleBatchShuffleChange(itemId: string, event: Event): void {
    this.updatePuzzleOptions(itemId, { batchShuffle: (event.target as HTMLInputElement).checked });
  }

  private buildBatchConfig(item: PgnLibraryItem): PuzzleBatchConfig | undefined {
    if (item.mode !== 'puzzle' || item.games.length === 0 || !this.isPuzzleBatchEnabled(item.id)) {
      return undefined;
    }

    const { from, to } = this.puzzleBatchRange(item);
    return {
      enabled: true,
      startIndex: from - 1,
      endIndex: to - 1,
      loopBatch: this.isPuzzleBatchLoop(item.id),
      shuffleOnMistakeOrBack: this.isPuzzleBatchShuffle(item.id),
    };
  }

  private puzzleOptions(itemId: string): PuzzleItemOptions {
    return this.options.get(itemId);
  }

  private updatePuzzleOptions(itemId: string, patch: Partial<PuzzleItemOptions>): void {
    this.options.update(itemId, { woodpecker: this.isPuzzleWoodpecker(itemId), ...patch });
  }

  private clearItemState(itemId: string): void {
    this.options.clear(itemId);
    this.gameFilterByItem.delete(itemId);
    this.metadataFiltersByItem.delete(itemId);
    this.visibleLimitByItem.delete(itemId);
    this.filteredEntriesCache.delete(itemId);
    this.visibleEntriesCache.delete(itemId);
  }

  gameTitle(index: number, item: PgnLibraryItem): string {
    const game = item.games[index];
    const white = game?.white || '?';
    const black = game?.black || '?';
    const result = game?.result || '*';
    return `Partita ${index + 1}: ${white} vs ${black} (${result})`;
  }

  trackByGameEntry(_: number, entry: LibraryFilteredGameEntry): string {
    return entry.game.id;
  }
}
