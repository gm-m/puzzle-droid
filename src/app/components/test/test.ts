import { ActivityService } from '../../services/activity.service';
import { exportDocument } from '../../utils/document-export';
import { AfterViewInit, Component, ElementRef, HostListener, OnDestroy, OnInit, ViewChild, computed, effect, inject, signal, untracked } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { Chess } from 'chess.js';
import type { Move as ChessMove } from 'chess.js';
import type { Key } from 'chessground/types';
import { Subscription } from 'rxjs';
import { AnalysisPanelComponent, type AnalysisLine, type LineMoveSelection, type PositionBookmark } from '../analysis-panel/analysis-panel';
import { ChessBoardComponent, type BoardArrow, type BoardMove } from '../chess-board/chess-board';
import { EvalBarComponent } from '../eval-bar/eval-bar';
import {
  LibraryPanelComponent,
  type LibraryGameSelection,
  type LibraryModeChange,
  type LibraryPuzzlePlayerColorChange,
  type LibraryResumeRequest,
  type LibraryUploadResult,
  type LibraryViewTab,
  type LibraryWoodpeckerSessionInfo,
  type LibraryWoodpeckerTargetDaysChange,
} from '../library-panel/library-panel';
import { SettingsPanelComponent } from '../settings-panel/settings-panel';
import { AppDialogComponent } from '../ui/app-dialog/app-dialog';
import { AppIconComponent, type AppIconName } from '../ui/app-icon/app-icon';
import { AppToastComponent } from '../ui/app-toast/app-toast';
import { SettingsService } from '../../services/settings.service';
import { I18nService, type TranslationKey } from '../../i18n/i18n.service';
import { NormalPuzzleProgressService } from '../../services/normal-puzzle-progress.service';
import { LibraryPuzzleOptionsService } from '../../services/library-puzzle-options.service';
import type { EngineLine, EngineScore, StockfishEvent } from '../../models/engine.models';
import type { LibraryMode, PgnLibraryGame, PgnLibraryItem, PuzzleBatchConfig, PuzzlePlayerColor } from '../../models/library.models';
import { isPlainKeyEvent } from '../../utils/keyboard';
import {
  activeLineForNode,
  appendOrSelectMove,
  createAnalysisTree,
  isNodeOnMainline,
  parseAnalysisTree,
  treeToPgn,
  variationsAlongLine,
  type AnalysisVariationChoice,
} from '../../utils/analysis-tree';
import { parsePgnTree, type PgnMoveNode } from '../../utils/pgn-tree-parser';
import { STARTING_FEN, pgnParser } from '../../utils/pgn-parser';
import { validWoodpeckerCursor, type TacticalTheme, type WoodpeckerPuzzleStats, type WoodpeckerSession } from '../../models/woodpecker.models';

import { WoodpeckerAnalyticsService } from '../../services/woodpecker-analytics.service';
import { StockfishService } from '../../services/stockfish.service';
import { LibraryService } from '../../services/library.service';
import { ShellLayoutService } from '../../services/shell-layout.service';
import { HapticsService } from '../../services/haptics.service';
import { SoundService } from '../../services/sound.service';
import { PuzzleRushReviewService } from '../../services/puzzle-rush-review.service';
import { OnboardingService, type OnboardingHintId } from '../../services/onboarding.service';
import { OnboardingGuideComponent } from '../ui/onboarding-guide/onboarding-guide';

import type { Mistake } from '../../services/refutation.service';

import { SharedPgnService } from '../../services/shared-pgn.service';
import { SparringStateService } from '../../services/sparring-state.service';

import { updatePuzzleStatsOnSuccess, updatePuzzleStatsOnFailure } from '../../utils/woodpecker-srs';
import { tacticalThemes } from '../../utils/tactical-themes';
import { parsePgnComment, type BoardShape } from '../../utils/pgn-annotations';
import {
  analyzeCoachLocal,
  buildAssistedLineResult,
  buildInCheckThreat,
  buildProgressiveHint,
  buildThreatLineResult,
  flipFenForNullMove,
  formatCoachScore,
  type ProgressiveHint,
} from '../../utils/board-coach';
import type { CoachTool } from '../coach-tools/coach-tools';
import {
  buildVariationPreview,
  collectStudyVariationChips,
  findAuthorMistakeVariation,
  formatNags,
  tokenizeCommentReferences,
  type CommentToken,
  type StudyAuthorMistake,
  type StudyVariationChip,
  type StudyVariationPreview,
} from '../../utils/study-helpers';
import type { StudyCommentStage, StudyThreatStatus } from '../study-guide-card/study-guide-card';

import { woodpeckerKey } from '../../utils/woodpecker-key';
import { DailyReviewService } from '../../services/daily-review.service';

import { GuessTheMoveComponent } from '../guess-the-move/guess-the-move';
import { GuessTheEvalComponent } from '../guess-the-eval/guess-the-eval';

interface LibraryGameListEntry {
  id: string;
  index: number;
  title: string;
}

type AppView = 'analysis' | 'library' | 'settings';
type OnboardingHintAction = 'open-rush';

interface WorkspaceOnboardingHint {
  id: OnboardingHintId;
  icon: AppIconName;
  titleKey: TranslationKey;
  descKey: TranslationKey;
  actionKey?: TranslationKey;
  action?: OnboardingHintAction;
}

const WORKSPACE_ONBOARDING_HINTS: Record<OnboardingHintId, WorkspaceOnboardingHint> = {
  'import-next': {
    id: 'import-next',
    icon: 'books',
    titleKey: 'onboarding.hint.importNext.title',
    descKey: 'onboarding.hint.importNext.desc',
  },
  'first-puzzle-next': {
    id: 'first-puzzle-next',
    icon: 'bolt',
    titleKey: 'onboarding.hint.firstPuzzle.title',
    descKey: 'onboarding.hint.firstPuzzle.desc',
    actionKey: 'onboarding.hint.firstPuzzle.action',
    action: 'open-rush',
  },
  'analysis-bookmarks': {
    id: 'analysis-bookmarks',
    icon: 'bookmark',
    titleKey: 'onboarding.hint.analysis.title',
    descKey: 'onboarding.hint.analysis.desc',
  },
};

@Component({
  selector: 'app-chess-workspace',
  imports: [GuessTheMoveComponent, GuessTheEvalComponent, ChessBoardComponent, EvalBarComponent, AnalysisPanelComponent, LibraryPanelComponent, SettingsPanelComponent, AppDialogComponent, AppIconComponent, AppToastComponent, OnboardingGuideComponent],
  templateUrl: './test.html',
  styleUrl: './test.scss',
})
export class ChessWorkspaceComponent implements OnInit, AfterViewInit, OnDestroy {
  protected readonly i18n = inject(I18nService);
  private static readonly STARTING_FEN = STARTING_FEN;
  private static readonly PUZZLE_AUTO_MOVE_DELAY_MS = 700;
  private static readonly PUZZLE_AUTO_NEXT_GAME_DELAY_MS = 700;
  private static readonly PUZZLE_ENGINE_CHECK_DEPTH = 12;
  private static readonly PUZZLE_ALTERNATIVE_TOLERANCE_CP = 50;
  private static readonly DAY_MS = 24 * 60 * 60 * 1000;
  private static readonly WOODPECKER_MAX_CYCLES = 7;
  private static readonly WOODPECKER_INITIAL_TARGET_DAYS = 28;
  private static readonly WOODPECKER_STORAGE_KEY = 'puzzle-droid-woodpecker-sessions-v1';
  private static readonly PUZZLE_PLAYER_COLORS_STORAGE_KEY = 'puzzle-droid-puzzle-player-colors-v1';

  private readonly activity = inject(ActivityService);
  readonly activeView = signal<AppView>('analysis');
  readonly isRushReview = signal(false);

  readonly currentFen = signal('');
  readonly turnColor = signal<'white' | 'black'>('white');
  readonly legalDests = signal<Map<Key, Key[]>>(new Map());
  readonly boardLastMove = signal<[Key, Key] | null>(null);

  readonly moveHistory = signal<string[]>([]);
  readonly moveCursor = signal(0);
  readonly isInVariation = signal(false);
  readonly variationsByPly = signal<Record<number, AnalysisVariationChoice[]>>({});
  private analysisTreeRoot: PgnMoveNode = createAnalysisTree(STARTING_FEN);
  private activeTreeLine: PgnMoveNode[] = [this.analysisTreeRoot];
  readonly puzzleReplayLimit = signal(0);
  readonly boardPixelSize = signal(0);

  readonly bestMove = signal('-');
  readonly evalLabel = signal('-');
  readonly isAnalyzing = signal(false);
  readonly lines = signal<EngineLine[]>([]);
  readonly analysisLines = computed<AnalysisLine[]>(() => {
    const fen = this.currentFen();
    return this.lines().map((line) => ({ line, sanMoves: this.toSanHistory(fen, line.pv) }));
  });
  readonly bestMoveSan = computed(() => {
    const move = this.bestMove();
    return move === '-' ? move : this.toSanHistory(this.currentFen(), [move])[0];
  });
  readonly primaryScore = signal<EngineScore | null>(null);

  readonly depth = signal(14);
  readonly multiPv = signal(1);
  readonly skillLevel = signal(20);
  readonly showEvalBar = signal(true);
  readonly fenFeedback = signal('');
  readonly pgnFeedback = signal('');
  startEndgame(event: {fen: string; result?: string; title?: string}) {
    if (!event.title) { void this.sparring.start(event.fen); return; }
    const goal = event.result === '1/2-1/2' ? 'draw' : event.result === '1-0' || event.result === '0-1' ? 'win' : 'free';
    void this.sparring.start(event.fen, goal, event.title);
  }
  private importedPgn = '';
  openRepertoire(id: string) { void this.router.navigate(['/repertoire', id]); }
  reviewLibraryGame(event: {id:string; index:number}) { void this.router.navigate(['/game-review', event.id, event.index]); }
  async openGameReview() {
    const location = this.getCurrentLibraryGameLocation();
    if (location) {
      await this.router.navigate(['/game-review', location.item.id, location.gameIndex]);
      return;
    }
    const pgn = this.importedPgn || this.chess.pgn();
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(pgn)));
    const id = 'import-' + Array.from(digest, b => b.toString(16).padStart(2, '0')).join('');
    await this.router.navigate(['/game-review', id, 0], {state:{reviewPgn:pgn}});
  }
  readonly guessGame = signal<PgnLibraryGame | null>(null);
  readonly guessEvalGame = signal<PgnLibraryGame | null>(null);
  endGuess(ply: number) { this.guessGame.set(null); this.onMoveJumpRequested(ply); this.analyzePosition(); }
  endGuessEval(ply: number) { this.guessEvalGame.set(null); this.onMoveJumpRequested(ply); this.analyzePosition(); }
  startEvalGuessGameSession(): void {
    const uciMoves = [...this.moveHistory()];
    if (uciMoves.length < 2) {
      return;
    }
    const sel = this.currentLibrarySelection;
    let game: PgnLibraryGame;
    if (sel && sel.positions.length > 1) {
      const item = this.findLibraryItemById(sel.itemId);
      const found = item?.games.find((g) => g.id === sel.gameId);
      game = found ?? {
        id: sel.gameId,
        white: sel.gameTitle,
        initialFen: sel.initialFen,
        uciMoves: sel.fullUciHistory,
        positions: sel.positions,
      };
    } else {
      const board = new Chess(this.historyInitialFen);
      const positions: PgnLibraryGame['positions'] = [{
        id: 'p-0',
        ply: 0,
        moveNumber: Number(this.historyInitialFen.split(' ')[5]) || 1,
        turn: board.turn() === 'w' ? 'white' : 'black',
        san: '',
        label: 'Start',
        fen: board.fen(),
      }];
      for (let i = 0; i < uciMoves.length; i += 1) {
        const uci = uciMoves[i];
        const moveNumber = Number(board.fen().split(' ')[5]) || Math.floor(i / 2) + 1;
        const turnBefore = board.turn();
        const moved = board.move({
          from: uci.slice(0, 2),
          to: uci.slice(2, 4),
          promotion: uci.length > 4 ? uci[4] : undefined,
        });
        if (!moved) break;
        positions.push({
          id: `p-${i + 1}`,
          ply: i + 1,
          moveNumber,
          turn: board.turn() === 'w' ? 'white' : 'black',
          san: moved.san,
          label: `${moveNumber}${turnBefore === 'w' ? '.' : '...'} ${moved.san}`,
          fen: board.fen(),
        });
      }
      game = {
        id: 'analysis-current',
        initialFen: this.historyInitialFen,
        uciMoves,
        positions,
      };
    }
    this.toggleEvalGuess(false);
    this.stopEngine();
    this.guessEvalGame.set(game);
  }
  readonly daily = inject(DailyReviewService);
  startDailyReview() { void this.router.navigate(['/daily-review']); }
  openRush() { void this.router.navigate(['/rush']); }
  openBoardEditor(fen?: string) {
    void this.router.navigate(['/board-editor'], fen ? { state: { editorFen: fen } } : undefined);
  }
  readonly sparring = inject(SparringStateService);
  private readonly sharedPgn = inject(SharedPgnService);
  readonly mistake = signal<Mistake | null>(null);
  readonly puzzleMessage = signal('');
  readonly currentPgnComment = signal('');
  readonly toastMessage = signal('');
  readonly toastTone = signal<'success' | 'info' | 'error'>('info');
  readonly boardOrientation = signal<'white' | 'black'>('white');
  readonly showBestMoveArrow = signal(false);
  readonly bestMoveArrow = signal<{ from: Key; to: Key } | null>(null);
  readonly multiPvArrows = computed<BoardArrow[]>(() => {
    if (
      !this.settings().multiPvArrows ||
      this.isEngineHidden() ||
      this.arePuzzlePiecesHidden() ||
      this.activeCoachTool() ||
      this.isEvalGuessSpoilersHidden()
    ) {
      return [];
    }
    const seen = new Set<string>();
    const arrows: BoardArrow[] = [];
    const palette: Array<{ brush: NonNullable<BoardArrow['brush']>; lineWidth: number }> = [
      { brush: 'green', lineWidth: 11 },
      { brush: 'blue', lineWidth: 8 },
      { brush: 'yellow', lineWidth: 6 },
    ];
    for (const [index, line] of this.lines().entries()) {
      const parsed = this.parseUciMove(line.pv[0] ?? '');
      if (!parsed) continue;
      const key = `${parsed.from}-${parsed.to}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const style = palette[index] ?? { brush: 'yellow' as const, lineWidth: 5 };
      arrows.push({ from: parsed.from, to: parsed.to, ...style });
    }
    return arrows;
  });
  readonly puzzleHintSquare = signal<Key | null>(null);

  readonly isPuzzleMode = signal(false);
  readonly puzzleElapsedSeconds = signal(0);
  readonly isPuzzleSurrendered = signal(false);
  readonly isPuzzleAssisted = signal(false);
  readonly isPuzzleAutoPlaying = signal(false);
  readonly puzzleAutoRotateBoardOnTurn = signal(true);
  readonly isBlindfoldMode = signal(false);
  readonly arePuzzlePiecesHidden = signal(false);
  readonly blindfoldCountdown = signal(0);
  readonly emptyLegalDests = new Map<Key, Key[]>();
  readonly isStudyMode = signal(false);
  readonly studyAwaitingContinue = signal(false);
  readonly studyPendingAutoMovePly = signal<number | null>(null);
  readonly studyShowVulnerable = signal(false);
  readonly studyShowInactive = signal(false);
  readonly studyShowKingZone = signal(false);
  readonly studyShowPieceFocus = signal(false);
  readonly studySelectedSquare = signal<Key | null>(null);
  readonly studyShowThemes = signal(true);
  readonly studyThemes = signal<string[]>([]);
  readonly studyPgnTree = signal<PgnMoveNode | null>(null);
  readonly studyAuthorMistake = signal<StudyAuthorMistake | null>(null);
  readonly studyVariationPreview = signal<StudyVariationPreview | null>(null);
  readonly studyHoverShapes = signal<BoardShape[]>([]);
  readonly studyHintLevel = signal<0 | 1 | 2 | 3 | 4>(0);
  readonly studyThreatStatus = signal<StudyThreatStatus>('idle');
  readonly studyThreatSummary = signal('');
  readonly studyThreatShapes = signal<BoardShape[]>([]);
  private threatGeneration = 0;
  readonly coachOpen = signal(false);
  readonly coachTool = signal<CoachTool | null>(null);
  readonly coachKingTargetOverride = signal<'white' | 'black' | null>(null);
  readonly effectiveCoachKingTarget = computed<'white' | 'black'>(
    () => this.coachKingTargetOverride() ?? (this.boardOrientation() === 'white' ? 'black' : 'white'),
  );
  readonly assistedShapes = signal<BoardShape[]>([]);
  readonly assistedSummary = signal('');
  private assistedGeneration = 0;
  readonly evalGuessOpen = signal(false);
  readonly evalGuessRevealed = signal(false);
  readonly evalGuessLines = signal<EngineLine[]>([]);
  readonly evalGuessLoading = signal(false);
  private evalGuessGeneration = 0;
  readonly isEvalGuessSpoilersHidden = computed(() => this.evalGuessOpen() && !this.evalGuessRevealed());
  readonly evalGuessPvSan = computed<string[]>(() => {
    const first = this.evalGuessLines()[0];
    if (!first?.pv?.length) return [];
    return this.toSanHistory(this.currentFen(), first.pv.slice(0, 5));
  });
  private readonly isAnalysisContext = computed(() => !this.isPuzzleMode() || this.isPuzzleSurrendered());
  /** The single overlay chosen in analysis; puzzles in study mode combine their own toggles instead. */
  readonly activeCoachTool = computed(() => (this.isAnalysisContext() && this.coachOpen() ? this.coachTool() : null));

  readonly studyMainlineNodes = computed<PgnMoveNode[]>(() => {
    const root = this.studyPgnTree();
    if (!root) return [];
    const line: PgnMoveNode[] = [root];
    let node = root.children[0];
    while (node) {
      line.push(node);
      node = node.children[0];
    }
    return line;
  });
  readonly studyCoachDisabledReason = computed(() => {
    if (!this.isPuzzleMode() || !this.isStudyMode()) return '';
    if (this.woodpeckerSession() !== null) {
      return this.i18n.t('ws.study.coachDisabledWp');
    }
    if (this.arePuzzlePiecesHidden()) {
      return this.i18n.t('ws.study.coachDisabledHidden');
    }
    return '';
  });
  readonly isStudyCoachAllowed = computed(
    () =>
      this.isAnalysisContext()
        ? this.coachOpen()
        : this.isStudyMode() && !this.arePuzzlePiecesHidden() && this.woodpeckerSession() === null,
  );
  readonly studyWoodpeckerStatsNote = computed(() =>
    this.isPuzzleMode() && this.isStudyMode() && this.woodpeckerSession() !== null
      ? this.i18n.t('ws.study.wpStatsNote')
      : '',
  );
  readonly parsedPgnComment = computed(() => parsePgnComment(this.currentPgnComment()));
  readonly currentPgnCommentText = computed(() => this.parsedPgnComment().text);
  readonly studyCurrentNagSymbol = computed(() => {
    if (!this.isPuzzleMode() || !this.isStudyMode()) return '';
    return formatNags(this.studyMainlineNodes()[this.moveCursor()]?.nags);
  });
  readonly studyCommentTokens = computed<CommentToken[]>(() => {
    if (!this.isStudyMode()) return [];
    const text = this.currentPgnCommentText();
    if (!text) return [];
    return tokenizeCommentReferences(text, this.currentFen());
  });
  readonly studyVariationChips = computed<StudyVariationChip[]>(() => {
    if (!this.isPuzzleMode() || !this.isStudyMode()) return [];
    return collectStudyVariationChips(this.studyMainlineNodes(), this.moveCursor());
  });
  readonly studyProgressiveHint = computed<ProgressiveHint | null>(() => {
    const level = this.studyHintLevel();
    if (level === 0 || !this.isStudyCoachAllowed() || !this.isPuzzleActive()) {
      return null;
    }
    const cursor = this.moveCursor();
    const expectedUci = this.moveHistory()[cursor] ?? '';
    if (!expectedUci) return null;
    const nextCommentRaw = this.studyMainlineNodes()[cursor + 1]?.comment;
    return buildProgressiveHint({
      fen: this.currentFen(),
      expectedUci,
      level,
      themes: this.studyThemes(),
      commentText: parsePgnComment(nextCommentRaw).text,
    });
  });
  readonly boardDisplayFen = computed(() => {
    const preview = this.studyVariationPreview();
    return preview?.frames[preview.stepIndex]?.fen ?? this.currentFen();
  });
  readonly boardDisplayLastMove = computed<[Key, Key] | null>(() => {
    const preview = this.studyVariationPreview();
    if (preview) {
      return preview.frames[preview.stepIndex]?.lastMove ?? null;
    }
    return this.boardLastMove();
  });
  readonly studyCommentStage = computed<StudyCommentStage>(() => {
    if (!this.currentPgnCommentText()) return 'none';
    const cursor = this.moveCursor();
    if (cursor === 0) return 'context';
    const total = this.moveHistory().length;
    if (total > 0 && cursor >= total) return 'conclusion';
    return 'explanation';
  });
  readonly studyCoachAnalysis = computed<{ shapes: BoardShape[]; summary: string }>(() => {
    if (!this.isStudyCoachAllowed()) {
      return { shapes: [], summary: '' };
    }
    const orientation = this.boardOrientation();
    const isAnalysis = this.isAnalysisContext();
    const tool = this.activeCoachTool();
    return analyzeCoachLocal({
      fen: this.currentFen(),
      orientation,
      showVulnerable: isAnalysis ? tool === 'vulnerable' : this.studyShowVulnerable(),
      showInactive: isAnalysis ? tool === 'inactive' : this.studyShowInactive(),
      showKingZone: isAnalysis ? tool === 'kingZone' : this.studyShowKingZone(),
      targetKing: isAnalysis ? this.effectiveCoachKingTarget() : orientation === 'white' ? 'black' : 'white',
      showPieceFocus: isAnalysis ? tool === 'pieceFocus' : this.studyShowPieceFocus(),
      selectedSquare: this.studySelectedSquare(),
      showStructure: isAnalysis && tool === 'structure',
      showAssistedPrompt: isAnalysis && tool === 'assisted',
      t: (key, params) => this.i18n.t(key, params),
    });
  });
  readonly studyBoardShapes = computed<BoardShape[]>(() => {
    const preview = this.studyVariationPreview();
    if (preview) {
      return preview.frames[preview.stepIndex]?.shapes ?? [];
    }
    if (this.arePuzzlePiecesHidden()) {
      return [];
    }
    const commentShapes = this.showCurrentPgnComment() && !this.activeCoachTool() ? this.parsedPgnComment().shapes : [];
    const hintShapes = this.studyProgressiveHint()?.shapes ?? [];
    const mistakeShapes = this.studyAuthorMistake()?.shapes ?? [];
    return [
      ...commentShapes,
      ...this.studyCoachAnalysis().shapes,
      ...this.assistedShapes(),
      ...mistakeShapes,
      ...hintShapes,
      ...this.studyThreatShapes(),
      ...this.studyHoverShapes(),
    ];
  });

  private readonly library = inject(LibraryService);
  private readonly onboarding = inject(OnboardingService);
  readonly libraryItems = this.library.items;
  readonly famousTacticsItems = this.library.famous;
  readonly isLibraryLoading = this.library.isLoading;
  readonly isLibraryUploadInProgress = signal(false);
  readonly libraryUploadResults = signal<LibraryUploadResult[]>([]);
  readonly libraryOpenedItemId = signal<string | null>(null);
  libraryTab: LibraryViewTab = 'pgn';
  readonly currentLibraryGameTitle = signal('');
  readonly libraryGameDetails = signal<[string, string][] | null>(null);
  readonly isLibraryGamePickerOpen = signal(false);
  readonly isWorkspaceOverlayOpen = computed(() => this.isLibraryGamePickerOpen() || this.libraryGameDetails() !== null);
  readonly libraryGameFilter = signal('');
  readonly woodpeckerSession = signal<WoodpeckerSession | null>(null);
  readonly positionBookmarks = this.library.bookmarks;
  readonly puzzlePlayerColorByGameId = signal<Record<string, PuzzlePlayerColor>>({});
  readonly activeBatchConfig = signal<PuzzleBatchConfig | null>(null);
  readonly batchQueue = signal<number[]>([]);
  readonly batchCursor = signal<number>(0);
  readonly batchCycle = signal<number>(1);
  readonly batchHasMistake = signal<boolean>(false);

  readonly activeOnboardingHint = computed<WorkspaceOnboardingHint | null>(() => {
    if (this.isWorkspaceOverlayOpen() || this.onboarding.tourActive() || this.onboarding.showWelcomeModal()) {
      return null;
    }

    if (this.activeView() === 'library') {
      if (
        this.libraryOpenedItemId() &&
        this.onboarding.hasMilestone('pgn-imported') &&
        this.onboarding.hasMilestone('collection-opened') &&
        this.onboarding.canShowHint('import-next')
      ) {
        return WORKSPACE_ONBOARDING_HINTS['import-next'];
      }
      if (this.onboarding.hasMilestone('first-puzzle-solved') && this.onboarding.canShowHint('first-puzzle-next')) {
        return WORKSPACE_ONBOARDING_HINTS['first-puzzle-next'];
      }
    }

    if (
      this.activeView() === 'analysis' &&
      !this.isPuzzleMode() &&
      this.onboarding.hasMilestone('analysis-visited') &&
      this.onboarding.canShowHint('analysis-bookmarks')
    ) {
      return WORKSPACE_ONBOARDING_HINTS['analysis-bookmarks'];
    }

    return null;
  });


  private readonly chess = new Chess();
  private historyInitialFen = ChessWorkspaceComponent.STARTING_FEN;
  private puzzleAutoMoveTimer: ReturnType<typeof setTimeout> | null = null;
  private puzzleAutoNextGameTimer: ReturnType<typeof setTimeout> | null = null;
  private blindfoldTimer: ReturnType<typeof setInterval> | null = null;
  private blindfoldRevealUsed = false;
  private boardResizeObserver: ResizeObserver | null = null;
  private currentLibrarySelection: LibraryGameSelection | null = null;
  private currentWoodpeckerSessionKey: string | null = null;
  private woodpeckerSessionsByKey: Record<string, WoodpeckerSession> = {};
  private puzzleAttemptStartedAt: number | null = null;
  private refutationStartedAt: number | null = null;
  private clockBeforeRefutation: number | null = null;
  private tourPausedAt: number | null = null;
  private clockBeforeTour: number | null = null;
  pauseForRefutation(open: boolean) {
    if (open) {
      this.refutationStartedAt = Date.now();
      this.clockBeforeRefutation = this.puzzleClockStartedAt();
      this.stopPuzzleClock();
    } else if (this.refutationStartedAt !== null) {
      const elapsed = Date.now() - this.refutationStartedAt;
      if (this.clockBeforeRefutation !== null) this.puzzleClockStartedAt.set(this.clockBeforeRefutation + elapsed);
      if (this.puzzleAttemptStartedAt !== null) this.puzzleAttemptStartedAt += elapsed;
      this.refutationStartedAt = null;
    }
  }
  private pauseForTour(active: boolean) {
    if (active) {
      if (this.tourPausedAt !== null || !this.isPuzzleMode()) return;
      this.tourPausedAt = Date.now();
      this.clockBeforeTour = this.puzzleClockStartedAt();
      this.stopPuzzleClock();
    } else if (this.tourPausedAt !== null) {
      const elapsed = Date.now() - this.tourPausedAt;
      if (this.clockBeforeTour !== null) this.puzzleClockStartedAt.set(this.clockBeforeTour + elapsed);
      if (this.puzzleAttemptStartedAt !== null) this.puzzleAttemptStartedAt += elapsed;
      this.tourPausedAt = null;
      this.clockBeforeTour = null;
    }
  }
  private readonly puzzleClockStartedAt = signal<number | null>(null);
  private puzzleReturnUrl = '/library';
  private libraryPickerTriggerElement: HTMLElement | null = null;
  private touchStartX: number | null = null;
  private touchStartY: number | null = null;
  private touchStartedOnBoard = false;
  private routeParamsSubscription: Subscription | null = null;
  private routeQueryParamsSubscription: Subscription | null = null;
  private toastTimer: ReturnType<typeof setTimeout> | null = null;
  private isLibraryReady = false;
  private librarySessionInfoCache: {
    items: PgnLibraryItem[];
    famousItems: PgnLibraryItem[];
    sessions: Record<string, WoodpeckerSession>;
    value: Record<string, LibraryWoodpeckerSessionInfo>;
  } | null = null;

  private readonly normalProgress = inject(NormalPuzzleProgressService);
  private readonly puzzleOptions = inject(LibraryPuzzleOptionsService);
  private readonly shell = inject(ShellLayoutService);
  private readonly haptics = inject(HapticsService);
  private readonly sound = inject(SoundService);
  private readonly rushReview = inject(PuzzleRushReviewService);

  @ViewChild('boardHostRef', { read: ElementRef })
  private boardHostRef?: ElementRef<HTMLElement>;

  readonly settings;

  constructor(
    private readonly stockfish: StockfishService,
    private readonly settingsService: SettingsService,
    private readonly woodpeckerAnalytics: WoodpeckerAnalyticsService,
    private readonly router: Router,
    private readonly route: ActivatedRoute,
  ) {
    this.settings = this.settingsService.settings;

    effect(onCleanup => {
      if (this.activeView() !== 'library') return;
      this.daily.refresh();
      const timer = setInterval(() => this.daily.refresh(), 60_000);
      onCleanup(() => clearInterval(timer));
    });

    effect(() => {
      const hidden = this.libraryOpenedItemId() !== null || (this.activeView() === 'analysis' && this.isPuzzleMode());
      this.shell.tabBarVisible.set(!hidden);
    });

    effect((onCleanup) => {
      const startedAt = this.puzzleClockStartedAt();
      if (startedAt === null || !this.isPuzzleMode()) {
        return;
      }

      const timer = setInterval(() => this.updatePuzzleClock(startedAt), 1000);
      onCleanup(() => clearInterval(timer));
    });

    effect(() => {
      const text = this.sharedPgn.pending();
      if (text === null || this.activeView() !== 'analysis') return;
      untracked(() => {
        this.sharedPgn.pending.set(null);
        this.openSharedPgn(text);
      });
    });

    effect(() => {
      this.pauseForTour(this.onboarding.tourActive());
    });
  }

  ngOnInit(): void {
    void this.initializeLibrary();

    this.loadPuzzlePlayerColors();
    this.loadWoodpeckerSessions();
    this.routeParamsSubscription = this.route.paramMap.subscribe((params) => {
      this.syncViewFromRoute(params.get('view'));
    });
    this.syncGameState();
    this.stockfish.setListener((event) => this.handleEngineEvent(event));
    if (this.activeView() === 'analysis') this.stockfish.init();
    this.routeQueryParamsSubscription = this.route.queryParamMap.subscribe((params) => {
      const review = params.get('rushReview') === '1' ? this.rushReview.analysis : null;
      this.isRushReview.set(review !== null);
      if (review) {
        if (review.pgn) {
          this.applyPgn(review.pgn, true);
        } else {
          this.applyFen(review.fen);
        }
      }
      this.syncOpenedLibraryItemFromQuery(params.get('libraryItem'));
      this.tryResumeWoodpeckerFromQuery(
        params.get('resumeWoodpecker'),
        params.get('pgnId'),
        params.get('puzzleIndex'),
      );
      this.tryHandleOnboardingQuery(
        params.get('onboardingTour'),
        params.get('onboardingStarter'),
      );
    });
    if (history.state?.trainingPgn) this.applyPgn(history.state.trainingPgn);
    else if (history.state?.trainingFen) this.applyFen(history.state.trainingFen);
    const notice = this.route.snapshot.queryParamMap.get('data');
    if (notice === 'restored' || notice === 'cleared') {
      this.showToast(this.i18n.t(notice === 'restored' ? 'ws.toast.backupRestored' : 'ws.toast.dataCleared'), 'success');
      void this.router.navigate([], {queryParams: {}, replaceUrl:true});
    }
    if (this.activeView() === 'analysis' && !this.isRushReview()) {
      this.analyzePosition();
    }
  }

  ngAfterViewInit(): void {
    this.observeBoardSize();
  }

  ngOnDestroy(): void {
    this.routeParamsSubscription?.unsubscribe();
    this.routeParamsSubscription = null;
    this.routeQueryParamsSubscription?.unsubscribe();
    this.routeQueryParamsSubscription = null;
    this.clearPuzzleAutoMoveTimer();
    this.clearPuzzleAutoNextGameTimer();
    this.clearBlindfoldTimer();
    if (this.boardResizeObserver) {
      this.boardResizeObserver.disconnect();
      this.boardResizeObserver = null;
    }
    this.clearToast();
    this.onboarding.cancelTour();
    this.shell.tabBarVisible.set(true);
    this.threatGeneration += 1;
    this.assistedGeneration += 1;
    this.evalGuessGeneration += 1;
    this.stockfish.destroy();
  }

  setActiveView(view: AppView): void {
    if (this.activeView() === view) {
      this.applyViewState(view);
      return;
    }

    void this.router.navigate(['/', view]);
  }

  returnToRush(): void {
    void this.router.navigate(['/rush']);
  }

  onDrawerKeydown(event: KeyboardEvent, drawer: HTMLElement): void {
    if (event.key !== 'Tab') {
      return;
    }

    const focusable = Array.from(
      drawer.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])'),
    );
    const first = focusable[0];
    const last = focusable.at(-1);
    if (!first || !last) {
      return;
    }

    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  currentViewTitle(): string {
    switch (this.activeView()) {
      case 'analysis':
        return this.i18n.t('nav.analysis');
      case 'library':
        return this.i18n.t('nav.library');
      case 'settings':
        return this.i18n.t('nav.settings');
      default:
        return this.i18n.t('nav.analysis');
    }
  }

  private showToast(message: string, tone: 'success' | 'info' | 'error' = 'info'): void {
    if (this.toastTimer) {
      clearTimeout(this.toastTimer);
      this.toastTimer = null;
    }

    this.toastTone.set(tone);
    this.toastMessage.set(message);
    this.toastTimer = setTimeout(() => {
      this.toastMessage.set('');
      this.toastTimer = null;
    }, tone === 'error' ? 4800 : 3600);
  }

  clearToast(): void {
    if (this.toastTimer) {
      clearTimeout(this.toastTimer);
      this.toastTimer = null;
    }

    this.toastMessage.set('');
  }

  dismissOnboardingHint(hint: WorkspaceOnboardingHint): void {
    this.onboarding.markHintSeen(hint.id);
  }

  onOnboardingHintAction(hint: WorkspaceOnboardingHint): void {
    this.onboarding.markHintSeen(hint.id);
    if (hint.action === 'open-rush') {
      this.openRush();
    }
  }

  private tryResumeWoodpeckerFromQuery(
    resumeWoodpecker: string | null,
    pgnId: string | null,
    rawPuzzleIndex: string | null,
  ): void {
    if (resumeWoodpecker !== '1' || !pgnId || !this.isLibraryReady) {
      return;
    }

    const item = this.findLibraryItemById(pgnId);
    if (!item || item.games.length === 0) {
      this.fenFeedback.set(this.i18n.t('ws.game.resumeNotFound'));
      return;
    }

    const parsedIndex = Number(rawPuzzleIndex ?? 0);
    const targetIndex = this.clamp(
      Number.isFinite(parsedIndex) ? Math.trunc(parsedIndex) : 0,
      0,
      Math.max(0, item.games.length - 1),
    );
    const targetGame = item.games[targetIndex] ?? item.games[0];
    if (!targetGame) {
      return;
    }

    this.puzzleOptions.update(item.id, { woodpecker: true });
    this.selectLibraryGame(item, targetGame, targetIndex, {
      mode: 'puzzle',
      woodpeckerEnabled: true,
      autoAdvanceOnSuccess: true,
    });
    this.puzzleReturnUrl = this.router.serializeUrl(this.router.createUrlTree(['/woodpecker-dashboard', pgnId]));

    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: {
        resumeWoodpecker: null,
        pgnId: null,
        puzzleIndex: null,
      },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  private tryHandleOnboardingQuery(onboardingTour: string | null, onboardingStarter: string | null): void {
    const startTour = onboardingTour === '1';
    const startSample = onboardingStarter === '1';
    if ((!startTour && !startSample) || !this.isLibraryReady) {
      return;
    }

    const sample =
      this.famousTacticsItems().find((item) => item.id.endsWith('finali-vol-1.pgn') && item.games.length > 0) ??
      this.famousTacticsItems().find((item) => item.mode === 'puzzle' && item.games.length > 0);

    if (sample && (!this.isPuzzleMode() || startSample)) {
      this.onboarding.completeMilestone('starter-launched');
      this.puzzleOptions.update(sample.id, {
        woodpecker: false,
        autoFirstMove: false,
        autoAdvance: true,
        autoRotate: true,
        batchEnabled: false,
        blindfold: false,
      });
      this.selectLibraryGame({ ...sample, mode: 'puzzle' }, sample.games[0], 0, {
        mode: 'puzzle',
        woodpeckerEnabled: false,
        autoAdvanceOnSuccess: true,
        autoRotateBoardOnTurn: true,
      });
      this.puzzleReturnUrl = '/library';
    }

    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: {
        onboardingTour: null,
        onboardingStarter: null,
      },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });

    if (startTour && !this.onboarding.tourActive()) {
      this.onboarding.activatePuzzleTour();
    }
  }

  topBarEngineStatus(): string {
    if (this.isEngineHidden()) {
      // return `Engine OFF · d${this.depth()} · Puzzle`;
      // return `Engine OFF · Puzzle`;
      return this.i18n.t('ws.puzzle.title');
    }

    if (this.isEvalGuessSpoilersHidden()) {
      return this.i18n.t('evalGuess.topStatus');
    }

    if (this.isAnalyzing()) {
      // return `Engine ON · d${this.depth()} · Analisi`;
      return this.i18n.t('ws.engine.active');
    }

    return this.i18n.t('ws.engine.depth', { depth: this.depth() });
  }

  puzzleHeaderTitle(): string {
    const location = this.getCurrentLibraryGameLocation();
    return location
      ? this.i18n.t('ws.puzzle.headerTitle', { current: location.gameIndex + 1, total: location.item.games.length })
      : this.i18n.t('ws.puzzle.title');
  }

  puzzleClockLabel(): string {
    const seconds = this.puzzleElapsedSeconds();
    return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
  }

  readonly paused = signal(false);
  readonly recap = signal('');
  readonly mistakes = signal<number[]>([]);
  readonly sessionSolved = signal(0);
  readonly sessionErrors = signal(0);

  private markForRetry(index?: number) {
    if (index !== undefined && !this.mistakes().includes(index)) this.mistakes.update(list => [...list, index]);
  }

  retryMistake() {
    const location = this.getCurrentLibraryGameLocation();
    const [index, ...others] = this.mistakes();
    if (!location?.item.games[index]) return;
    this.mistakes.set(others);
    this.recap.set('');
    this.selectLibraryGame(location.item, location.item.games[index], index, {autoAdvanceOnSuccess:false});
  }

  pausePractice() {
    if (!this.isPuzzleActive() || this.isPuzzleAutoPlaying() || this.refutationStartedAt !== null || this.recap()) return;
    this.pauseForRefutation(true);
    this.paused.set(true);
  }

  resumePractice() {
    if (!this.paused()) return;
    this.pauseForRefutation(false);
    this.paused.set(false);
  }

  @HostListener('document:visibilitychange')
  onVisibilityChange() {
    if (document.hidden) {
      this.pausePractice();
      if (!this.isPuzzleMode()) this.stopEngine();
    } else if (this.activeView() === 'analysis' && !this.isPuzzleMode() && !this.guessGame() && !this.guessEvalGame()) {
      this.analyzePosition();
    }
  }

  analyzePuzzle() {
    this.recap.set('');
    this.clearPuzzleAutoNextGameTimer();
    this.isPuzzleAutoPlaying.set(false);
    this.isPuzzleSurrendered.set(true);
    this.rebuildPositionFromHistory(0);
    this.analyzePosition();
  }

  closePuzzleSession(): void {
    this.resumePractice();
    this.recap.set('');
    if (!this.isPuzzleMode()) {
      return;
    }

    const returnUrl = this.puzzleReturnUrl;
    this.resetBoard();
    void this.router.navigateByUrl(returnUrl, { replaceUrl: true });
  }

  onContentTouchStart(event: TouchEvent): void {
    if (!this.canHandleLibrarySwipe()) {
      return;
    }

    const touch = event.touches[0];
    if (!touch) {
      return;
    }

    this.touchStartX = touch.clientX;
    this.touchStartY = touch.clientY;
    this.touchStartedOnBoard = Boolean((event.target as HTMLElement | null)?.closest('.board'));
  }

  onContentTouchEnd(event: TouchEvent): void {
    if (!this.canHandleLibrarySwipe()) {
      this.resetTouchState();
      return;
    }

    if (this.touchStartedOnBoard) {
      this.resetTouchState();
      return;
    }

    const touch = event.changedTouches[0];
    if (!touch || this.touchStartX === null || this.touchStartY === null) {
      this.resetTouchState();
      return;
    }

    const deltaX = touch.clientX - this.touchStartX;
    const deltaY = touch.clientY - this.touchStartY;
    const absX = Math.abs(deltaX);
    const absY = Math.abs(deltaY);

    if (absX < 64 || absY > absX * 0.7) {
      this.resetTouchState();
      return;
    }

    if (deltaX < 0) {
      this.openLibraryGamePicker();
      this.resetTouchState();
      return;
    }

    this.resetTouchState();
  }

  onContentTouchCancel(): void {
    this.resetTouchState();
  }

  @HostListener('window:keydown', ['$event'])
  onWindowKeyDown(event: KeyboardEvent): void {
    if (this.refutationStartedAt !== null || this.guessGame() || this.guessEvalGame() || this.libraryGameDetails() !== null) {
      return;
    }

    if (this.studyVariationPreview() && isPlainKeyEvent(event)) {
      if (event.key === 'Escape') {
        event.preventDefault();
        this.closeStudyVariation();
        return;
      }
      if (event.key === 'ArrowLeft') {
        event.preventDefault();
        this.stepStudyVariation(-1);
        return;
      }
      if (event.key === 'ArrowRight') {
        event.preventDefault();
        this.stepStudyVariation(1);
        return;
      }
    }

    if (event.key === 'Escape' && !event.defaultPrevented) {
      if (this.isLibraryGamePickerOpen()) {
        event.preventDefault();
        this.closeLibraryGamePicker();
        return;
      }
      if (this.activeView() === 'analysis' && this.isPuzzleMode()) {
        event.preventDefault();
        this.closePuzzleSession();
        return;
      }
    }

    if (this.activeView() !== 'analysis' || this.isPuzzleActive() || !isPlainKeyEvent(event)) {
      return;
    }

    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      this.previousMove();
      return;
    }

    if (event.key === 'ArrowRight') {
      event.preventDefault();
      this.nextMove();
      return;
    }

    if (event.key === 'Home') {
      event.preventDefault();
      this.firstMove();
      return;
    }

    if (event.key === 'End') {
      event.preventDefault();
      this.lastMove();
      return;
    }

    if (event.key === 'f' || event.key === 'F') {
      event.preventDefault();
      this.rotateBoard();
      return;
    }

    if (event.key === ' ' && !this.isEngineHidden()) {
      const target = event.target as HTMLElement | null;
      if (target?.closest('button, a, [role="button"]')) {
        return;
      }
      event.preventDefault();
      if (this.isAnalyzing()) {
        this.stopEngine();
        this.isAnalyzing.set(false);
      } else {
        this.analyzePosition();
      }
    }
  }

  onLibraryGameFilterInput(event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    this.libraryGameFilter.set(value);
  }

  closeLibraryGamePicker(restoreFocus = true): void {
    this.isLibraryGamePickerOpen.set(false);
    this.libraryGameFilter.set('');
    if (restoreFocus) {
      const trigger = this.libraryPickerTriggerElement;
      this.libraryPickerTriggerElement = null;
      setTimeout(() => trigger?.focus());
    }
  }

  libraryGamePickerEntries(): LibraryGameListEntry[] {
    const location = this.getCurrentLibraryGameLocation();
    if (!location) {
      return [];
    }

    const query = this.libraryGameFilter().trim().toLowerCase();
    return location.item.games
      .map((game, index) => ({
        id: game.id,
        index,
        title: this.formatLibraryGameTitle(game, index),
      }))
      .filter((entry) => !query || entry.title.toLowerCase().includes(query));
  }

  currentLibraryItemName(): string {
    const location = this.getCurrentLibraryGameLocation();
    return location?.item.name ?? '';
  }

  isCurrentLibraryGame(gameId: string): boolean {
    return this.currentLibrarySelection?.gameId === gameId;
  }

  selectLibraryGameFromPicker(gameId: string): void {
    if (this.isPuzzleAutoPlaying()) {
      return;
    }

    const location = this.getCurrentLibraryGameLocation();
    if (!location) {
      return;
    }

    const targetIndex = location.item.games.findIndex((game) => game.id === gameId);
    const targetGame = targetIndex >= 0 ? location.item.games[targetIndex] : null;
    if (!targetGame) {
      return;
    }

    this.selectLibraryGame(location.item, targetGame, targetIndex);
    this.closeLibraryGamePicker();
  }

  async onLibraryFilesSelected(files: FileList | null): Promise<void> {
    if (!files || files.length === 0 || this.isLibraryUploadInProgress()) {
      return;
    }

    this.isLibraryUploadInProgress.set(true);
    this.libraryUploadResults.set([]);
    try {
      const results: LibraryUploadResult[] = [];
      for (const file of Array.from(files)) {
        try {
          if (!file.name.toLowerCase().endsWith('.pgn')) throw Error(this.i18n.t('ws.import.badFormat'));
          const pgn = await file.text();
          if (!pgn.trim()) throw Error(this.i18n.t('ws.import.emptyFile'));
          const item = await this.library.importPgn(file.name, pgn, 'view');
          results.push({fileName:file.name, status:'success', message:this.i18n.t(item.games.length === 1 ? 'ws.import.importedOne' : 'ws.import.importedMany', { count: item.games.length }) + this.skippedGames(item.skipped)});
        } catch (error) {
          results.push({fileName:file.name, status:'error', message:error instanceof Error ? error.message : this.i18n.t('ws.import.failed')});
        }
      }
      this.libraryUploadResults.set(results);
      const imported = results.filter(r => r.status === 'success').length;
      if (imported > 0) {
        this.onboarding.completeMilestone('pgn-imported');
      }
      this.showToast(this.i18n.t('ws.import.summary', { imported, total: results.length }), imported === results.length ? 'success' : 'error');
    } finally {
      this.isLibraryUploadInProgress.set(false);
    }
  }

  private skippedGames(rows: number[]): string {
    return rows.length
      ? this.i18n.t('ws.import.skippedGames', {
          count: rows.length,
          numbers: rows.slice(0, 10).join(', ') + (rows.length > 10 ? '…' : ''),
        })
      : '';
  }

  onLibraryModeChanged(change: LibraryModeChange): void {
    void this.library.updateMode(change.id, change.mode).catch(() => this.showToast(this.i18n.t('ws.toast.saveMode'), 'error'));
  }

  onLibraryPuzzlePlayerColorChanged(change: LibraryPuzzlePlayerColorChange): void {
    this.puzzlePlayerColorByGameId.update((colors) => {
      const next = { ...colors };
      if (change.color === 'auto') {
        delete next[change.gameId];
      } else {
        next[change.gameId] = change.color;
      }
      return next;
    });
    this.persistPuzzlePlayerColors();
  }

  onLibraryItemRemoved(itemId: string): void {
    this.normalProgress.remove(itemId);
    const removingCurrentSelection = this.currentLibrarySelection?.itemId === itemId;
    const removingOpenedItem = this.libraryOpenedItemId() === itemId;
    const removedGameIds = new Set(this.findLibraryItemById(itemId)?.games.map((game) => game.id) ?? []);
    this.library.deleteItem(itemId).catch(() => this.showToast(this.i18n.t('ws.toast.removePgn'), 'error'));
    if (removedGameIds.size > 0) {
      this.puzzlePlayerColorByGameId.update((colors) =>
        Object.fromEntries(Object.entries(colors).filter(([gameId]) => !removedGameIds.has(gameId))),
      );
      this.persistPuzzlePlayerColors();
    }

    if (removingOpenedItem) {
      this.libraryOpenedItemId.set(null);
      void this.router.navigate([], {
        relativeTo: this.route,
        queryParams: { libraryItem: null },
        queryParamsHandling: 'merge',
        replaceUrl: true,
      });
    }

    if (removingCurrentSelection) {
      this.resetBoard();
    }
  }

  onLibraryOpenRequested(itemId: string): void {
    if (!this.findLibraryItemById(itemId)) {
      return;
    }

    if (this.libraryItems().some((item) => item.id === itemId)) {
      this.onboarding.completeMilestone('collection-opened');
    }
    this.libraryOpenedItemId.set(itemId);

    void this.router.navigate(['/library'], {
      queryParams: { libraryItem: itemId },
      queryParamsHandling: 'merge',
    });
  }

  onLibraryCloseRequested(): void {
    this.libraryOpenedItemId.set(null);

    void this.router.navigate(['/library'], {
      queryParams: { libraryItem: null },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  onLibraryDashboardRequested(itemId: string): void {
    void this.router.navigate(['/woodpecker-dashboard', itemId]);
  }

  onLibraryResumeRequested(request: LibraryResumeRequest): void {
    const item = this.findLibraryItemById(request.itemId);
    if (!item || item.games.length === 0) {
      return;
    }

    const puzzleIndex = this.clamp(request.puzzleIndex, 0, Math.max(0, item.games.length - 1));
    const game = item.games[puzzleIndex];
    if (!game) return;

    this.selectLibraryGame(item, game, puzzleIndex, {
      mode: 'puzzle',
      autoPlayFirstMove: request.autoPlayFirstMove,
      autoAdvanceOnSuccess: request.autoAdvanceOnSuccess,
      autoRotateBoardOnTurn: request.autoRotateBoardOnTurn,
      woodpeckerEnabled: request.woodpeckerEnabled,
      studyModeEnabled: request.studyModeEnabled,
      blindfoldEnabled: request.blindfoldEnabled,
      blindfoldObservationSeconds: request.blindfoldObservationSeconds,
      blindfoldShowAfterAutoMove: request.blindfoldShowAfterAutoMove,
      batchConfig: request.batchConfig,
    });
  }

  onLibraryWoodpeckerSessionDeleteRequested(itemId: string): void {
    const item = this.findLibraryItemById(itemId);
    if (!item) {
      return;
    }

    const legacyKey = this.getWoodpeckerSessionKey(item);
    const directKey = item.id;
    const nextSessions = { ...this.woodpeckerSessionsByKey };
    delete nextSessions[legacyKey];
    delete nextSessions[directKey];
    this.woodpeckerSessionsByKey = nextSessions;

    if (this.currentWoodpeckerSessionKey === legacyKey || this.currentWoodpeckerSessionKey === directKey) {
      this.currentWoodpeckerSessionKey = null;
      this.woodpeckerSession.set(null);
      this.syncWoodpeckerSessionForSelection();
    }

    this.persistWoodpeckerSessions();
  }

  onLibraryWoodpeckerTargetDaysChanged(change: LibraryWoodpeckerTargetDaysChange): void {
    const targetDays = Math.max(1, Math.trunc(change.targetDays));
    this.libraryItems.update((items) =>
      items.map((item) => (item.id === change.itemId ? { ...item, woodpeckerInitialTargetDays: targetDays } : item)),
    );
    void this.persistLibraryItemById(change.itemId);

    const item = this.findLibraryItemById(change.itemId);
    if (!item) {
      return;
    }

    const legacyKey = this.getWoodpeckerSessionKey(item);
    const directKey = item.id;
    let didUpdateAnySession = false;
    const nextSessions = { ...this.woodpeckerSessionsByKey };

    for (const key of [legacyKey, directKey]) {
      const session = nextSessions[key];
      if (!session) {
        continue;
      }

      nextSessions[key] = {
        ...session,
        targetDays,
      };
      didUpdateAnySession = true;
    }

    if (didUpdateAnySession) {
      this.woodpeckerSessionsByKey = nextSessions;
      this.persistWoodpeckerSessions();
    }

    if (this.currentLibrarySelection?.itemId !== change.itemId || !this.isWoodpeckerEnabledForCurrentSelection()) {
      return;
    }

    const session = this.woodpeckerSession();
    if (!session) {
      return;
    }

    this.updateWoodpeckerSession({
      ...session,
      targetDays,
    });
  }

  /**
   * Memoized on the library items and sessions references, so the (OnPush) library panel gets a
   * stable input and PGNs aren't re-hashed on every change detection.
   */
  libraryWoodpeckerSessionInfoByItemId(): Record<string, LibraryWoodpeckerSessionInfo> {
    const items = this.libraryItems();
    const famousItems = this.famousTacticsItems();
    const sessions = this.woodpeckerSessionsByKey;
    const cached = this.librarySessionInfoCache;
    if (cached && cached.items === items && cached.famousItems === famousItems && cached.sessions === sessions) {
      return cached.value;
    }

    const value: Record<string, LibraryWoodpeckerSessionInfo> = {};
    for (const item of [...items, ...famousItems]) {
      const session = this.getWoodpeckerSessionForItem(item);
      value[item.id] = {
        hasSession: session !== null,
        cycle: session?.cycle,
        solvedCount: session?.solvedIndexes.length ?? 0,
        resumePuzzleIndex: this.resumePuzzleIndexFromSession(session),
        puzzleStatuses: this.woodpeckerAnalytics.getPuzzleStatuses(session),
      };
    }

    this.librarySessionInfoCache = { items, famousItems, sessions, value };
    return value;
  }

  onLibraryGameSelected(selection: LibraryGameSelection): void {
    if (selection.mode === 'puzzle' && !selection.fullUciHistory.length) {
      this.showToast(this.i18n.t('ws.toast.noSolutionPuzzle'), 'error');
      return;
    }
    this.guessGame.set(null);
    this.guessEvalGame.set(null);
    this.mistake.set(null);
    try {
      this.chess.load(selection.initialFen);
    } catch {
      return;
    }

    this.historyInitialFen = selection.initialFen;
    this.boardLastMove.set(null);
    const fullHistory = [...selection.fullUciHistory];
    const playerColor = this.puzzlePlayerColorByGameId()[selection.gameId] ?? 'auto';
    const initialSideToMove = this.chess.turn() === 'w' ? 'white' : 'black';
    const autoPlayFirstMove = fullHistory.length > 1 && (playerColor === 'auto' ? selection.autoPlayFirstMove : initialSideToMove !== playerColor);
    this.clearPuzzleAutoMoveTimer();
    this.clearPuzzleAutoNextGameTimer();
    this.clearBlindfoldTimer();
    this.isPuzzleAutoPlaying.set(false);
    this.recap.set('');
    if (!this.isPuzzleMode() || this.currentLibrarySelection?.itemId !== selection.itemId) {
      this.sessionSolved.set(0);
      this.sessionErrors.set(0);
      this.mistakes.set([]);
    }
    const previousSelection = this.currentLibrarySelection;
    this.currentLibrarySelection = selection;
    if (selection.mode === 'puzzle') {
      try { localStorage.setItem('puzzle-droid-last-item', JSON.stringify(selection.itemId)); } catch { /* Optional shortcut. */ }
    }
    this.importedPgn = '';
    if (selection.mode === 'puzzle' && !selection.woodpeckerEnabled &&
        !this.normalProgress.open(selection.itemId, selection.gameId)) {
      this.showToast(this.i18n.t('ws.toast.saveProgress'), 'error');
    }
    this.currentLibraryGameTitle.set(selection.gameTitle);
    this.libraryGameDetails.set(null);
    this.syncWoodpeckerSessionForSelection();
    this.closeLibraryGamePicker();

    if (selection.mode === 'puzzle' && selection.batchConfig && selection.batchConfig.enabled) {
      const location = this.getCurrentLibraryGameLocation();
      const currentGameIndex = location?.gameIndex ?? selection.batchConfig.startIndex;
      const prevConfig = this.activeBatchConfig();
      const isSameBatch =
        previousSelection?.itemId === selection.itemId &&
        previousSelection.woodpeckerEnabled === selection.woodpeckerEnabled &&
        prevConfig !== null &&
        prevConfig.startIndex === selection.batchConfig.startIndex &&
        prevConfig.endIndex === selection.batchConfig.endIndex &&
        this.batchQueue().length === (selection.batchConfig.endIndex - selection.batchConfig.startIndex + 1);

      this.activeBatchConfig.set(selection.batchConfig);
      if (!isSameBatch) {
        const queue: number[] = [];
        for (let i = selection.batchConfig.startIndex; i <= selection.batchConfig.endIndex; i++) {
          queue.push(i);
        }
        this.batchQueue.set(queue);
        const idx = queue.indexOf(currentGameIndex);
        this.batchCursor.set(idx >= 0 ? idx : 0);
        this.batchCycle.set(1);
        this.batchHasMistake.set(false);
      } else {
        const idx = this.batchQueue().indexOf(currentGameIndex);
        if (idx >= 0) {
          this.batchCursor.set(idx);
        }
      }
    } else {
      this.activeBatchConfig.set(null);
      this.batchQueue.set([]);
      this.batchCursor.set(0);
      this.batchCycle.set(1);
      this.batchHasMistake.set(false);
    }

    if (selection.mode === 'puzzle') {
      // Return to the list. The file detail has its own sticky action and hides navigation.
      if (this.activeView() === 'library' || !this.isPuzzleMode()) {
        this.puzzleReturnUrl = '/library';
      }
      this.puzzleElapsedSeconds.set(0);
      this.puzzleClockStartedAt.set(Date.now());
      this.isPuzzleMode.set(true);
      this.isPuzzleSurrendered.set(false);
      this.isPuzzleAssisted.set(false);
      this.puzzleHintSquare.set(null);
      this.puzzleAutoRotateBoardOnTurn.set(selection.autoRotateBoardOnTurn);
      this.isStudyMode.set(Boolean(selection.studyModeEnabled));
      this.studyAwaitingContinue.set(false);
      this.studyPendingAutoMovePly.set(null);
      this.resetStudyTransientState();
      this.isBlindfoldMode.set(selection.blindfoldEnabled);
      this.arePuzzlePiecesHidden.set(false);
      this.blindfoldCountdown.set(0);
      this.blindfoldRevealUsed = false;
      if (playerColor !== 'auto') {
        this.boardOrientation.set(playerColor);
      } else if (selection.autoRotateBoardOnTurn) {
        this.boardOrientation.set(this.getPuzzleInitialOrientation(selection.initialFen, fullHistory, autoPlayFirstMove));
      }
      this.stockfish.stop();
      this.puzzleMessage.set(this.i18n.t('ws.puzzle.started'));
      this.puzzleAttemptStartedAt = null;
    } else {
      if (selection.autoRotateBoardOnTurn) {
        this.boardOrientation.set(initialSideToMove);
      }
      this.puzzleClockStartedAt.set(null);
      this.isPuzzleMode.set(false);
      this.isPuzzleSurrendered.set(false);
      this.isPuzzleAssisted.set(false);
      this.puzzleHintSquare.set(null);
      this.puzzleAutoRotateBoardOnTurn.set(false);
      this.isStudyMode.set(false);
      this.studyAwaitingContinue.set(false);
      this.studyPendingAutoMovePly.set(null);
      this.studyThemes.set([]);
      this.studyPgnTree.set(null);
      this.resetStudyTransientState();
      this.isBlindfoldMode.set(false);
      this.arePuzzlePiecesHidden.set(false);
      this.blindfoldCountdown.set(0);
      this.blindfoldRevealUsed = false;
      this.puzzleMessage.set('');
      this.puzzleAttemptStartedAt = null;
    }

    this.moveHistory.set([...fullHistory]);
    this.moveCursor.set(0);
    if (selection.mode === 'view') {
      const loc = this.getCurrentLibraryGameLocation();
      const rawBlock = loc ? pgnParser.splitPgnIntoGames(loc.item.pgn)[loc.gameIndex] : '';
      const tree = (rawBlock ? parseAnalysisTree(rawBlock) : null) ?? createAnalysisTree(selection.initialFen, fullHistory);
      this.setAnalysisTree(tree, tree.id, 0);
    } else {
      this.setAnalysisTree(createAnalysisTree(selection.initialFen, fullHistory), undefined, 0);
    }
    this.puzzleReplayLimit.set(selection.mode === 'puzzle' ? 0 : fullHistory.length);
    const currentLocation = this.getCurrentLibraryGameLocation();
    const currentGame = currentLocation ? currentLocation.item.games[currentLocation.gameIndex] : undefined;
    this.studyThemes.set(
      selection.mode === 'puzzle' && currentGame ? tacticalThemes(currentGame, currentGame.initialFen, currentGame.uciMoves[0]) : [],
    );
    if (selection.mode === 'puzzle') {
      this.loadStudyTreeForSelection(selection);
    }
    this.syncCurrentPgnComment();
    this.fenFeedback.set(this.i18n.t('ws.game.loadedFromLibrary'));
    this.pgnFeedback.set('');
    this.syncGameState();
    this.setActiveView('analysis');
    if (selection.guessGame) { this.stopEngine(); this.guessGame.set(selection.guessGame); return; }
    if (selection.guessEvalGame) { this.stopEngine(); this.guessEvalGame.set(selection.guessEvalGame); return; }
    this.analyzePosition();

    if (selection.mode === 'puzzle') {
      if (autoPlayFirstMove && fullHistory.length > 0) {
        this.schedulePuzzleAutoMove(0, `${this.puzzlePlayerColorNotice()}${this.i18n.t('ws.puzzle.firstMoveComing')}`);
      } else if (selection.blindfoldEnabled) {
        this.startBlindfoldObservation(selection.blindfoldObservationSeconds);
      } else {
        this.puzzleMessage.set(`${this.i18n.t('ws.puzzle.started')} ${this.puzzlePlayerColorNotice()}${this.i18n.t('ws.puzzle.firstMove')}`);
        this.markPuzzleAttemptStart();
      }
    }
  }

  onBoardMove(move: BoardMove): void {
    if (this.paused() || this.recap() || this.studyVariationPreview()) return;
    this.mistake.set(null);
    if (this.isPuzzleActive()) {
      if (this.isPuzzleAutoPlaying() || this.studyAwaitingContinue()) {
        this.syncGameState();
        return;
      }

      this.puzzleHintSquare.set(null);
      this.handlePuzzleMove(move);
      return;
    }

    const playedMove = this.chess.move({ from: move.from, to: move.to, promotion: move.promotion ?? 'q' });

    if (!playedMove) {
      this.syncGameState();
      return;
    }

    this.sound.playMove(playedMove);
    this.boardLastMove.set([playedMove.from as Key, playedMove.to as Key]);
    const uci = this.toUci(playedMove.from as Key, playedMove.to as Key, playedMove.promotion);
    const parentNode = this.activeTreeLine[this.moveCursor()] ?? this.analysisTreeRoot;
    const nextNode = appendOrSelectMove(this.analysisTreeRoot, parentNode.id, {
      san: playedMove.san,
      uci,
      fen: this.chess.fen(),
    });
    this.activeTreeLine = activeLineForNode(this.analysisTreeRoot, nextNode.id);
    this.moveHistory.set(this.activeTreeLine.slice(1).map((n) => n.uci));
    this.moveCursor.set(nextNode.ply);
    this.refreshVariationSignals(nextNode.ply);

    this.syncGameState();
    this.analyzePosition();
  }

  savePositionBookmark(payload: { title: string; note: string; fen?: string }): void {
    const title = payload.title.trim();
    const note = payload.note.trim();
    if (!title) {
      this.fenFeedback.set(this.i18n.t('ws.bookmark.needTitle'));
      return;
    }

    const fen = payload.fen ?? this.currentFen();
    const createdAt = Date.now();
    const bookmark: PositionBookmark = {
      id: `${createdAt}-${this.hashText(`${title}|${fen}`)}`,
      title,
      note,
      fen,
      createdAt,
    };

    this.positionBookmarks.update((entries) => [bookmark, ...entries]);
    this.persistPositionBookmarks();
    this.fenFeedback.set(this.i18n.t('ws.bookmark.saved'));
    this.showToast(this.i18n.t('ws.bookmark.toastSaved'), 'success');
  }

  updatePositionBookmark(payload: { id: string; title: string; note: string }): void {
    const title = payload.title.trim();
    const note = payload.note.trim();
    if (!title) {
      this.fenFeedback.set(this.i18n.t('ws.bookmark.needValidTitle'));
      return;
    }

    let updated = false;
    this.positionBookmarks.update((entries) =>
      entries.map((entry) => {
        if (entry.id !== payload.id) {
          return entry;
        }

        updated = true;
        return {
          ...entry,
          title,
          note,
        };
      }),
    );

    if (!updated) {
      this.fenFeedback.set(this.i18n.t('ws.bookmark.notFound'));
      return;
    }

    this.persistPositionBookmarks();
    this.fenFeedback.set(this.i18n.t('ws.bookmark.updated'));
    this.showToast(this.i18n.t('ws.bookmark.updated'), 'success');
  }

  deletePositionBookmark(bookmarkId: string): void {
    const previousLength = this.positionBookmarks().length;
    this.positionBookmarks.update((entries) => entries.filter((entry) => entry.id !== bookmarkId));

    if (this.positionBookmarks().length === previousLength) {
      this.fenFeedback.set(this.i18n.t('ws.bookmark.notFound'));
      return;
    }

    this.persistPositionBookmarks();
    this.fenFeedback.set(this.i18n.t('ws.bookmark.deleted'));
    this.showToast(this.i18n.t('ws.bookmark.deleted'), 'info');
  }

  loadPositionBookmark(bookmarkId: string): void {
    const bookmark = this.positionBookmarks().find((entry) => entry.id === bookmarkId);
    if (!bookmark) {
      this.fenFeedback.set(this.i18n.t('ws.bookmark.notFound'));
      return;
    }

    this.applyFen(bookmark.fen);
    this.setActiveView('analysis');
    this.fenFeedback.set(this.i18n.t('ws.bookmark.loaded', { title: bookmark.title }));
    this.showToast(this.i18n.t('ws.bookmark.loaded', { title: bookmark.title }), 'success');
  }

  async onLibraryPgnPasted(payload: { name: string; pgn: string; mode: LibraryMode }): Promise<void> {
    this.isLibraryUploadInProgress.set(true);
    try {
      const item = await this.library.importPgn(payload.name, payload.pgn, payload.mode);
      this.onboarding.completeMilestone('pgn-imported');
      this.libraryUploadResults.set([
        { fileName: item.name, status: 'success', message: this.i18n.t(item.games.length === 1 ? 'ws.import.importedOne' : 'ws.import.importedMany', { count: item.games.length }) + this.skippedGames(item.skipped) },
      ]);
      this.showToast(this.i18n.t('ws.toast.importedToLibrary', { name: item.name }), 'success');
    } catch (error) {
      const message = error instanceof Error ? error.message : this.i18n.t('ws.pgn.invalidShort');
      this.libraryUploadResults.set([{ fileName: payload.name, status: 'error', message }]);
      this.showToast(message, 'error');
    } finally {
      this.isLibraryUploadInProgress.set(false);
    }
  }

  async copyCurrentFen(): Promise<void> {
    const fen = this.currentFen().trim();
    if (!fen) {
      this.showToast(this.i18n.t('ws.clip.noFen'), 'error');
      return;
    }

    if (!navigator?.clipboard?.writeText) {
      this.showToast(this.i18n.t('ws.clip.unavailable'), 'error');
      return;
    }

    try {
      await navigator.clipboard.writeText(fen);
      this.showToast(this.i18n.t('ws.clip.fenCopied'), 'success');
    } catch {
      this.showToast(this.i18n.t('ws.clip.fenCopyError'), 'error');
    }
  }

  buildCurrentPgn(): string {
    const startFen = this.historyInitialFen || ChessWorkspaceComponent.STARTING_FEN;
    if (!this.isPuzzleMode() && this.analysisTreeRoot.children.length > 0) {
      return treeToPgn(this.analysisTreeRoot, startFen);
    }
    const game = new Chess();
    if (startFen !== ChessWorkspaceComponent.STARTING_FEN) {
      game.load(startFen);
      game.header('SetUp', '1', 'FEN', startFen);
    }
    for (const uci of this.moveHistory()) {
      const from = uci.slice(0, 2);
      const to = uci.slice(2, 4);
      const promotion = uci.length > 4 ? uci[4] : undefined;
      if (!game.move({ from, to, promotion })) break;
    }
    return game.pgn();
  }

  async copyCurrentPgn(): Promise<void> {
    const pgn = this.buildCurrentPgn().trim();
    if (!pgn) {
      this.showToast(this.i18n.t('ws.clip.noPgnCopy'), 'error');
      return;
    }
    if (!navigator?.clipboard?.writeText) {
      this.showToast(this.i18n.t('ws.clip.unavailable'), 'error');
      return;
    }
    try {
      await navigator.clipboard.writeText(pgn);
      this.showToast(this.i18n.t('ws.clip.pgnCopied'), 'success');
    } catch {
      this.showToast(this.i18n.t('ws.clip.pgnCopyError'), 'error');
    }
  }

  async exportCurrentPgn(): Promise<void> {
    const pgn = this.buildCurrentPgn().trim();
    if (!pgn) {
      this.showToast(this.i18n.t('ws.clip.noPgnExport'), 'error');
      return;
    }
    const base = (this.currentLibraryGameTitle() || 'partita').toLowerCase().replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '') || 'partita';
    try {
      this.showToast(
        await exportDocument(base + '.pgn', pgn + '\n', {
          saved: this.i18n.t('settings.backup.saved'),
          cancelled: this.i18n.t('settings.backup.cancelled'),
          download: this.i18n.t('settings.backup.downloadStarted'),
        }),
      );
    } catch {
      this.showToast(this.i18n.t('ws.clip.pgnSaveError'), 'error');
    }
  }

  resetBoard(): void {
    this.clearPuzzleAutoMoveTimer();
    this.clearPuzzleAutoNextGameTimer();
    this.clearBlindfoldTimer();
    this.isPuzzleAutoPlaying.set(false);
    this.currentLibrarySelection = null;
    this.importedPgn = '';
    this.currentLibraryGameTitle.set('');
    this.libraryGameDetails.set(null);
    this.currentWoodpeckerSessionKey = null;
    this.woodpeckerSession.set(null);
    this.puzzleAttemptStartedAt = null;
    this.puzzleClockStartedAt.set(null);
    this.activeBatchConfig.set(null);
    this.batchQueue.set([]);
    this.batchCursor.set(0);
    this.batchCycle.set(1);
    this.batchHasMistake.set(false);
    this.closeLibraryGamePicker();
    this.chess.reset();
    this.boardLastMove.set(null);
    this.historyInitialFen = ChessWorkspaceComponent.STARTING_FEN;
    this.isPuzzleMode.set(false);
    this.isPuzzleSurrendered.set(false);
    this.isPuzzleAssisted.set(false);
    this.puzzleHintSquare.set(null);
    this.puzzleAutoRotateBoardOnTurn.set(false);
    this.isStudyMode.set(false);
    this.studyAwaitingContinue.set(false);
    this.studyPendingAutoMovePly.set(null);
    this.studyThemes.set([]);
    this.studyPgnTree.set(null);
    this.resetStudyTransientState();
    this.isBlindfoldMode.set(false);
    this.arePuzzlePiecesHidden.set(false);
    this.blindfoldRevealUsed = false;
    this.puzzleMessage.set('');
    this.moveHistory.set([]);
    this.moveCursor.set(0);
    this.setAnalysisTree(createAnalysisTree(ChessWorkspaceComponent.STARTING_FEN), undefined, 0);
    this.puzzleReplayLimit.set(0);
    this.fenFeedback.set('');
    this.pgnFeedback.set('');
    this.syncGameState();
    this.analyzePosition();
  }

  applyFen(rawFen: string): void {
    const fen = rawFen.trim();
    if (!fen) {
      this.fenFeedback.set(this.i18n.t('ws.fen.needValid'));
      return;
    }

    try {
      this.chess.load(fen);
    } catch {
      this.fenFeedback.set(this.i18n.t('ws.fen.invalid'));
      return;
    }

    this.clearPuzzleAutoMoveTimer();
    this.clearPuzzleAutoNextGameTimer();
    this.clearBlindfoldTimer();
    this.isPuzzleAutoPlaying.set(false);
    this.currentLibrarySelection = null;
    this.importedPgn = '';
    this.currentLibraryGameTitle.set('');
    this.libraryGameDetails.set(null);
    this.currentWoodpeckerSessionKey = null;
    this.woodpeckerSession.set(null);
    this.puzzleAttemptStartedAt = null;
    this.closeLibraryGamePicker();
    this.historyInitialFen = this.chess.fen();
    this.boardLastMove.set(null);
    this.isPuzzleMode.set(false);
    this.isPuzzleSurrendered.set(false);
    this.isPuzzleAssisted.set(false);
    this.puzzleHintSquare.set(null);
    this.puzzleAutoRotateBoardOnTurn.set(false);
    this.isStudyMode.set(false);
    this.studyAwaitingContinue.set(false);
    this.studyPendingAutoMovePly.set(null);
    this.studyThemes.set([]);
    this.studyPgnTree.set(null);
    this.resetStudyTransientState();
    this.isBlindfoldMode.set(false);
    this.arePuzzlePiecesHidden.set(false);
    this.blindfoldRevealUsed = false;
    this.puzzleMessage.set('');
    this.moveHistory.set([]);
    this.moveCursor.set(0);
    this.setAnalysisTree(createAnalysisTree(this.historyInitialFen), undefined, 0);
    this.puzzleReplayLimit.set(0);
    this.fenFeedback.set(this.i18n.t('ws.fen.loaded'));
    this.pgnFeedback.set('');
    this.syncGameState();
    this.analyzePosition();
  }

  private openSharedPgn(text: string): void {
    const blocks = pgnParser.splitPgnIntoGames(text.slice(Math.max(0, text.search(/^[ \t]*\[\w+\s+"/m))));
    const game = blocks.length > 0 ? pgnParser.parseSinglePgnGame(blocks[0], 'shared', 0) : null;
    if (!game || (game.uciMoves.length === 0 && !game.headers?.['FEN'])) {
      this.showToast(this.i18n.t('ws.shared.invalid'), 'error');
      return;
    }
    this.guessGame.set(null);
    this.guessEvalGame.set(null);
    this.resumePractice();
    this.recap.set('');
    this.applyPgn(blocks[0], true);
    const name = game.white && game.black ? `${game.white} – ${game.black}` : 'PGN';
    this.showToast(this.i18n.t(blocks.length > 1 ? 'ws.shared.openedFirst' : 'ws.shared.opened', { name, count: blocks.length }), 'success');
  }

  applyPgn(rawPgn: string, startAtInitialPosition = false): void {
    const pgn = rawPgn.trim();
    if (!pgn) {
      this.pgnFeedback.set(this.i18n.t('ws.pgn.needValid'));
      return;
    }

    const game = pgnParser.parsePgnGames(pgn, 'analysis-import')[0];
    if (!game) {
      this.pgnFeedback.set(this.i18n.t('ws.pgn.invalid'));
      return;
    }

    const fullHistory = game.uciMoves;

    try {
      if (game.initialFen === ChessWorkspaceComponent.STARTING_FEN) {
        this.chess.reset();
      } else {
        this.chess.load(game.initialFen);
      }

      for (const uci of fullHistory) {
        const parsedMove = this.parseUciMove(uci);
        if (!parsedMove || !this.chess.move(parsedMove)) {
          throw new Error('invalid-pgn-sequence');
        }
      }
    } catch {
      this.pgnFeedback.set(this.i18n.t('ws.pgn.loadError'));
      return;
    }

    this.clearPuzzleAutoMoveTimer();
    this.clearPuzzleAutoNextGameTimer();
    this.clearBlindfoldTimer();
    this.isPuzzleAutoPlaying.set(false);
    this.currentLibrarySelection = null;
    this.importedPgn = '';
    this.currentLibraryGameTitle.set('');
    this.libraryGameDetails.set(null);
    this.currentWoodpeckerSessionKey = null;
    this.woodpeckerSession.set(null);
    this.puzzleAttemptStartedAt = null;
    this.closeLibraryGamePicker();
    this.importedPgn = pgn;
    this.historyInitialFen = game.initialFen;
    this.boardLastMove.set(null);
    this.isPuzzleMode.set(false);
    this.isPuzzleSurrendered.set(false);
    this.isPuzzleAssisted.set(false);
    this.puzzleHintSquare.set(null);
    this.puzzleAutoRotateBoardOnTurn.set(false);
    this.isStudyMode.set(false);
    this.studyAwaitingContinue.set(false);
    this.studyPendingAutoMovePly.set(null);
    this.studyThemes.set([]);
    this.studyPgnTree.set(null);
    this.resetStudyTransientState();
    this.isBlindfoldMode.set(false);
    this.arePuzzlePiecesHidden.set(false);
    this.blindfoldRevealUsed = false;
    this.puzzleMessage.set('');
    const parsedTree = parseAnalysisTree(pgn) ?? createAnalysisTree(game.initialFen, fullHistory);
    this.setAnalysisTree(parsedTree, parsedTree.id, startAtInitialPosition ? 0 : fullHistory.length);
    this.moveHistory.set(this.activeTreeLine.slice(1).map((n) => n.uci));
    this.moveCursor.set(this.moveHistory().length);
    this.puzzleReplayLimit.set(this.moveHistory().length);
    this.fenFeedback.set('');
    this.pgnFeedback.set(this.i18n.t('ws.pgn.loaded'));
    if (startAtInitialPosition) {
      this.rebuildPositionFromHistory(0);
    } else {
      this.syncGameState();
    }
    this.analyzePosition();
  }

  analyzePosition(): void {
    this.isAnalyzing.set(true);
    this.bestMove.set('-');
    this.bestMoveArrow.set(null);
    this.lines.set([]);
    this.primaryScore.set(null);
    this.evalLabel.set('-');

    if (this.isPuzzleActive()) {
      this.evalGuessOpen.set(false);
      this.evalGuessRevealed.set(false);
      this.stockfish.stop();
      this.isAnalyzing.set(false);
      return;
    }

    this.studySelectedSquare.set(null);
    this.clearStudyThreat();
    this.clearAssistedAnalysis();
    if (this.evalGuessOpen()) {
      this.isAnalyzing.set(false);
      this.evalGuessRevealed.set(false);
      void this.runEvalGuessProbe(this.currentFen());
      return;
    }
    if (this.activeCoachTool() === 'threat') {
      void this.showThreatThenAnalyze();
      return;
    }
    this.startEngineAnalysis();
  }

  toggleEvalGuess(open: boolean): void {
    this.evalGuessOpen.set(open);
    this.evalGuessRevealed.set(false);
    this.evalGuessLines.set([]);
    this.evalGuessLoading.set(false);
    this.evalGuessGeneration += 1;
    if (open) {
      this.stopEngine();
      this.isAnalyzing.set(false);
      this.bestMoveArrow.set(null);
      this.primaryScore.set(null);
      void this.runEvalGuessProbe(this.currentFen());
    } else {
      this.analyzePosition();
    }
  }

  onEvalGuessRevealedChange(revealed: boolean): void {
    this.evalGuessRevealed.set(revealed);
    if (revealed) {
      const first = this.evalGuessLines()[0];
      if (first) {
        this.primaryScore.set(first.score);
      }
    } else {
      this.primaryScore.set(null);
    }
  }

  onEvalGuessPvSelected(moveIndex: number): void {
    const line = this.evalGuessLines()[0];
    if (!line) return;
    this.onLineSelected({ line, moveIndex });
  }

  private async runEvalGuessProbe(fen: string): Promise<void> {
    const token = ++this.evalGuessGeneration;
    this.evalGuessLines.set([]);
    this.evalGuessLoading.set(true);
    const lines = await this.stockfish.evaluatePositionMultiPv(fen, Math.max(12, Math.min(16, this.depth())), 2);
    if (token !== this.evalGuessGeneration || this.currentFen() !== fen || !this.evalGuessOpen()) {
      return;
    }
    this.evalGuessLoading.set(false);
    this.evalGuessLines.set(lines ?? []);
    if (this.evalGuessRevealed() && lines?.[0]) {
      this.primaryScore.set(lines[0].score);
    }
  }

  private startEngineAnalysis(): void {
    const hasStarted = this.stockfish.analyze(this.chess.fen(), {
      depth: this.depth(),
      multiPv: this.multiPv(),
      skillLevel: this.skillLevel(),
    });

    if (!hasStarted) {
      this.isAnalyzing.set(false);
    }
  }

  onDepthChange(depth: number): void {
    this.depth.set(this.clamp(depth, 1, 30));
    this.analyzePosition();
  }

  onMultiPvChange(multiPv: number): void {
    this.multiPv.set(this.clamp(multiPv, 1, 5));
    this.analyzePosition();
  }

  onSkillLevelChange(skillLevel: number): void {
    this.skillLevel.set(this.clamp(skillLevel, 0, 20));
    this.analyzePosition();
  }

  toggleEvalBar(): void {
    this.showEvalBar.update((value) => !value);
  }

  rotateBoard(): void {
    this.boardOrientation.update((value) => (value === 'white' ? 'black' : 'white'));
  }

  onBestMoveArrowToggled(enabled: boolean): void {
    this.showBestMoveArrow.set(enabled);
    this.settingsService.updateSettings({ multiPvArrows: enabled });
    this.refreshBestMoveArrow();
  }

  previousMove(): void {
    if (!this.canGoBack()) {
      return;
    }

    this.rebuildPositionFromHistory(this.moveCursor() - 1);
    this.analyzePosition();
  }

  firstMove(): void {
    if (!this.canGoBack()) {
      return;
    }

    this.rebuildPositionFromHistory(0);
    this.analyzePosition();
  }

  nextMove(): void {
    if (!this.canGoForward()) {
      return;
    }

    this.rebuildPositionFromHistory(this.moveCursor() + 1);
    this.analyzePosition();
  }

  lastMove(): void {
    if (!this.canGoForward()) {
      return;
    }

    const historyLength = this.moveHistory().length;
    const forwardLimit = this.isPuzzleActive() ? Math.min(this.puzzleReplayLimit(), historyLength) : historyLength;
    this.rebuildPositionFromHistory(forwardLimit);
    this.analyzePosition();
  }

  onMoveJumpRequested(targetPly: number): void {
    if (this.isPuzzleActive()) {
      return;
    }

    this.rebuildPositionFromHistory(targetPly);
    this.analyzePosition();
  }

  selectVariationNode(nodeId: string): void {
    if (this.isPuzzleActive()) return;
    const nextLine = activeLineForNode(this.analysisTreeRoot, nodeId);
    const targetNode = nextLine.find((n) => n.id === nodeId);
    if (!targetNode) return;
    this.activeTreeLine = nextLine;
    this.moveHistory.set(nextLine.slice(1).map((n) => n.uci));
    this.rebuildPositionFromHistory(targetNode.ply);
    this.analyzePosition();
  }

  returnToMainline(): void {
    if (this.isPuzzleActive()) return;
    const mainline = activeLineForNode(this.analysisTreeRoot, this.analysisTreeRoot.id);
    const targetPly = Math.min(this.moveCursor(), mainline.length - 1);
    this.activeTreeLine = mainline;
    this.moveHistory.set(mainline.slice(1).map((n) => n.uci));
    this.rebuildPositionFromHistory(targetPly);
    this.analyzePosition();
  }

  onPuzzleSurrender(): void {
    if (!this.isPuzzleMode() || this.isPuzzleSurrendered()) {
      return;
    }

    this.clearPuzzleAutoMoveTimer();
    this.stopPuzzleClock();
    this.clearPuzzleAutoNextGameTimer();
    this.clearBlindfoldTimer();
    this.arePuzzlePiecesHidden.set(false);
    this.isPuzzleAutoPlaying.set(false);
    this.studyAwaitingContinue.set(false);
    this.studyPendingAutoMovePly.set(null);
    this.resetStudyTransientState();
    this.puzzleHintSquare.set(null);
    const location = this.getCurrentLibraryGameLocation();
    const expectedUci = this.moveHistory()[this.moveCursor()] ?? '';
    const elapsedMs = this.consumePuzzleAttemptElapsedMs();
    const theme = this.detectTacticalTheme(expectedUci);
    const shouldMarkWoodpeckerFailure =
      !this.isPuzzleAssisted() && this.isWoodpeckerEnabledForCurrentSelection() && location !== null;

    if (shouldMarkWoodpeckerFailure && location) {
      this.handleWoodpeckerFailed(location, expectedUci, theme, elapsedMs, {
        restartAttempt: false,
        skipped: true,
        message: this.i18n.t('ws.puzzle.surrenderMarked'),
      });
    }

    this.isPuzzleSurrendered.set(true);
    this.syncCurrentPgnComment();
    if (!shouldMarkWoodpeckerFailure) {
      this.puzzleMessage.set(this.i18n.t('ws.puzzle.surrender'));
    }
    this.analyzePosition();
  }

  onPuzzleSkipMove(): void {
    if (!this.isPuzzleActive() || this.isPuzzleAutoPlaying()) {
      return;
    }

    const history = this.moveHistory();
    const cursor = this.moveCursor();
    const expectedUci = history[cursor] ?? '';
    const parsed = this.parseUciMove(expectedUci);
    if (!expectedUci || !parsed) {
      this.puzzleMessage.set(this.i18n.t('ws.puzzle.noSkip'));
      return;
    }

    this.clearPuzzleAutoMoveTimer();
    this.clearPuzzleAutoNextGameTimer();
    this.studyAwaitingContinue.set(false);
    this.studyPendingAutoMovePly.set(null);
    this.resetStudyTransientState();
    this.puzzleHintSquare.set(null);
    this.markCurrentPuzzleAssistedFailure(expectedUci, this.i18n.t('ws.puzzle.skippedAction'));

    const result = this.chess.move(parsed);
    if (!result) {
      this.puzzleMessage.set(this.i18n.t('ws.puzzle.invalidPuzzleMove'));
      this.syncGameState();
      return;
    }

    const nextCursor = cursor + 1;
    this.moveCursor.set(nextCursor);
    this.puzzleReplayLimit.update((currentLimit) => Math.max(currentLimit, nextCursor));
    this.syncGameState();

    if (nextCursor >= history.length) {
      this.handlePuzzleSolved(expectedUci, this.detectTacticalTheme(expectedUci));
      return;
    }

    this.schedulePuzzleAutoMove(nextCursor, this.i18n.t('ws.puzzle.skippedNext'));
  }

  onPuzzleHint(): void {
    if (!this.isPuzzleActive() || this.isPuzzleAutoPlaying()) {
      return;
    }

    const expectedUci = this.moveHistory()[this.moveCursor()] ?? '';
    const expectedMove = this.parseUciMove(expectedUci);
    if (!expectedUci || !expectedMove) {
      this.puzzleMessage.set(this.i18n.t('ws.puzzle.noHint'));
      return;
    }

    if (this.isStudyMode() && this.isStudyCoachAllowed()) {
      const currentLevel = this.studyHintLevel();
      const nextLevel = Math.min(4, currentLevel + 1) as 1 | 2 | 3 | 4;
      if (currentLevel === 0) {
        this.markCurrentPuzzleAssistedFailure(expectedUci, this.i18n.t('ws.puzzle.progressiveHint'));
      }
      this.studyHintLevel.set(nextLevel);
      const hint = this.studyProgressiveHint();
      this.puzzleHintSquare.set(hint?.hintSquare ?? null);
      if (hint) {
        this.puzzleMessage.set(`${hint.title}: ${hint.message}`);
      }
      return;
    }

    if (this.puzzleHintSquare() === expectedMove.from) {
      this.puzzleMessage.set(this.i18n.t('ws.puzzle.moveFromTo', { from: expectedMove.from, to: expectedMove.to }));
      return;
    }
    this.markCurrentPuzzleAssistedFailure(expectedUci, this.i18n.t('ws.puzzle.hintUsed'));
    this.puzzleHintSquare.set(expectedMove.from);
  }

  shuffleBatchNow(): void {
    if (this.isPuzzleAutoPlaying()) {
      return;
    }

    const config = this.activeBatchConfig();
    const location = this.getCurrentLibraryGameLocation();
    if (!config || !location) {
      return;
    }

    const allIndices: number[] = [];
    for (let i = config.startIndex; i <= config.endIndex; i++) {
      allIndices.push(i);
    }
    const shuffled = this.shuffleIndices(allIndices);
    this.batchQueue.set(shuffled);
    this.batchCursor.set(0);
    this.batchHasMistake.set(false);

    const targetGame = location.item.games[shuffled[0]];
    if (targetGame) {
      this.selectLibraryGame(location.item, targetGame, shuffled[0], {
        batchConfig: config,
      });
      this.showToast(this.i18n.t('ws.batch.reshuffled'), 'info');
    }
  }

  private shuffleIndices(array: number[]): number[] {
    const copy = [...array];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }

  isBatchDrillActive(): boolean {
    return this.activeBatchConfig() !== null && this.isPuzzleMode();
  }

  batchDrillProgressLabel(): string {
    const config = this.activeBatchConfig();
    const queue = this.batchQueue();
    if (!config || queue.length === 0) {
      return '';
    }

    return this.i18n.t('ws.batch.progress', { current: this.batchCursor() + 1, total: queue.length, cycle: this.batchCycle() });
  }

  previousLibraryGame(): void {
    if (this.isPuzzleAutoPlaying()) {
      return;
    }

    const config = this.activeBatchConfig();
    const location = this.getCurrentLibraryGameLocation();
    if (config && location) {
      if (this.batchHasMistake() && config.shuffleOnMistakeOrBack) {
        const allIndices: number[] = [];
        for (let i = config.startIndex; i <= config.endIndex; i++) {
          allIndices.push(i);
        }
        const shuffled = this.shuffleIndices(allIndices);
        this.batchQueue.set(shuffled);
        this.batchCursor.set(0);
        this.batchHasMistake.set(false);

        const targetGame = location.item.games[shuffled[0]];
        if (targetGame) {
          this.selectLibraryGame(location.item, targetGame, shuffled[0]);
          this.showToast(this.i18n.t('ws.batch.wrongReshuffled'), 'info');
        }
        return;
      }

      const cursor = this.batchCursor();
      if (cursor > 0) {
        const prevCursor = cursor - 1;
        this.batchCursor.set(prevCursor);
        const prevGameIndex = this.batchQueue()[prevCursor];
        const targetGame = location.item.games[prevGameIndex];
        if (targetGame) {
          this.selectLibraryGame(location.item, targetGame, prevGameIndex);
        }
        return;
      }

      if (config.loopBatch && this.batchQueue().length > 0) {
        const lastCursor = this.batchQueue().length - 1;
        this.batchCursor.set(lastCursor);
        const lastGameIndex = this.batchQueue()[lastCursor];
        const targetGame = location.item.games[lastGameIndex];
        if (targetGame) {
          this.selectLibraryGame(location.item, targetGame, lastGameIndex);
        }
        return;
      }
    }

    this.navigateLibraryGame(-1);
  }

  nextLibraryGame(): void {
    if (this.isPuzzleAutoPlaying()) {
      return;
    }

    const config = this.activeBatchConfig();
    const location = this.getCurrentLibraryGameLocation();
    if (config && location) {
      const queue = this.batchQueue();
      const cursor = this.batchCursor();

      if (cursor < queue.length - 1) {
        const nextCursor = cursor + 1;
        this.batchCursor.set(nextCursor);
        const nextGameIndex = queue[nextCursor];
        const targetGame = location.item.games[nextGameIndex];
        if (targetGame) {
          this.selectLibraryGame(location.item, targetGame, nextGameIndex);
        }
        return;
      }

      if (config.loopBatch && queue.length > 0) {
        let nextQueue = [...queue];
        if (this.batchHasMistake() && config.shuffleOnMistakeOrBack) {
          const allIndices: number[] = [];
          for (let i = config.startIndex; i <= config.endIndex; i++) {
            allIndices.push(i);
          }
          nextQueue = this.shuffleIndices(allIndices);
          this.batchQueue.set(nextQueue);
          this.batchHasMistake.set(false);
          this.showToast(this.i18n.t('ws.batch.reshuffledCycle'), 'info');
        }
        this.batchCycle.update((c) => c + 1);
        this.batchCursor.set(0);
        const firstGameIndex = nextQueue[0];
        const targetGame = location.item.games[firstGameIndex];
        if (targetGame) {
          this.selectLibraryGame(location.item, targetGame, firstGameIndex);
        }
        return;
      }
    }

    this.navigateLibraryGame(1);
  }


  onLineSelected(selection: LineMoveSelection): void {
    const lineMoves = selection.line.pv.slice(0, selection.moveIndex + 1);
    if (lineMoves.length === 0) {
      return;
    }

    let parent = this.activeTreeLine[this.moveCursor()] ?? this.analysisTreeRoot;
    const executedMoves: string[] = [];

    for (const uci of lineMoves) {
      const parsedMove = this.parseUciMove(uci);
      if (!parsedMove) {
        break;
      }

      const result = this.chess.move(parsedMove);
      if (!result) {
        break;
      }

      const moveUci = this.toUci(result.from as Key, result.to as Key, result.promotion);
      executedMoves.push(moveUci);
      parent = appendOrSelectMove(this.analysisTreeRoot, parent.id, {
        san: result.san,
        uci: moveUci,
        fen: this.chess.fen(),
      });
    }

    if (executedMoves.length === 0) {
      return;
    }

    this.activeTreeLine = activeLineForNode(this.analysisTreeRoot, parent.id);
    this.moveHistory.set(this.activeTreeLine.slice(1).map((n) => n.uci));
    this.moveCursor.set(parent.ply);
    this.refreshVariationSignals(parent.ply);
    this.syncGameState();
    this.analyzePosition();
  }

  canGoBack(): boolean {
    if (this.isPuzzleAutoPlaying()) {
      return false;
    }

    return this.moveCursor() > 0;
  }

  canGoForward(): boolean {
    if (this.isPuzzleAutoPlaying()) {
      return false;
    }

    const historyLength = this.moveHistory().length;
    const forwardLimit = this.isPuzzleActive() ? Math.min(this.puzzleReplayLimit(), historyLength) : historyLength;
    return this.moveCursor() < forwardLimit;
  }

  isEngineHidden(): boolean {
    return this.isPuzzleActive();
  }

  showSurrenderButton(): boolean {
    return this.isPuzzleMode() && !this.isPuzzleSurrendered();
  }

  showPuzzlePlayerColorControl(): boolean {
    return this.isPuzzleMode() && this.currentLibrarySelection !== null;
  }

  currentPuzzlePlayerColor(): PuzzlePlayerColor {
    const gameId = this.currentLibrarySelection?.gameId;
    return (gameId && this.puzzlePlayerColorByGameId()[gameId]) || 'auto';
  }

  private puzzlePlayerColorNotice(): string {
    const color = this.currentPuzzlePlayerColor();
    return color === 'auto'
      ? ''
      : `${this.i18n.t('ws.puzzle.playingAs', { color: this.i18n.t(color === 'white' ? 'common.white' : 'common.black') })} `;
  }

  onPuzzlePlayerColorChanged(color: PuzzlePlayerColor): void {
    const selection = this.currentLibrarySelection;
    if (!selection || selection.mode !== 'puzzle') {
      return;
    }

    this.onLibraryPuzzlePlayerColorChanged({ gameId: selection.gameId, color });
    this.onLibraryGameSelected(selection);
  }

  showPuzzleAssistanceButtons(): boolean {
    return this.isPuzzleActive() && !this.isPuzzleAutoPlaying();
  }

  showMoveList(): boolean {
    return !this.isPuzzleActive();
  }

  toggleStudyMode(): void {
    if (!this.isPuzzleMode()) return;
    const next = !this.isStudyMode();
    this.isStudyMode.set(next);
    if (this.currentLibrarySelection) {
      this.currentLibrarySelection = { ...this.currentLibrarySelection, studyModeEnabled: next };
      this.puzzleOptions.update(this.currentLibrarySelection.itemId, { studyMode: next });
      if (next && !this.studyPgnTree()) {
        this.loadStudyTreeForSelection(this.currentLibrarySelection);
      }
    }
    if (!next) {
      this.resetStudyTransientState();
      if (this.studyAwaitingContinue()) {
        this.continueStudyStep();
      }
    }
    this.syncCurrentPgnComment();
  }

  continueStudyStep(): void {
    const pendingPly = this.studyPendingAutoMovePly();
    this.studyAwaitingContinue.set(false);
    this.studyPendingAutoMovePly.set(null);
    this.resetStudyTransientState();
    if (pendingPly === null || !this.isPuzzleActive()) {
      return;
    }
    if (this.moveCursor() !== pendingPly) {
      this.rebuildPositionFromHistory(pendingPly);
    }
    this.schedulePuzzleAutoMove(pendingPly, this.i18n.t('ws.puzzle.replyComing'));
  }

  toggleStudyVulnerable(): void {
    if (!this.isStudyCoachAllowed()) return;
    this.studyShowVulnerable.update((v) => !v);
  }

  toggleStudyInactive(): void {
    if (!this.isStudyCoachAllowed()) return;
    this.studyShowInactive.update((v) => !v);
  }

  toggleCoach(): void {
    this.selectCoachTool(null);
    this.coachOpen.update((open) => !open);
  }

  selectCoachTool(tool: CoachTool | null): void {
    const interruptedAnalysis = this.studyThreatStatus() === 'loading' && this.isAnalyzing();
    this.clearStudyThreat();
    this.clearAssistedAnalysis();
    this.studySelectedSquare.set(null);
    if (tool !== 'kingZone') {
      this.coachKingTargetOverride.set(null);
    }
    this.coachTool.set(tool);
    if (this.activeCoachTool() === 'threat') {
      void this.showThreatThenAnalyze();
    } else if (interruptedAnalysis) {
      this.startEngineAnalysis();
    }
  }

  toggleStudyKingZone(): void {
    if (!this.isStudyCoachAllowed()) return;
    this.studyShowKingZone.update((v) => !v);
  }

  toggleStudyPieceFocus(): void {
    if (!this.isStudyCoachAllowed()) return;
    this.studyShowPieceFocus.update((v) => {
      if (v) this.studySelectedSquare.set(null);
      return !v;
    });
  }

  onBoardSquareSelected(square: Key | null): void {
    if (!this.isStudyCoachAllowed()) {
      return;
    }
    if (this.isAnalysisContext() && this.activeCoachTool() === 'assisted') {
      if (!square) {
        this.clearAssistedAnalysis();
        return;
      }
      void this.computeAssistedMoves(square);
      return;
    }
    const isFocusOn = this.isAnalysisContext() ? this.coachTool() === 'pieceFocus' : this.studyShowPieceFocus();
    if (!isFocusOn) {
      return;
    }
    this.studySelectedSquare.set(square);
  }

  private clearAssistedAnalysis(): void {
    this.assistedGeneration += 1;
    this.assistedShapes.set([]);
    this.assistedSummary.set('');
  }

  private async computeAssistedMoves(square: Key): Promise<void> {
    const fen = this.currentFen();
    const cursor = this.moveCursor();
    const chess = new Chess();
    try {
      chess.load(fen);
    } catch {
      return;
    }
    const piece = chess.get(square as never);
    if (!piece || piece.color !== chess.turn()) {
      this.clearAssistedAnalysis();
      return;
    }
    const pieceLabel = this.i18n.t(`board.piece.${piece.type}`);
    const verboseMoves = chess.moves({ square: square as never, verbose: true });
    // Collapse underpromotions to queen promotion so each destination square is evaluated once.
    const ucisByDest = new Map<Key, { uci: string; san: string }>();
    for (const move of verboseMoves) {
      const dest = move.to as Key;
      if (move.promotion && move.promotion !== 'q') continue;
      if (!ucisByDest.has(dest)) {
        ucisByDest.set(dest, { uci: `${move.from}${move.to}${move.promotion ?? ''}`, san: move.san });
      }
    }
    if (ucisByDest.size === 0) {
      this.assistedShapes.set([{ orig: square, brush: 'yellow' }]);
      this.assistedSummary.set(this.i18n.t('ws.coach.assistedNoMoves', { piece: pieceLabel, square }));
      return;
    }

    const token = ++this.assistedGeneration;
    this.assistedShapes.set([{ orig: square, brush: 'yellow' }]);
    this.assistedSummary.set(this.i18n.t('ws.coach.assistedCalc', { piece: pieceLabel, square }));

    const resumeAnalysis = this.isAnalyzing();
    if (resumeAnalysis) this.stockfish.stop();

    const ucis = [...ucisByDest.values()].map((entry) => entry.uci);
    const lines = await this.stockfish.evaluateMoves(fen, ucis, 10);
    if (
      token !== this.assistedGeneration ||
      this.currentFen() !== fen ||
      this.moveCursor() !== cursor ||
      this.activeCoachTool() !== 'assisted'
    ) {
      return;
    }
    if (resumeAnalysis && !this.evalGuessOpen()) {
      this.startEngineAnalysis();
    }
    if (!lines || lines.length === 0) {
      this.assistedSummary.set(this.i18n.t('ws.threat.engineMissing'));
      return;
    }

    const result = buildAssistedLineResult(square, pieceLabel, chess.turn() === 'w', ucisByDest, lines, (k, p) =>
      this.i18n.t(k, p),
    );
    if (!result) {
      this.clearAssistedAnalysis();
      return;
    }
    this.assistedShapes.set(result.shapes);
    this.assistedSummary.set(result.summary);
  }

  async toggleStudyThreat(): Promise<void> {
    if (!this.isStudyCoachAllowed()) return;
    if (this.studyThreatStatus() === 'active') {
      this.clearStudyThreat();
      return;
    }

    await this.computeThreat();
  }

  /** The threat probe would be refused while the main search runs, so it goes first and the search follows. */
  private async showThreatThenAnalyze(): Promise<void> {
    const resumeAnalysis = this.isAnalyzing();
    if (resumeAnalysis) this.stockfish.stop();
    if ((await this.computeThreat()) && resumeAnalysis) this.startEngineAnalysis();
  }

  private stopEngine(): void {
    if (this.studyThreatStatus() === 'loading') {
      this.clearStudyThreat();
      this.coachTool.set(null);
    }
    this.clearAssistedAnalysis();
    this.stockfish.stop();
  }

  /** Resolves false when the position or the tool changed while the threat was being computed. */
  private async computeThreat(): Promise<boolean> {
    const fen = this.currentFen();
    const cursor = this.moveCursor();
    const t = (k: Parameters<I18nService['t']>[0], p?: Record<string, string | number>) => this.i18n.t(k, p);
    const nullFen = flipFenForNullMove(fen);
    if (!nullFen) {
      const fallback = buildInCheckThreat(fen, t);
      this.studyThreatStatus.set(fallback.status);
      this.studyThreatSummary.set(fallback.summary);
      this.studyThreatShapes.set(fallback.shapes);
      return true;
    }

    const token = ++this.threatGeneration;
    const baselineScore = this.primaryScore();
    this.studyThreatStatus.set('loading');
    this.studyThreatSummary.set(this.i18n.t('ws.threat.calculating'));
    this.studyThreatShapes.set([]);

    const line = await this.stockfish.evaluatePosition(nullFen, 10);
    if (
      token !== this.threatGeneration ||
      this.currentFen() !== fen ||
      this.moveCursor() !== cursor ||
      !this.isStudyCoachAllowed()
    ) {
      return false;
    }

    const result = buildThreatLineResult(nullFen, line, baselineScore, t);
    this.studyThreatStatus.set(result.status);
    this.studyThreatShapes.set(result.shapes);
    this.studyThreatSummary.set(result.summary);
    return true;
  }

  onStudyReferenceHover(shapes: BoardShape[]): void {
    this.studyHoverShapes.set(shapes);
  }

  openStudyVariation(nodeId: string): void {
    const root = this.studyPgnTree();
    if (!root) return;
    const preview = buildVariationPreview(root, nodeId);
    if (!preview) return;
    this.studyHoverShapes.set([]);
    this.studyVariationPreview.set(preview);
  }

  stepStudyVariation(delta: number): void {
    this.studyVariationPreview.update((preview) => {
      if (!preview) return null;
      const nextStep = this.clamp(preview.stepIndex + delta, 0, Math.max(0, preview.frames.length - 1));
      return nextStep === preview.stepIndex ? preview : { ...preview, stepIndex: nextStep };
    });
  }

  closeStudyVariation(): void {
    this.studyVariationPreview.set(null);
  }

  toggleStudyThemes(): void {
    this.studyShowThemes.update((v) => !v);
  }

  private clearStudyThreat(): void {
    this.threatGeneration += 1;
    this.studyThreatStatus.set('idle');
    this.studyThreatSummary.set('');
    this.studyThreatShapes.set([]);
  }

  private resetStudyTransientState(): void {
    this.studyAuthorMistake.set(null);
    this.studyVariationPreview.set(null);
    this.studyHoverShapes.set([]);
    this.studyHintLevel.set(0);
    this.studySelectedSquare.set(null);
    this.clearStudyThreat();
  }

  private loadStudyTreeForSelection(selection: LibraryGameSelection): void {
    let raw = selection.rawPgn?.trim() ?? '';
    if (!raw) {
      const loc = this.getCurrentLibraryGameLocation();
      if (loc) {
        raw = pgnParser.splitPgnIntoGames(loc.item.pgn)[loc.gameIndex]?.trim() ?? '';
      }
    }
    if (!raw) {
      this.studyPgnTree.set(null);
      return;
    }
    try {
      this.studyPgnTree.set(parsePgnTree(raw));
    } catch {
      this.studyPgnTree.set(null);
    }
  }

  showCurrentPgnComment(): boolean {
    if (!this.currentPgnCommentText() && this.parsedPgnComment().shapes.length === 0) {
      return false;
    }

    return !this.isPuzzleMode() || this.isPuzzleSurrendered() || this.isStudyMode();
  }

  showLibraryGameNavigation(): boolean {
    return this.currentLibrarySelection !== null;
  }

  canGoToPreviousLibraryGame(): boolean {
    if (this.isPuzzleAutoPlaying()) {
      return false;
    }

    const config = this.activeBatchConfig();
    if (config) {
      if (config.loopBatch || (this.batchHasMistake() && config.shuffleOnMistakeOrBack)) {
        return true;
      }
      return this.batchCursor() > 0;
    }

    const location = this.getCurrentLibraryGameLocation();
    return Boolean(location && location.gameIndex > 0);
  }

  canGoToNextLibraryGame(): boolean {
    if (this.isPuzzleAutoPlaying()) {
      return false;
    }

    const config = this.activeBatchConfig();
    if (config) {
      if (config.loopBatch) {
        return true;
      }
      return this.batchCursor() < this.batchQueue().length - 1;
    }

    const location = this.getCurrentLibraryGameLocation();
    return Boolean(location && location.gameIndex < location.item.games.length - 1);
  }


  moveHistorySan(): string[] {
    return this.toSanHistory(this.historyInitialFen, this.moveHistory());
  }

  showWoodpeckerInfo(): boolean {
    return this.woodpeckerSession() !== null && this.currentLibrarySelection?.mode === 'puzzle';
  }

  woodpeckerCycleLabel(): string {
    const session = this.woodpeckerSession();
    if (!session) {
      return '';
    }

    return this.i18n.t('ws.wp.cycleShort', { current: session.cycle, total: ChessWorkspaceComponent.WOODPECKER_MAX_CYCLES });
  }

  woodpeckerProgressLabel(): string {
    const session = this.woodpeckerSession();
    if (!session) {
      return '';
    }

    return this.i18n.t('ws.wp.progressLabel', {
      solved: session.solvedIndexes.length,
      total: session.gameCount,
      review: session.failedQueue.length,
    });
  }

  woodpeckerTargetLabel(): string {
    const session = this.woodpeckerSession();
    if (!session) {
      return '';
    }

    if (session.completed) {
      return this.i18n.t('ws.wp.methodDone');
    }

    return this.i18n.t(session.targetDays === 1 ? 'ws.wp.targetDaysOne' : 'ws.wp.targetDaysMany', { days: session.targetDays });
  }

  woodpeckerDayLabel(): string {
    const session = this.woodpeckerSession();
    if (!session) {
      return '';
    }

    const elapsedMs = Math.max(0, Date.now() - session.cycleStartedAt);
    const elapsedDays = Math.floor(elapsedMs / ChessWorkspaceComponent.DAY_MS) + 1;
    return this.i18n.t('ws.wp.dayLabel', { current: elapsedDays, total: session.targetDays });
  }

  woodpeckerCalendarLabel(): string {
    const session = this.woodpeckerSession();
    if (!session) {
      return '';
    }

    const deadline = new Date(session.cycleStartedAt + (session.targetDays - 1) * ChessWorkspaceComponent.DAY_MS);
    const formattedDeadline = new Intl.DateTimeFormat(this.i18n.locale(), {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    }).format(deadline);
    const elapsedDays = Math.floor(Math.max(0, Date.now() - session.cycleStartedAt) / ChessWorkspaceComponent.DAY_MS) + 1;
    const remaining = Math.max(0, session.targetDays - elapsedDays);

    if (session.completed) {
      return this.i18n.t('ws.wp.cycleCompletedDeadline', { date: formattedDeadline });
    }

    return this.i18n.t(remaining === 1 ? 'ws.wp.deadlineOne' : 'ws.wp.deadlineMany', {
      date: formattedDeadline,
      remaining,
    });
  }

  woodpeckerProgressPercent(): number {
    const session = this.woodpeckerSession();
    if (!session || session.gameCount <= 0) {
      return 0;
    }

    return Math.round((session.solvedIndexes.length / session.gameCount) * 100);
  }

  private syncGameState(): void {
    this.currentFen.set(this.chess.fen());
    this.turnColor.set(this.chess.turn() === 'w' ? 'white' : 'black');
    this.legalDests.set(this.getLegalDestinations());
    this.syncCurrentPgnComment();
  }

  private handlePuzzleMove(move: BoardMove): void {
    const history = this.moveHistory();
    const cursor = this.moveCursor();
    const expectedUci = history[cursor];
    const location = this.getCurrentLibraryGameLocation();

    if (!expectedUci) {
      this.puzzleMessage.set(this.i18n.t('ws.puzzle.noSolution'));
      this.syncGameState();
      return;
    }

    const expectedMove = this.parseUciMove(expectedUci);
    if (!expectedMove) {
      this.puzzleMessage.set(this.i18n.t('ws.puzzle.invalidPgn'));
      this.syncGameState();
      return;
    }

    const tacticalTheme = this.detectTacticalTheme(expectedUci);

    if (move.from !== expectedMove.from || move.to !== expectedMove.to || move.promotion !== expectedMove.promotion) {
      this.handleAlternativePuzzleMove(move, expectedUci, location, tacticalTheme);
      return;
    }

    const result = this.chess.move(expectedMove);
    if (!result) {
      this.handlePuzzleIncorrectAttempt(location, expectedUci, tacticalTheme, this.i18n.t('ws.puzzle.moveNotValid'));
      this.syncGameState();
      return;
    }

    this.boardLastMove.set([result.from as Key, result.to as Key]);
    this.resetStudyTransientState();
    const newCursor = cursor + 1;
    this.moveCursor.set(newCursor);
    this.puzzleReplayLimit.update((currentLimit) => Math.max(currentLimit, newCursor));
    this.syncGameState();

    if (newCursor >= history.length) {
      this.handlePuzzleSolved(expectedUci, tacticalTheme);
      return;
    }

    if (this.isStudyMode() && (this.currentPgnCommentText().length > 0 || this.parsedPgnComment().shapes.length > 0)) {
      this.studyPendingAutoMovePly.set(newCursor);
      this.studyAwaitingContinue.set(true);
      this.puzzleMessage.set(this.i18n.t('ws.puzzle.correctReadNote'));
      return;
    }

    this.schedulePuzzleAutoMove(newCursor, this.i18n.t('ws.puzzle.correctReplyComing'));
  }

  /**
   * A move different from the PGN line: a checkmate always solves the puzzle; otherwise, if enabled,
   * Stockfish decides whether it is as good as the solution (not counted as a mistake) or wrong.
   */
  private handleAlternativePuzzleMove(
    move: BoardMove,
    expectedUci: string,
    location: { item: PgnLibraryItem; gameIndex: number } | null,
    theme: TacticalTheme,
  ): void {
    const probe = new Chess(this.chess.fen());
    let played: ChessMove | null = null;
    try {
      played = probe.move({ from: move.from, to: move.to, promotion: move.promotion });
    } catch {
      played = null;
    }

    if (!played) {
      this.handlePuzzleIncorrectAttempt(location, expectedUci, theme, this.i18n.t('ws.puzzle.moveNotValid'));
      this.syncGameState();
      return;
    }

    const playedUci = this.toUci(played.from as Key, played.to as Key, played.promotion);
    const authorMistake = this.isStudyMode()
      ? findAuthorMistakeVariation(this.studyMainlineNodes()[this.moveCursor()], playedUci)
      : null;
    if (authorMistake) {
      this.studyAuthorMistake.set(authorMistake);
    } else {
      this.studyAuthorMistake.set(null);
    }
    if (probe.isCheckmate()) {
      this.chess.move(played.san);
      this.boardLastMove.set([played.from as Key, played.to as Key]);
      const cursor = this.moveCursor();
      this.moveHistory.set([...this.moveHistory().slice(0, cursor), playedUci]);
      this.moveCursor.set(cursor + 1);
      this.puzzleReplayLimit.set(cursor + 1);
      this.syncGameState();
      this.showToast(this.i18n.t('ws.puzzle.altMate'), 'success');
      this.handlePuzzleSolved(playedUci, 'Scacco');
      return;
    }

    if (!this.settings().puzzleEngineCheck) {
      this.mistake.set({ fen: this.chess.fen(), move: playedUci });
      const wrongMessage = authorMistake
        ? this.i18n.t('ws.puzzle.inaccurateMove', { san: `${authorMistake.san}${authorMistake.nagSymbol}` })
        : this.i18n.t('ws.puzzle.wrongMove');
      this.handlePuzzleIncorrectAttempt(location, expectedUci, theme, wrongMessage);
      this.syncGameState();
      return;
    }

    void this.verifyAlternativePuzzleMove(playedUci, expectedUci, location, theme);
  }

  private async verifyAlternativePuzzleMove(
    playedUci: string,
    expectedUci: string,
    location: { item: PgnLibraryItem; gameIndex: number } | null,
    theme: TacticalTheme,
  ): Promise<void> {
    const fen = this.chess.fen();
    const cursor = this.moveCursor();
    const selection = this.currentLibrarySelection;
    this.isPuzzleAutoPlaying.set(true);
    this.puzzleMessage.set(this.i18n.t('ws.puzzle.verifyingEngine'));

    const lines = await this.stockfish.evaluateMoves(
      fen,
      [expectedUci, playedUci],
      ChessWorkspaceComponent.PUZZLE_ENGINE_CHECK_DEPTH,
    );
    const isStale =
      this.chess.fen() !== fen ||
      this.moveCursor() !== cursor ||
      this.currentLibrarySelection !== selection ||
      !this.isPuzzleActive();
    if (isStale) {
      return;
    }

    this.isPuzzleAutoPlaying.set(false);
    const sideFactor = this.chess.turn() === 'w' ? 1 : -1;
    const scoreOf = (uci: string): number | null => {
      const line = lines?.find((entry) => entry.pv[0] === uci);
      return line ? this.scoreToCentipawns(line.score) * sideFactor : null;
    };
    const expectedScore = scoreOf(expectedUci);
    const playedScore = scoreOf(playedUci);

    if (
      expectedScore !== null &&
      playedScore !== null &&
      playedScore >= expectedScore - ChessWorkspaceComponent.PUZZLE_ALTERNATIVE_TOLERANCE_CP
    ) {
      this.syncGameState();
      this.puzzleMessage.set(this.i18n.t('ws.puzzle.goodMove'));
      return;
    }

    this.mistake.set({ fen: this.chess.fen(), move: playedUci });
    const authorMistake = this.studyAuthorMistake();
    const wrongMessage = authorMistake
      ? this.i18n.t('ws.puzzle.inaccurateMove', { san: `${authorMistake.san}${authorMistake.nagSymbol}` })
      : this.i18n.t('ws.puzzle.wrongMove');
    this.handlePuzzleIncorrectAttempt(location, expectedUci, theme, wrongMessage);
    this.syncGameState();
  }

  /** Mates map beyond any centipawn score, shorter mates scoring higher. */
  private scoreToCentipawns(score: EngineScore): number {
    if (score.type === 'cp') {
      return score.value;
    }

    return score.value > 0 ? 100000 - score.value : -100000 - score.value;
  }

  revealBlindfoldPieces(): void {
    if (!this.isBlindfoldMode() || !this.arePuzzlePiecesHidden()) return;

    this.clearBlindfoldTimer();
    this.arePuzzlePiecesHidden.set(false);
    this.blindfoldCountdown.set(0);
    this.blindfoldRevealUsed = true;
    const expectedUci = this.moveHistory()[this.moveCursor()] ?? '';
    if (expectedUci) {
      this.markCurrentPuzzleAssistedFailure(
        expectedUci,
        this.i18n.t('ws.puzzle.piecesShownAction'),
        false,
      );
    } else {
      this.isPuzzleAssisted.set(true);
      this.puzzleMessage.set(this.i18n.t('ws.puzzle.piecesShownAssisted'));
    }
  }

  private startBlindfoldObservation(seconds: number): void {
    this.clearBlindfoldTimer();
    if (!this.isBlindfoldMode() || this.blindfoldRevealUsed) {
      this.isPuzzleAutoPlaying.set(false);
      this.arePuzzlePiecesHidden.set(false);
      this.puzzleMessage.set(this.i18n.t('ws.puzzle.yourTurn'));
      this.markPuzzleAttemptStart();
      return;
    }

    let remaining = Math.max(1, Math.trunc(seconds));
    this.isPuzzleAutoPlaying.set(true);
    this.arePuzzlePiecesHidden.set(false);
    this.blindfoldCountdown.set(remaining);
    this.puzzleMessage.set(this.i18n.t('ws.puzzle.memorize', { seconds: remaining }));
    this.blindfoldTimer = setInterval(() => {
      remaining -= 1;
      this.blindfoldCountdown.set(Math.max(0, remaining));
      if (remaining > 0) {
        this.puzzleMessage.set(this.i18n.t('ws.puzzle.memorize', { seconds: remaining }));
        return;
      }

      this.clearBlindfoldTimer();
      this.isPuzzleAutoPlaying.set(false);
      this.arePuzzlePiecesHidden.set(true);
      this.puzzleMessage.set(this.i18n.t('ws.puzzle.hiddenFind'));
      this.markPuzzleAttemptStart();
    }, 1000);
  }

  private schedulePuzzleAutoMove(ply: number, pendingMessage: string): void {
    const history = this.moveHistory();
    const expectedUci = history[ply];
    if (!expectedUci) {
      this.puzzleMessage.set(this.i18n.t('ws.puzzle.noSolution'));
      return;
    }

    this.clearPuzzleAutoMoveTimer();
    this.isPuzzleAutoPlaying.set(true);
    this.puzzleMessage.set(pendingMessage);

    this.puzzleAutoMoveTimer = setTimeout(() => {
      this.puzzleAutoMoveTimer = null;
      this.isPuzzleAutoPlaying.set(false);

      if (!this.isPuzzleActive()) {
        return;
      }

      const parsed = this.parseUciMove(expectedUci);
      if (!parsed) {
        this.puzzleMessage.set(this.i18n.t('ws.puzzle.invalidPgn'));
        this.syncGameState();
        return;
      }

      const result = this.chess.move(parsed);
      if (!result) {
        this.puzzleMessage.set(this.i18n.t('ws.puzzle.autoMoveNotValid'));
        this.syncGameState();
        return;
      }

      const nextCursor = ply + 1;
      this.moveCursor.set(nextCursor);
      this.puzzleReplayLimit.update((currentLimit) => Math.max(currentLimit, nextCursor));
      this.syncGameState();

      if (nextCursor >= this.moveHistory().length) {
        this.handlePuzzleSolved();
        return;
      }

      if (this.isBlindfoldMode()) {
        if (ply === 0) {
          this.startBlindfoldObservation(this.currentLibrarySelection?.blindfoldObservationSeconds ?? 2);
        } else if (this.currentLibrarySelection?.blindfoldShowAfterAutoMove) {
          this.startBlindfoldObservation(1);
        } else {
          this.arePuzzlePiecesHidden.set(!this.blindfoldRevealUsed);
          this.puzzleMessage.set(
            this.blindfoldRevealUsed
              ? this.i18n.t('ws.puzzle.yourTurn')
              : this.i18n.t('ws.puzzle.hiddenReply', { san: result.san }),
          );
          this.markPuzzleAttemptStart();
        }
      } else {
        this.puzzleMessage.set(`${ply === 0 ? this.puzzlePlayerColorNotice() : ''}${this.i18n.t('ws.puzzle.yourTurn')}`);
        this.markPuzzleAttemptStart();
      }
    }, ChessWorkspaceComponent.PUZZLE_AUTO_MOVE_DELAY_MS);
  }

  private clearPuzzleAutoMoveTimer(): void {
    if (this.puzzleAutoMoveTimer !== null) {
      clearTimeout(this.puzzleAutoMoveTimer);
      this.puzzleAutoMoveTimer = null;
    }
  }

  private clearPuzzleAutoNextGameTimer(): void {
    if (this.puzzleAutoNextGameTimer !== null) {
      clearTimeout(this.puzzleAutoNextGameTimer);
      this.puzzleAutoNextGameTimer = null;
    }
  }

  private clearBlindfoldTimer(): void {
    if (this.blindfoldTimer !== null) {
      clearInterval(this.blindfoldTimer);
      this.blindfoldTimer = null;
    }
    this.blindfoldCountdown.set(0);
  }

  private handlePuzzleSolved(solvedUci?: string, theme: TacticalTheme = 'Manovra'): void {
    this.onboarding.completeMilestone('first-puzzle-solved');
    this.stopPuzzleClock();
    this.haptics.success();
    this.sound.play('success');
    this.clearBlindfoldTimer();
    this.arePuzzlePiecesHidden.set(false);
    const location = this.getCurrentLibraryGameLocation();
    if (this.isPuzzleAssisted()) {
      this.handleAssistedPuzzleCompleted(location);
      return;
    }

    this.activity.solved();
    this.sessionSolved.update(n => n + 1);
    const batchActive = this.isBatchDrillActive() && location !== null;
    const nextInBatch = batchActive ? this.handleBatchDrillSolved(location) : undefined;
    let nextNormalIndex: number | null = null;
    if (location && this.currentLibrarySelection?.mode === 'puzzle' && !this.isWoodpeckerEnabledForCurrentSelection()) {
      const { nextIndex, saved } = this.normalProgress.solve(location.item, location.gameIndex, nextInBatch);
      nextNormalIndex = nextIndex;
      if (!saved) this.showToast(this.i18n.t('ws.toast.saveProgress'), 'error');
    }

    if (batchActive) return;

    if (this.isWoodpeckerEnabledForCurrentSelection() && location) {
      this.handleWoodpeckerSolved(location, solvedUci, theme);
      return;
    }

    this.puzzleAttemptStartedAt = null;

    const shouldAutoAdvance =
      this.isPuzzleMode() &&
      !this.isPuzzleSurrendered() &&
      !this.isStudyMode() &&
      this.currentLibrarySelection?.mode === 'puzzle' &&
      this.currentLibrarySelection?.autoAdvanceOnSuccess === true;

    if (shouldAutoAdvance && location && nextNormalIndex !== null) {
      this.scheduleNextLibraryGameSelection(location.item, nextNormalIndex, this.i18n.t('ws.puzzle.solvedNext'));
      return;
    }

    this.puzzleMessage.set(this.i18n.t('ws.puzzle.solved'));
    if (location && nextNormalIndex === null) this.recap.set(this.i18n.t('ws.recap.collectionDone'));
    else if (this.mistakes().length && !shouldAutoAdvance && !this.isStudyMode()) this.recap.set(this.i18n.t('ws.recap.puzzleSolved'));
  }

  private handleBatchDrillSolved(location: { item: PgnLibraryItem; gameIndex: number }): number | undefined {
    const config = this.activeBatchConfig();
    if (!config) {
      this.puzzleMessage.set(this.i18n.t('ws.puzzle.solved'));
      return undefined;
    }

    this.puzzleAttemptStartedAt = null;
    const queue = this.batchQueue();
    const cursor = this.batchCursor();
    const isLastInBatch = cursor >= queue.length - 1;
    const shouldAutoAdvance =
      this.isPuzzleMode() &&
      !this.isPuzzleSurrendered() &&
      !this.isStudyMode() &&
      this.currentLibrarySelection?.mode === 'puzzle' &&
      this.currentLibrarySelection?.autoAdvanceOnSuccess === true;

    if (!isLastInBatch) {
      const nextCursor = cursor + 1;
      const nextGameIndex = queue[nextCursor];
      this.batchCursor.set(nextCursor);

      if (shouldAutoAdvance) {
        this.scheduleNextLibraryGameSelection(
          location.item,
          nextGameIndex,
          this.i18n.t('ws.puzzle.solvedCountNext', { current: cursor + 1, total: queue.length }),
        );
      } else {
        this.puzzleMessage.set(this.i18n.t('ws.puzzle.solvedCount', { current: cursor + 1, total: queue.length }));
      }
      return nextGameIndex;
    }

    const finishedCycle = this.batchCycle();
    this.batchCycle.update((c) => c + 1);

    let nextQueue = [...queue];
    let didReshuffle = false;
    if (this.batchHasMistake() && config.shuffleOnMistakeOrBack) {
      const allIndices: number[] = [];
      for (let i = config.startIndex; i <= config.endIndex; i++) {
        allIndices.push(i);
      }
      nextQueue = this.shuffleIndices(allIndices);
      this.batchQueue.set(nextQueue);
      this.batchHasMistake.set(false);
      didReshuffle = true;
    }

    this.batchCursor.set(0);

    if (config.loopBatch) {
      const firstGameIndex = nextQueue[0];
      const cycleMsg = didReshuffle
        ? this.i18n.t('ws.batch.setDoneShuffled', { cycle: finishedCycle + 1 })
        : this.i18n.t('ws.batch.setDoneCycle', { cycle: finishedCycle + 1 });

      if (shouldAutoAdvance) {
        this.scheduleNextLibraryGameSelection(location.item, firstGameIndex, cycleMsg);
      } else {
        this.puzzleMessage.set(this.i18n.t('ws.batch.completedCycle', { cycle: finishedCycle + 1 }));
      }
      this.showToast(this.i18n.t('ws.batch.completedCycleToast', { cycle: finishedCycle + 1 }), 'success');
      return firstGameIndex;
    } else {
      this.recap.set(this.i18n.t('ws.recap.batchDone'));
      this.puzzleMessage.set(this.i18n.t('ws.batch.completed'));
      this.showToast(this.i18n.t('ws.batch.completedShort'), 'success');
    }
    return undefined;
  }

  private handlePuzzleIncorrectAttempt(
    location: { item: PgnLibraryItem; gameIndex: number } | null,
    expectedUci: string,
    theme: TacticalTheme,
    fallbackMessage: string,
  ): void {
    this.markForRetry(location?.gameIndex);
    this.sessionErrors.update(n => n+1);
    this.haptics.error();
    this.sound.play('error');
    this.batchHasMistake.set(true);
    const elapsedMs = this.consumePuzzleAttemptElapsedMs();
    if (this.isWoodpeckerEnabledForCurrentSelection() && location) {
      this.handleWoodpeckerFailed(location, expectedUci, theme, elapsedMs);
      return;
    }

    this.puzzleMessage.set(fallbackMessage);
    this.markPuzzleAttemptStart();
  }

  private markCurrentPuzzleAssistedFailure(expectedUci: string, action: string, skipped = true): void {
    this.markForRetry(this.getCurrentLibraryGameLocation()?.gameIndex);
    const woodpecker = this.isWoodpeckerEnabledForCurrentSelection();
    const message = `${action} ${this.i18n.t(woodpecker ? 'ws.assisted.reviewSuffix' : 'ws.assisted.attemptSuffix')}`;
    this.batchHasMistake.set(true);
    if (this.isPuzzleAssisted()) {
      this.puzzleMessage.set(message);
      return;
    }

    const location = this.getCurrentLibraryGameLocation();
    const elapsedMs = this.consumePuzzleAttemptElapsedMs();
    const theme = this.detectTacticalTheme(expectedUci);
    this.isPuzzleAssisted.set(true);

    if (woodpecker && location) {
      this.handleWoodpeckerFailed(location, expectedUci, theme, elapsedMs, {
        restartAttempt: false,
        skipped,
        message,
      });
      return;
    }

    this.puzzleMessage.set(message);
  }

  private handleAssistedPuzzleCompleted(location: { item: PgnLibraryItem; gameIndex: number } | null): void {
    this.puzzleAttemptStartedAt = null;

    if (this.isBatchDrillActive() && location) {
      this.handleBatchDrillSolved(location);
      return;
    }

    const hasNextGame = Boolean(location && location.gameIndex < location.item.games.length - 1);
    const shouldAutoAdvance =
      this.currentLibrarySelection?.autoAdvanceOnSuccess === true &&
      this.isPuzzleMode() &&
      !this.isPuzzleSurrendered() &&
      !this.isStudyMode() &&
      hasNextGame;

    if (shouldAutoAdvance && location) {
      this.scheduleNextLibraryGameSelection(location.item, location.gameIndex + 1, this.i18n.t('ws.puzzle.assistedDoneNext'));
      return;
    }

    this.puzzleMessage.set(this.i18n.t('ws.puzzle.assistedDone'));
    if (!this.isStudyMode()) this.recap.set(this.i18n.t('ws.recap.assistedDone'));
  }


  private handleWoodpeckerSolved(
    location: { item: PgnLibraryItem; gameIndex: number },
    solvedUci?: string,
    theme: TacticalTheme = 'Manovra',
  ): void {
    const session = this.woodpeckerSession();
    if (!session) {
      this.puzzleMessage.set(this.i18n.t('ws.puzzle.solved'));
      return;
    }

    const elapsedMs = this.consumePuzzleAttemptElapsedMs();
    const isStudyAttempt = this.isStudyMode();
    const updatedStats = updatePuzzleStatsOnSuccess(session, location.gameIndex, elapsedMs, { studyMode: isStudyAttempt });
    const failedQueue = session.failedQueue.filter((entry) => entry !== location.gameIndex);
    const puzzleStatsByIndex = {
      ...session.puzzleStatsByIndex,
      [String(location.gameIndex)]: updatedStats,
    };

    const solvedSet = new Set(session.solvedIndexes);
    solvedSet.add(location.gameIndex);
    const solvedIndexes = Array.from(solvedSet).sort((a, b) => a - b);
    const solvedCount = solvedIndexes.length;
    const total = session.gameCount;

    if (solvedUci) {
      this.recordWoodpeckerAttempt(location, true, theme, elapsedMs, {
        ...session,
        solvedIndexes,
        failedQueue,
        puzzleStatsByIndex,
      });
    }

    const readyForCycleCompletion = solvedCount >= total && failedQueue.length === 0;

    if (readyForCycleCompletion) {
      this.recap.set(this.i18n.t('ws.recap.cycleDone', { cycle: session.cycle }));
      const reachedFinalCycle = session.cycle >= ChessWorkspaceComponent.WOODPECKER_MAX_CYCLES || session.targetDays <= 1;
      if (reachedFinalCycle) {
        this.updateWoodpeckerSession({
          ...session,
          solvedIndexes,
          failedQueue,
          puzzleStatsByIndex,
          completed: true,
        });
        this.puzzleMessage.set(this.i18n.t('ws.wpMsg.doneFinal'));
        this.puzzleAttemptStartedAt = null;
        return;
      }

      const nextCycle = session.cycle + 1;
      const nextTargetDays = Math.max(1, Math.ceil(session.targetDays / 2));
      this.updateWoodpeckerSession({
        ...session,
        cycle: nextCycle,
        resumePuzzleIndex: 0,
        targetDays: nextTargetDays,
        cycleStartedAt: Date.now(),
        solvedIndexes: [],
        failedQueue: [],
        puzzleStatsByIndex,
        completed: false,
      });
      this.puzzleMessage.set(
        this.i18n.t('ws.wpMsg.cycleDone', { cycle: session.cycle, days: nextTargetDays }),
      );
      this.puzzleAttemptStartedAt = null;
      return;
    }

    const updatedSession: WoodpeckerSession = {
      ...session,
      solvedIndexes,
      failedQueue,
      puzzleStatsByIndex,
      completed: false,
    };
    const nextIndex = this.findNextWoodpeckerReviewIndex(location.gameIndex, updatedSession, total);
    this.updateWoodpeckerSession({ ...updatedSession, resumePuzzleIndex: nextIndex ?? location.gameIndex });

    const remaining = total - solvedCount;
    const pendingReviews = failedQueue.length;
    const shouldAutoAdvance =
      this.currentLibrarySelection?.autoAdvanceOnSuccess === true &&
      this.isPuzzleMode() &&
      !this.isPuzzleSurrendered() &&
      (remaining > 0 || pendingReviews > 0);

    if (!shouldAutoAdvance || nextIndex === null) {
      this.puzzleMessage.set(
        this.i18n.t('ws.wpMsg.solvedProgress', {
          cycle: session.cycle,
          solved: solvedCount,
          total,
          review: pendingReviews,
        }),
      );
      this.puzzleAttemptStartedAt = null;
      return;
    }

    this.scheduleNextLibraryGameSelection(location.item, nextIndex, this.i18n.t('ws.wpMsg.correctProgress', { solved: solvedCount, total }));
  }

  private handleWoodpeckerFailed(
    location: { item: PgnLibraryItem; gameIndex: number },
    expectedUci: string,
    theme: TacticalTheme,
    elapsedMs: number,
    options?: { restartAttempt?: boolean; message?: string; skipped?: boolean },
  ): void {
    const session = this.woodpeckerSession();
    if (!session) {
      this.puzzleMessage.set(options?.message ?? this.i18n.t('ws.puzzle.wrongMove'));
      if (options?.restartAttempt !== false) {
        this.markPuzzleAttemptStart();
      }
      return;
    }

    const updatedStats = updatePuzzleStatsOnFailure(session, location.gameIndex, elapsedMs, options?.skipped === true, {
      studyMode: this.isStudyMode(),
    });
    const failedQueue = Array.from(new Set([...session.failedQueue, location.gameIndex])).sort((a, b) => a - b);
    const solvedIndexes = session.solvedIndexes.filter((index) => index !== location.gameIndex);
    const updatedSession: WoodpeckerSession = {
      ...session,
      solvedIndexes,
      failedQueue,
      puzzleStatsByIndex: {
        ...session.puzzleStatsByIndex,
        [String(location.gameIndex)]: updatedStats,
      },
      completed: false,
    };

    this.updateWoodpeckerSession(updatedSession);
    this.recordWoodpeckerAttempt(location, false, theme, elapsedMs, updatedSession, options?.skipped === true);
    this.puzzleMessage.set(
      options?.message ?? this.i18n.t('ws.wpMsg.wrongReview', { count: failedQueue.length }),
    );
    if (options?.restartAttempt !== false) {
      this.markPuzzleAttemptStart();
    }
  }

  private isDesktopViewport(): boolean {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return true;
    }

    return window.matchMedia('(min-width: 901px)').matches;
  }

  private isEditableTarget(target: HTMLElement | null): boolean {
    if (!target) {
      return false;
    }

    return Boolean(target.closest('input, textarea, select, [contenteditable=""], [contenteditable="true"]'));
  }

  private findNextWoodpeckerReviewIndex(fromIndex: number, session: WoodpeckerSession, gameCount: number): number | null {
    const now = Date.now();
    const dueQueue = session.failedQueue.filter((index) => {
      if (index === fromIndex || index < 0 || index >= gameCount) {
        return false;
      }

      const stats = session.puzzleStatsByIndex[String(index)];
      return !stats || stats.dueAt <= now;
    });
    if (dueQueue.length > 0) {
      return dueQueue[0] ?? null;
    }

    const pendingQueue = session.failedQueue.filter((index) => index !== fromIndex && index >= 0 && index < gameCount);
    if (pendingQueue.length > 0) {
      return pendingQueue[0] ?? null;
    }

    const solvedSet = new Set(session.solvedIndexes);
    for (let offset = 1; offset <= gameCount; offset += 1) {
      const candidate = (fromIndex + offset) % gameCount;
      if (!solvedSet.has(candidate)) {
        return candidate;
      }
    }

    return null;
  }

  private recordWoodpeckerAttempt(
    location: { item: PgnLibraryItem; gameIndex: number },
    correct: boolean,
    theme: TacticalTheme,
    elapsedMs: number,
    session: WoodpeckerSession,
    skipped = false,
  ): void {
    this.woodpeckerAnalytics.recordAttempt({
      pgnId: location.item.id,
      pgnName: location.item.name,
      puzzleIndex: location.gameIndex,
      correct,
      elapsedMs,
      cycle: session.cycle,
      targetDays: session.targetDays,
      theme,
      session,
      skipped,
      studyMode: this.isStudyMode(),
    });
  }

  private detectTacticalTheme(expectedUci: string): TacticalTheme {
    const location = this.getCurrentLibraryGameLocation();
    return tacticalThemes(location?.item.games[location.gameIndex], this.chess.fen(), expectedUci)[0];
  }

  private markPuzzleAttemptStart(): void {
    // An automatic reply can return control to the player within the same attempt.
    this.puzzleAttemptStartedAt ??= Date.now();
  }

  private updatePuzzleClock(startedAt: number): void {
    this.puzzleElapsedSeconds.set(Math.floor(Math.max(0, Date.now() - startedAt) / 1000));
  }

  private stopPuzzleClock(): void {
    const startedAt = this.puzzleClockStartedAt();
    if (startedAt !== null) {
      this.updatePuzzleClock(startedAt);
      this.puzzleClockStartedAt.set(null);
    }
  }

  private consumePuzzleAttemptElapsedMs(): number {
    const now = Date.now();
    const startedAt = this.puzzleAttemptStartedAt ?? now;
    this.puzzleAttemptStartedAt = null;
    return Math.max(0, now - startedAt);
  }

  private scheduleNextLibraryGameSelection(item: PgnLibraryItem, targetIndex: number, pendingMessage: string): void {
    this.clearPuzzleAutoNextGameTimer();
    this.isPuzzleAutoPlaying.set(true);
    this.puzzleMessage.set(pendingMessage);
    this.puzzleAutoNextGameTimer = setTimeout(() => {
      this.puzzleAutoNextGameTimer = null;
      this.isPuzzleAutoPlaying.set(false);

      if (!this.isPuzzleMode() || this.isPuzzleSurrendered()) {
        return;
      }

      const targetGame = item.games[targetIndex];
      if (!targetGame) {
        return;
      }

      this.selectLibraryGame(item, targetGame, targetIndex);
    }, ChessWorkspaceComponent.PUZZLE_AUTO_NEXT_GAME_DELAY_MS);
  }

  private navigateLibraryGame(direction: -1 | 1): void {
    const location = this.getCurrentLibraryGameLocation();
    if (!location) {
      return;
    }

    const targetIndex = location.gameIndex + direction;
    const targetGame = location.item.games[targetIndex];
    if (!targetGame) {
      return;
    }

    this.selectLibraryGame(location.item, targetGame, targetIndex);
  }

  private selectLibraryGame(
    item: PgnLibraryItem,
    targetGame: PgnLibraryGame,
    targetIndex: number,
    overrides?: Partial<
      Pick<
        LibraryGameSelection,
        'mode' | 'autoPlayFirstMove' | 'autoAdvanceOnSuccess' | 'autoRotateBoardOnTurn' | 'woodpeckerEnabled' | 'studyModeEnabled' | 'blindfoldEnabled' | 'blindfoldObservationSeconds' | 'blindfoldShowAfterAutoMove' | 'batchConfig'
      >
    >,
  ): void {
    // Navigation inherits the active game's options. A new launch supplies its own mode and options.
    const reference = overrides?.mode ? null : this.currentLibrarySelection;

    this.onLibraryGameSelected({
      itemId: item.id,
      gameId: targetGame.id,
      gameTitle: this.formatLibraryGameTitle(targetGame, targetIndex),
      mode: overrides?.mode ?? reference?.mode ?? item.mode,
      initialFen: targetGame.initialFen,
      fullUciHistory: targetGame.uciMoves,
      positions: targetGame.positions,
      autoPlayFirstMove: overrides?.autoPlayFirstMove ?? reference?.autoPlayFirstMove ?? false,
      autoAdvanceOnSuccess: overrides?.autoAdvanceOnSuccess ?? reference?.autoAdvanceOnSuccess ?? true,
      autoRotateBoardOnTurn: overrides?.autoRotateBoardOnTurn ?? reference?.autoRotateBoardOnTurn ?? true,
      woodpeckerEnabled: overrides?.woodpeckerEnabled ?? reference?.woodpeckerEnabled ?? false,
      studyModeEnabled: overrides?.studyModeEnabled ?? reference?.studyModeEnabled ?? false,
      blindfoldEnabled: overrides?.blindfoldEnabled ?? reference?.blindfoldEnabled ?? false,
      blindfoldObservationSeconds: overrides?.blindfoldObservationSeconds ?? reference?.blindfoldObservationSeconds ?? 2,
      blindfoldShowAfterAutoMove: overrides?.blindfoldShowAfterAutoMove ?? reference?.blindfoldShowAfterAutoMove ?? false,
      batchConfig: overrides?.batchConfig ?? reference?.batchConfig,
    });
  }


  private observeBoardSize(): void {
    if (this.boardResizeObserver) {
      this.boardResizeObserver.disconnect();
      this.boardResizeObserver = null;
    }

    const boardHost = this.boardHostRef?.nativeElement;
    if (!boardHost || typeof ResizeObserver === 'undefined') {
      return;
    }

    const boardElement = boardHost.querySelector('.board') as HTMLElement | null;
    const measurementTarget = boardElement ?? boardHost;

    const updateBoardSize = (): void => {
      const nextSize = Math.round(measurementTarget.getBoundingClientRect().height);
      this.boardPixelSize.set(nextSize > 0 ? nextSize : 0);
    };

    updateBoardSize();
    this.boardResizeObserver = new ResizeObserver(() => updateBoardSize());
    this.boardResizeObserver.observe(measurementTarget);
  }

  private getPuzzleInitialOrientation(initialFen: string, fullHistory: string[], autoPlayFirstMove: boolean): 'white' | 'black' {
    const preview = new Chess();
    try {
      preview.load(initialFen);
    } catch {
      return this.boardOrientation();
    }

    if (autoPlayFirstMove && fullHistory.length > 0) {
      const firstMove = this.parseUciMove(fullHistory[0]);
      if (firstMove) {
        preview.move(firstMove);
      }
    }

    return preview.turn() === 'w' ? 'white' : 'black';
  }

  private formatLibraryGameTitle(game: PgnLibraryGame, gameIndex: number): string {
    const white = game.white || '?';
    const black = game.black || '?';
    const result = game.result || '*';
    return `Partita ${gameIndex + 1}: ${white} vs ${black} (${result})`;
  }

  private isWoodpeckerEnabledForCurrentSelection(): boolean {
    return this.currentLibrarySelection?.mode === 'puzzle' && this.currentLibrarySelection?.woodpeckerEnabled === true;
  }

  private syncWoodpeckerSessionForSelection(): void {
    if (!this.isWoodpeckerEnabledForCurrentSelection()) {
      this.currentWoodpeckerSessionKey = null;
      this.woodpeckerSession.set(null);
      return;
    }

    const location = this.getCurrentLibraryGameLocation();
    if (!location) {
      this.currentWoodpeckerSessionKey = null;
      this.woodpeckerSession.set(null);
      return;
    }

    const legacyKey = this.getWoodpeckerSessionKey(location.item);
    const key = this.woodpeckerSessionsByKey[legacyKey] ? legacyKey : location.item.id;
    this.currentWoodpeckerSessionKey = key;
    const existing = this.woodpeckerSessionsByKey[key];
    if (existing && existing.gameCount === location.item.games.length) {
      if (existing.resumePuzzleIndex === location.gameIndex) this.woodpeckerSession.set(existing);
      else this.updateWoodpeckerSession({ ...existing, resumePuzzleIndex: location.gameIndex });
      return;
    }

    this.updateWoodpeckerSession({
      cycle: 1,
      targetDays: this.getWoodpeckerInitialTargetDays(location.item),
      cycleStartedAt: Date.now(),
      solvedIndexes: [],
      completed: false,
      gameCount: location.item.games.length,
      resumePuzzleIndex: location.gameIndex,
      failedQueue: [],
      puzzleStatsByIndex: {},
    });
  }

  private updateWoodpeckerSession(nextSession: WoodpeckerSession): void {
    const key = this.currentWoodpeckerSessionKey;
    if (!key) {
      return;
    }

    const normalized: WoodpeckerSession = {
      ...nextSession,
      solvedIndexes: [...new Set(nextSession.solvedIndexes)].sort((a, b) => a - b),
      failedQueue: [...new Set(nextSession.failedQueue)].sort((a, b) => a - b),
      puzzleStatsByIndex: nextSession.puzzleStatsByIndex ?? {},
    };
    this.woodpeckerSessionsByKey = {
      ...this.woodpeckerSessionsByKey,
      [key]: normalized,
    };
    this.woodpeckerSession.set(normalized);
    this.persistWoodpeckerSessions();
  }

  private async initializeLibrary(): Promise<void> {
    try {
      await this.library.load();
    } catch {
      this.showToast(this.i18n.t('ws.toast.libraryLoad'), 'error');
    } finally {
      this.isLibraryReady = true;

    }

    const params = this.route.snapshot.queryParamMap;
    this.syncOpenedLibraryItemFromQuery(params.get('libraryItem'));
    this.tryResumeWoodpeckerFromQuery(params.get('resumeWoodpecker'), params.get('pgnId'), params.get('puzzleIndex'));
    this.tryHandleOnboardingQuery(params.get('onboardingTour'), params.get('onboardingStarter'));
  }

  private allLibraryItems(): PgnLibraryItem[] {
    return [...this.libraryItems(), ...this.famousTacticsItems()];
  }

  private findLibraryItemById(itemId: string): PgnLibraryItem | null {
    return this.allLibraryItems().find((item) => item.id === itemId) ?? null;
  }

  private async persistLibraryItemById(itemId: string): Promise<void> {
    const item = this.libraryItems().find((entry) => entry.id === itemId);
    if (item) {
      await this.persistLibraryItems([item]);
    }
  }

  private async persistLibraryItems(items: PgnLibraryItem[]): Promise<boolean> {
    try {
      await this.library.save(items);
      return true;
    } catch {
      this.showToast(
        this.i18n.t('ws.toast.storageFull'),
        'error',
      );
      return false;
    }
  }

  private persistPositionBookmarks(): void {
    void this.library.persistBookmarks().catch(() => this.showToast(this.i18n.t('ws.bookmark.saveError'), 'error'));
  }

  private loadPuzzlePlayerColors(): void {
    if (typeof localStorage === 'undefined') {
      return;
    }

    try {
      const raw = localStorage.getItem(ChessWorkspaceComponent.PUZZLE_PLAYER_COLORS_STORAGE_KEY);
      const parsed = raw ? (JSON.parse(raw) as unknown) : null;
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        return;
      }

      const restored: Record<string, PuzzlePlayerColor> = {};
      for (const [gameId, color] of Object.entries(parsed)) {
        if (color === 'white' || color === 'black') {
          restored[gameId] = color;
        }
      }
      this.puzzlePlayerColorByGameId.set(restored);
    } catch {
      this.puzzlePlayerColorByGameId.set({});
    }
  }

  private persistPuzzlePlayerColors(): void {
    if (typeof localStorage === 'undefined') {
      return;
    }

    try {
      localStorage.setItem(ChessWorkspaceComponent.PUZZLE_PLAYER_COLORS_STORAGE_KEY, JSON.stringify(this.puzzlePlayerColorByGameId()));
    } catch {
      this.showToast(this.i18n.t('ws.toast.saveFailed'), 'error');
    }
  }

  private loadWoodpeckerSessions(): void {
    if (typeof localStorage === 'undefined') {
      return;
    }

    try {
      const raw = localStorage.getItem(ChessWorkspaceComponent.WOODPECKER_STORAGE_KEY);
      if (!raw) {
        return;
      }

      const parsed = JSON.parse(raw) as Record<string, unknown>;
      if (!parsed || typeof parsed !== 'object') {
        return;
      }

      const restored: Record<string, WoodpeckerSession> = {};
      for (const [key, value] of Object.entries(parsed)) {
        const normalized = this.normalizeWoodpeckerSession(value);
        if (normalized) {
          restored[key] = normalized;
        }
      }
      this.woodpeckerSessionsByKey = restored;
    } catch {
      this.woodpeckerSessionsByKey = {};
    }
  }

  private persistWoodpeckerSessions(): void {
    if (typeof localStorage === 'undefined') {
      return;
    }

    try {
      this.daily.refresh();
      localStorage.setItem(ChessWorkspaceComponent.WOODPECKER_STORAGE_KEY, JSON.stringify(this.woodpeckerSessionsByKey));
    } catch {
      this.showToast(this.i18n.t('ws.toast.saveFailed'), 'error');
    }
  }

  private normalizeWoodpeckerSession(value: unknown): WoodpeckerSession | null {
    if (!value || typeof value !== 'object') {
      return null;
    }

    const candidate = value as Partial<WoodpeckerSession>;
    const cycle = this.clamp(Number(candidate.cycle ?? 1), 1, ChessWorkspaceComponent.WOODPECKER_MAX_CYCLES);
    const targetDays = Math.max(1, Math.trunc(Number(candidate.targetDays ?? ChessWorkspaceComponent.WOODPECKER_INITIAL_TARGET_DAYS)));
    const cycleStartedAt = Number(candidate.cycleStartedAt ?? Date.now());
    const gameCount = Math.max(0, Math.trunc(Number(candidate.gameCount ?? 0)));
    const solvedIndexes = Array.isArray(candidate.solvedIndexes)
      ? candidate.solvedIndexes
          .map((entry) => Math.trunc(Number(entry)))
          .filter((entry) => Number.isFinite(entry) && entry >= 0 && entry < gameCount)
      : [];
    const failedQueue = Array.isArray(candidate.failedQueue)
      ? candidate.failedQueue
          .map((entry) => Math.trunc(Number(entry)))
          .filter((entry) => Number.isFinite(entry) && entry >= 0 && entry < gameCount)
      : [];
    const puzzleStatsByIndex =
      candidate.puzzleStatsByIndex && typeof candidate.puzzleStatsByIndex === 'object'
        ? (candidate.puzzleStatsByIndex as Record<string, WoodpeckerPuzzleStats>)
        : {};

    return {
      cycle,
      targetDays,
      cycleStartedAt: Number.isFinite(cycleStartedAt) ? cycleStartedAt : Date.now(),
      solvedIndexes: [...new Set(solvedIndexes)].sort((a, b) => a - b),
      resumePuzzleIndex: validWoodpeckerCursor(candidate.resumePuzzleIndex, gameCount),
      completed: candidate.completed === true,
      gameCount,
      failedQueue: [...new Set(failedQueue)].sort((a, b) => a - b),
      puzzleStatsByIndex,
    };
  }

  private getWoodpeckerSessionKey(item: PgnLibraryItem): string {
    return woodpeckerKey(item);
  }

  private hasWoodpeckerSessionForItem(item: PgnLibraryItem): boolean {
    return this.getWoodpeckerSessionForItem(item) !== null;
  }

  private getWoodpeckerSessionForItem(item: PgnLibraryItem): WoodpeckerSession | null {
    const legacyKey = this.getWoodpeckerSessionKey(item);
    const legacySession = this.woodpeckerSessionsByKey[legacyKey];
    if (legacySession && legacySession.gameCount > 0) {
      return legacySession;
    }

    const directSession = this.woodpeckerSessionsByKey[item.id];
    if (directSession && directSession.gameCount > 0) {
      return directSession;
    }

    return null;
  }

  private resumePuzzleIndexFromSession(session: WoodpeckerSession | null): number | null {
    if (!session || session.completed || session.gameCount <= 0) {
      return null;
    }

    if (session.resumePuzzleIndex !== undefined) return session.resumePuzzleIndex;
    if (session.solvedIndexes.length > 0) {
      const highestSolved = Math.max(...session.solvedIndexes);
      return this.clamp(highestSolved + 1, 0, Math.max(0, session.gameCount - 1));
    }

    return 0;
  }

  private getWoodpeckerInitialTargetDays(item: PgnLibraryItem): number {
    return this.getNormalizedTargetDays(item.woodpeckerInitialTargetDays);
  }

  private getNormalizedTargetDays(value: unknown): number {
    const numeric = Number(value);
    if (!Number.isFinite(numeric)) {
      return ChessWorkspaceComponent.WOODPECKER_INITIAL_TARGET_DAYS;
    }

    return Math.max(1, Math.trunc(numeric));
  }

  private hashText(value: string): string {
    let hash = 0;
    for (let i = 0; i < value.length; i += 1) {
      hash = (hash << 5) - hash + value.charCodeAt(i);
      hash |= 0;
    }

    return Math.abs(hash).toString(36);
  }

  private canHandleLibrarySwipe(): boolean {
    return !this.guessGame() && !this.guessEvalGame() && this.activeView() === 'analysis' && this.currentLibrarySelection !== null && !this.isWorkspaceOverlayOpen();
  }

  private syncOpenedLibraryItemFromQuery(rawItemId: string | null): void {
    if (!rawItemId) {
      this.libraryOpenedItemId.set(null);
      return;
    }

    if (!this.isLibraryReady) {
      return;
    }

    const itemExists = Boolean(this.findLibraryItemById(rawItemId));
    if (!itemExists) {
      this.libraryOpenedItemId.set(null);
      void this.router.navigate([], {
        relativeTo: this.route,
        queryParams: { libraryItem: null },
        queryParamsHandling: 'merge',
        replaceUrl: true,
      });
      return;
    }

    this.libraryTab = this.famousTacticsItems().some(item => item.id === rawItemId) ? 'famous-tactics' : 'pgn';
    this.libraryOpenedItemId.set(rawItemId);
  }

  private syncViewFromRoute(rawView: string | null): void {
    const parsedView = this.parseRouteView(rawView);
    if (!parsedView) {
      if (this.router.url !== '/analysis') {
        void this.router.navigate(['/analysis'], { replaceUrl: true });
      }
      return;
    }

    this.applyViewState(parsedView);
  }

  private parseRouteView(rawView: string | null): AppView | null {
    if (rawView === 'analysis' || rawView === 'library' || rawView === 'settings') {
      return rawView;
    }

    return null;
  }

  private applyViewState(view: AppView): void {
    if (view !== 'analysis') {
      this.guessGame.set(null);
      this.guessEvalGame.set(null);
    }
    const entering = view === 'analysis' && this.activeView() !== view;
    const leavingPuzzle = this.activeView() === 'analysis' && view !== 'analysis' && this.isPuzzleMode();
    this.activeView.set(view);
    if (leavingPuzzle) {
      this.onboarding.cancelTour();
      this.resumePractice();
      this.recap.set('');
      this.resetBoard();
    }
    this.closeLibraryGamePicker(false);
    if (view !== 'analysis') {
      this.libraryGameDetails.set(null);
    }

    if (view === 'analysis') {
      const params = this.route.snapshot.queryParamMap;
      if (!this.isPuzzleMode() && params.get('onboardingTour') !== '1' && params.get('onboardingStarter') !== '1') {
        this.onboarding.completeMilestone('analysis-visited');
      }
      if (entering) {
        this.stockfish.init();
        this.analyzePosition();
      }
      setTimeout(() => this.observeBoardSize());
    } else {
      this.stopEngine();
    }
  }

  openLibraryGameDetails(): void {
    const location = this.getCurrentLibraryGameLocation();
    const game = location?.item.games[location.gameIndex];
    this.libraryGameDetails.set(Object.entries(game?.headers ?? {}));
  }

  openLibraryGamePicker(): void {
    const location = this.getCurrentLibraryGameLocation();
    if (!location || location.item.games.length === 0) {
      return;
    }

    this.libraryPickerTriggerElement = document.activeElement as HTMLElement | null;
    this.libraryGameFilter.set('');
    this.isLibraryGamePickerOpen.set(true);
    setTimeout(() => document.querySelector<HTMLElement>('#library-game-picker .library-picker-close')?.focus());
  }

  private resetTouchState(): void {
    this.touchStartX = null;
    this.touchStartY = null;
    this.touchStartedOnBoard = false;
  }

  private getCurrentLibraryGameLocation(): { item: PgnLibraryItem; gameIndex: number } | null {
    const selection = this.currentLibrarySelection;
    if (!selection) {
      return null;
    }

    const item = this.findLibraryItemById(selection.itemId);
    if (!item) {
      return null;
    }

    const gameIndex = item.games.findIndex((game) => game.id === selection.gameId);
    if (gameIndex === -1) {
      return null;
    }

    return { item, gameIndex };
  }

  private isPuzzleActive(): boolean {
    return this.isPuzzleMode() && !this.isPuzzleSurrendered();
  }

  private getLegalDestinations(): Map<Key, Key[]> {
    const destinations = new Map<Key, Key[]>();

    for (const move of this.chess.moves({ verbose: true })) {
      const from = move.from as Key;
      const to = move.to as Key;

      const fromMoves = destinations.get(from);
      if (fromMoves) {
        fromMoves.push(to);
      } else {
        destinations.set(from, [to]);
      }
    }

    return destinations;
  }

  private handleEngineEvent(event: StockfishEvent): void {
    if (event.type === 'error') {
      this.evalLabel.set(event.message);
      this.bestMoveArrow.set(null);
      this.isAnalyzing.set(false);
      return;
    }

    if (event.type === 'bestmove') {
      this.bestMove.set(event.bestMove);
      this.refreshBestMoveArrow();
      this.isAnalyzing.set(false);
      return;
    }

    this.lines.set(event.lines);
    const firstLine = event.lines[0];
    if (!firstLine) {
      this.primaryScore.set(null);
      this.evalLabel.set('-');
      return;
    }

    this.primaryScore.set(firstLine.score);
    this.evalLabel.set(formatCoachScore(firstLine.score));
  }

  private refreshBestMoveArrow(): void {
    if (!this.settings().multiPvArrows || this.isEngineHidden()) {
      this.bestMoveArrow.set(null);
      return;
    }

    const parsed = this.parseUciMove(this.bestMove());
    if (!parsed) {
      this.bestMoveArrow.set(null);
      return;
    }

    this.bestMoveArrow.set({ from: parsed.from, to: parsed.to });
  }

  private rebuildPositionFromHistory(targetCursor: number): void {
    const history = this.moveHistory();
    const safeTarget = this.clamp(targetCursor, 0, history.length);

    try {
      this.chess.load(this.historyInitialFen);
    } catch {
      this.chess.reset();
      this.historyInitialFen = ChessWorkspaceComponent.STARTING_FEN;
    }

    const replayedMoves: string[] = [];
    for (let i = 0; i < safeTarget; i += 1) {
      const parsedMove = this.parseUciMove(history[i]);
      if (!parsedMove) {
        break;
      }

      const result = this.chess.move(parsedMove);
      if (!result) {
        break;
      }

      replayedMoves.push(this.toUci(result.from as Key, result.to as Key, result.promotion));
    }

    if (replayedMoves.length < safeTarget) {
      this.moveHistory.set(replayedMoves);
      this.moveCursor.set(replayedMoves.length);
      this.syncGameState();
      return;
    }

    this.moveCursor.set(safeTarget);
    this.refreshVariationSignals(safeTarget);
    this.syncGameState();
  }

  private setAnalysisTree(root: PgnMoveNode, targetNodeId?: string, cursor = 0): void {
    this.analysisTreeRoot = root;
    this.activeTreeLine = activeLineForNode(root, targetNodeId ?? root.id);
    this.refreshVariationSignals(cursor);
  }

  private refreshVariationSignals(cursor: number): void {
    if (this.isPuzzleMode()) {
      this.isInVariation.set(false);
      this.variationsByPly.set({});
      return;
    }
    const current = this.activeTreeLine[cursor] ?? this.analysisTreeRoot;
    this.isInVariation.set(!isNodeOnMainline(this.analysisTreeRoot, current.id));
    this.variationsByPly.set(variationsAlongLine(this.activeTreeLine));
  }

  private parseUciMove(uci: string): { from: Key; to: Key; promotion?: 'q' | 'r' | 'b' | 'n' } | null {
    if (uci.length < 4) {
      return null;
    }

    const from = uci.slice(0, 2) as Key;
    const to = uci.slice(2, 4) as Key;
    const promoChar = uci.slice(4, 5).toLowerCase();
    const promotion =
      promoChar === 'q' || promoChar === 'r' || promoChar === 'b' || promoChar === 'n'
        ? (promoChar as 'q' | 'r' | 'b' | 'n')
        : undefined;

    return {
      from,
      to,
      promotion,
    };
  }

  private toUci(from: Key, to: Key, promotion?: string): string {
    return `${from}${to}${promotion ?? ''}`;
  }

  private toSanHistory(initialFen: string, uciHistory: string[]): string[] {
    const replay = new Chess();

    try {
      if (initialFen === ChessWorkspaceComponent.STARTING_FEN) {
        replay.reset();
      } else {
        replay.load(initialFen);
      }
    } catch {
      replay.reset();
    }

    const sanMoves: string[] = [];
    for (const uci of uciHistory) {
      const parsedMove = this.parseUciMove(uci);
      if (!parsedMove) {
        sanMoves.push(uci);
        continue;
      }

      try {
        sanMoves.push(replay.move(parsedMove).san);
      } catch {
        return sanMoves.concat(uciHistory.slice(sanMoves.length));
      }
    }

    return sanMoves;
  }

  private syncCurrentPgnComment(): void {
    const cursor = this.moveCursor();
    if (!this.isPuzzleMode()) {
      const treeComment = this.activeTreeLine[cursor]?.comment?.trim();
      if (treeComment) {
        this.currentPgnComment.set(treeComment);
        return;
      }
      if (this.isInVariation()) {
        this.currentPgnComment.set('');
        return;
      }
    } else if (this.isStudyMode()) {
      const studyComment = this.studyMainlineNodes()[cursor]?.comment?.trim();
      if (studyComment) {
        this.currentPgnComment.set(studyComment);
        return;
      }
    }

    const selection = this.currentLibrarySelection;
    if (!selection) {
      this.currentPgnComment.set('');
      return;
    }

    const currentPosition =
      selection.positions[cursor]?.ply === cursor ? selection.positions[cursor] : selection.positions.find((position) => position.ply === cursor);
    const nextComment = currentPosition?.comment?.trim() ?? '';
    this.currentPgnComment.set(nextComment);
  }

  private clamp(value: number, min: number, max: number): number {
    if (!Number.isFinite(value)) {
      return min;
    }

    return Math.max(min, Math.min(max, Math.trunc(value)));
  }
}
