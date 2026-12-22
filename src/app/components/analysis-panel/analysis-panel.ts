import { Component, EventEmitter, HostListener, Input, Output, inject } from '@angular/core';
import { I18nService } from '../../i18n/i18n.service';
import type { EngineLine, EngineScore } from '../../models/engine.models';
import type { PuzzlePlayerColor } from '../../models/library.models';
import type { AnalysisVariationChoice } from '../../utils/analysis-tree';
import { CoachToolsComponent, type CoachTool } from '../coach-tools/coach-tools';
import { EvalGuessCardComponent } from '../eval-guess-card/eval-guess-card';
import { AppIconComponent } from '../ui/app-icon/app-icon';
import { AppBottomSheetComponent } from '../ui/app-bottom-sheet/app-bottom-sheet';
import { AppDialogComponent } from '../ui/app-dialog/app-dialog';

import { RefutationStripComponent } from '../refutation-strip/refutation-strip';
import {
  StudyGuideCardComponent,
  type StudyCommentStage,
  type StudyThreatStatus,
} from '../study-guide-card/study-guide-card';
import type { Mistake } from '../../services/refutation.service';
import type { BoardShape } from '../../utils/pgn-annotations';
import type { ProgressiveHint } from '../../utils/board-coach';
import type {
  CommentToken,
  StudyAuthorMistake,
  StudyVariationChip,
  StudyVariationPreview,
} from '../../utils/study-helpers';

export interface AnalysisLine {
  line: EngineLine;
  sanMoves: string[];
}

export interface LineMoveSelection {
  line: EngineLine;
  moveIndex: number;
}

export type { PositionBookmark } from '../../models/library.models';

interface MoveEntry {
  index: number;
  text: string;
}

interface MoveRow {
  moveNumber: number;
  white: MoveEntry | null;
  black: MoveEntry | null;
}

@Component({
  selector: 'app-analysis-panel',
  imports: [CoachToolsComponent, EvalGuessCardComponent, RefutationStripComponent, StudyGuideCardComponent, AppIconComponent, AppBottomSheetComponent, AppDialogComponent],
  templateUrl: './analysis-panel.html',
  styleUrl: './analysis-panel.scss',
})
export class AnalysisPanelComponent {
  protected readonly i18n = inject(I18nService);
  private static nextInstanceId = 0;

  readonly instanceId = `analysis-panel-${AnalysisPanelComponent.nextInstanceId++}`;

  @Output() refutationVisibility = new EventEmitter<boolean>();
  @Input() puzzleCompleted = false;
  @Input() mistake: Mistake | null = null;
  @Output() gameReview = new EventEmitter<void>();
  @Output() analyzePuzzle = new EventEmitter<void>();
  @Output() playPosition = new EventEmitter<void>();
  @Input() isAnalyzing = false;
  @Input() bestMove = '-';
  @Input() evalLabel = '-';
  @Input() fen = '';
  @Input() depth = 8;
  @Input() multiPv = 1;
  @Input() skillLevel = 20;
  @Input() showEvalBar = true;
  @Input() isSettingsOpen = false;
  isEngineLinesExpanded = false;

  @Input() lines: AnalysisLine[] = [];
  @Input() libraryGameTitle = '';
  @Input() showGameContext = true;
  @Input() canGoBack = false;
  @Input() canGoForward = false;
  @Input() canGoPreviousGame = false;
  @Input() canGoNextGame = false;
  @Input() showEngineArea = true;
  @Input() showMoveArea = true;
  @Input() showMoveList = true;
  @Input() moveListMaxHeight = 0;
  @Input() moves: string[] = [];
  @Input() moveCursor = 0;
  @Input() isInVariation = false;
  @Input() variationsByPly: Record<number, AnalysisVariationChoice[]> = {};
  @Input() pgnComment = '';
  @Input() showPgnComment = false;
  @Input() studyMode = false;
  @Input() studyCommentStage: StudyCommentStage = 'none';
  @Input() studyCommentTokens: CommentToken[] = [];
  @Input() studyNagSymbol = '';
  @Input() studyHasBoardAnnotations = false;
  @Input() studyThemes: string[] = [];
  @Input() studyShowThemes = true;
  @Input() studyAwaitingContinue = false;
  @Input() studyShowVulnerable = false;
  @Input() studyShowInactive = false;
  @Input() studyShowKingZone = false;
  @Input() studyShowPieceFocus = false;
  @Input() studyCoachSummary = '';
  @Input() studyAuthorMistake: StudyAuthorMistake | null = null;
  @Input() studyVariationChips: StudyVariationChip[] = [];
  @Input() studyVariationPreview: StudyVariationPreview | null = null;
  @Input() studyProgressiveHint: ProgressiveHint | null = null;
  @Input() studyThreatStatus: StudyThreatStatus = 'idle';
  @Input() studyThreatSummary = '';
  @Input() studyCoachDisabledReason = '';
  @Input() studyWoodpeckerStatsNote = '';
  @Input() coachOpen = false;
  @Input() coachTool: CoachTool | null = null;
  @Input() coachSummary = '';
  @Input() coachKingTarget: 'white' | 'black' = 'black';
  @Input() evalGuessOpen = false;
  @Input() evalGuessLines: EngineLine[] = [];
  @Input() evalGuessPvSan: string[] = [];
  @Input() evalGuessLoading = false;
  @Input() fenFeedback = '';
  @Input() pgnFeedback = '';
  @Input() hideEngine = false;
  @Input() puzzleMessage = '';
  @Input() showSurrender = false;
  @Input() showPuzzleSkipMove = false;
  @Input() showPuzzleHint = false;
  @Input() showBlindfoldControl = false;
  @Input() canRevealBlindfold = false;
  @Input() showWoodpeckerInfo = false;
  @Input() woodpeckerCycleLabel = '';
  @Input() woodpeckerProgressLabel = '';
  @Input() woodpeckerTargetLabel = '';
  @Input() woodpeckerDayLabel = '';
  @Input() woodpeckerCalendarLabel = '';
  @Input() boardOrientation: 'white' | 'black' = 'white';
  @Input() turnColor: 'white' | 'black' = 'white';
  @Input() showBestMoveArrow = false;
  @Input() showLibraryGameNavigation = false;
  @Input() showLibraryGamePicker = false;
  @Input() showBatchDrillInfo = false;
  @Input() batchDrillProgressLabel = '';
  @Input() showPuzzlePlayerColor = false;
  @Input() puzzlePlayerColor: PuzzlePlayerColor = 'auto';

  isEngineSettingsOpen = false;
  isQuickMenuOpen = false;
  isWoodpeckerInfoModalOpen = false;
  isBookmarkModalOpen = false;

  @Output() readonly analyze = new EventEmitter<void>();
  @Output() readonly reset = new EventEmitter<void>();
  @Output() readonly depthChanged = new EventEmitter<number>();
  @Output() readonly multiPvChanged = new EventEmitter<number>();
  @Output() readonly skillLevelChanged = new EventEmitter<number>();
  @Output() readonly toggleEvalBar = new EventEmitter<void>();
  @Output() readonly firstMove = new EventEmitter<void>();
  @Output() readonly previousMove = new EventEmitter<void>();
  @Output() readonly nextMove = new EventEmitter<void>();
  @Output() readonly lastMove = new EventEmitter<void>();
  @Output() readonly previousGame = new EventEmitter<void>();
  @Output() readonly nextGame = new EventEmitter<void>();
  @Output() readonly moveJumpRequested = new EventEmitter<number>();
  @Output() readonly variationSelected = new EventEmitter<string>();
  @Output() readonly returnToMainlineRequested = new EventEmitter<void>();
  @Output() readonly lineSelected = new EventEmitter<LineMoveSelection>();
  @Output() readonly fenApplied = new EventEmitter<string>();
  @Output() readonly pgnApplied = new EventEmitter<string>();
  @Output() readonly surrenderPuzzle = new EventEmitter<void>();
  @Output() readonly skipPuzzleMove = new EventEmitter<void>();
  @Output() readonly hintPuzzleMove = new EventEmitter<void>();
  @Output() readonly revealBlindfoldPieces = new EventEmitter<void>();
  @Output() readonly rotateBoard = new EventEmitter<void>();
  @Output() readonly bestMoveArrowToggled = new EventEmitter<boolean>();
  @Output() readonly savePositionBookmark = new EventEmitter<{ title: string; note: string }>();
  @Output() readonly copyFenRequested = new EventEmitter<void>();
  @Output() readonly copyPgnRequested = new EventEmitter<void>();
  @Output() readonly exportPgnRequested = new EventEmitter<void>();
  @Output() readonly boardEditorRequested = new EventEmitter<void>();
  @Output() readonly openLibraryGamePickerRequested = new EventEmitter<void>();
  @Output() readonly shuffleBatch = new EventEmitter<void>();
  @Output() readonly puzzlePlayerColorChanged = new EventEmitter<PuzzlePlayerColor>();
  @Output() readonly studyContinueRequested = new EventEmitter<void>();
  @Output() readonly studyToggleVulnerable = new EventEmitter<void>();
  @Output() readonly coachToggled = new EventEmitter<void>();
  @Output() readonly coachToolSelected = new EventEmitter<CoachTool | null>();
  @Output() readonly coachKingTargetChanged = new EventEmitter<'white' | 'black'>();
  @Output() readonly evalGuessToggled = new EventEmitter<boolean>();
  @Output() readonly evalGuessRevealedChange = new EventEmitter<boolean>();
  @Output() readonly evalGuessPvSelected = new EventEmitter<number>();
  @Output() readonly evalGuessGameRequested = new EventEmitter<void>();
  @Output() readonly studyToggleInactive = new EventEmitter<void>();
  @Output() readonly studyToggleKingZone = new EventEmitter<void>();
  @Output() readonly studyTogglePieceFocus = new EventEmitter<void>();
  @Output() readonly studyToggleThreat = new EventEmitter<void>();
  @Output() readonly studyToggleThemes = new EventEmitter<void>();
  @Output() readonly studyReferenceHover = new EventEmitter<BoardShape[]>();
  @Output() readonly studyOpenVariation = new EventEmitter<string>();
  @Output() readonly studyStepVariation = new EventEmitter<number>();
  @Output() readonly studyCloseVariation = new EventEmitter<void>();

  onPuzzlePlayerColorChange(event: Event): void {
    this.puzzlePlayerColorChanged.emit((event.target as HTMLSelectElement).value as PuzzlePlayerColor);
    this.isQuickMenuOpen = false;
  }

  toggleEngineSettings(): void {
    this.isEngineSettingsOpen = !this.isEngineSettingsOpen;
  }

  closeEngineSettings(): void {
    this.isEngineSettingsOpen = false;
  }

  toggleEngineLines(): void {
    this.isEngineLinesExpanded = !this.isEngineLinesExpanded;
  }

  toggleQuickMenu(): void {
    this.isQuickMenuOpen = !this.isQuickMenuOpen;
  }

  openWoodpeckerInfoModal(): void {
    this.isWoodpeckerInfoModalOpen = true;
  }

  closeWoodpeckerInfoModal(): void {
    this.isWoodpeckerInfoModalOpen = false;
  }

  openBookmarkModal(): void {
    this.isQuickMenuOpen = false;
    this.isBookmarkModalOpen = true;
  }

  closeBookmarkModal(): void {
    this.isBookmarkModalOpen = false;
  }

  @HostListener('document:keydown.escape', ['$event'])
  onEscapeKey(event: Event): void {
    if (this.isBookmarkModalOpen) {
      event.preventDefault();
      this.closeBookmarkModal();
      return;
    }

    if (this.isWoodpeckerInfoModalOpen) {
      event.preventDefault();
      this.closeWoodpeckerInfoModal();
      return;
    }

    if (this.isEngineSettingsOpen) {
      event.preventDefault();
      this.closeEngineSettings();
      return;
    }

    if (this.isQuickMenuOpen) {
      event.preventDefault();
      this.isQuickMenuOpen = false;
    }
  }

  onRotateBoardFromQuickMenu(): void {
    this.rotateBoard.emit();
    this.isQuickMenuOpen = false;
  }

  onDepthInput(event: Event): void {
    const value = Number((event.target as HTMLInputElement).value);
    if (Number.isFinite(value)) {
      this.depthChanged.emit(value);
    }
  }

  onMultiPvInput(event: Event): void {
    const value = Number((event.target as HTMLInputElement).value);
    if (Number.isFinite(value)) {
      this.multiPvChanged.emit(value);
    }
  }

  onSkillLevelInput(event: Event): void {
    const value = Number((event.target as HTMLInputElement).value);
    if (Number.isFinite(value)) {
      this.skillLevelChanged.emit(value);
    }
  }

  lineHeader(line: EngineLine): string {
    return `${this.formatScore(line.score)} | d${line.depth}`;
  }

  selectLineMove(line: EngineLine, moveIndex: number): void {
    this.lineSelected.emit({ line, moveIndex });
  }

  jumpToMove(ply: number): void {
    this.moveJumpRequested.emit(ply);
  }

  moveLabel(move: string, index: number): string {
    const moveNumber = Math.floor(index / 2) + 1;
    const prefix = index % 2 === 0 ? `${moveNumber}.` : `${moveNumber}...`;
    return `${prefix} ${move}`;
  }

  onFenSubmit(event: Event, rawFen: string): void {
    event.preventDefault();
    this.fenApplied.emit(rawFen);
  }

  onPgnSubmit(event: Event, rawPgn: string): void {
    event.preventDefault();
    this.pgnApplied.emit(rawPgn);
  }

  onSaveBookmark(event: Event, titleInput: HTMLInputElement, noteInput: HTMLTextAreaElement): void {
    event.preventDefault();
    const title = titleInput.value.trim();
    const note = noteInput.value.trim();
    this.savePositionBookmark.emit({ title, note });
    titleInput.value = '';
    noteInput.value = '';
    this.closeBookmarkModal();
  }

  onBestMoveArrowChange(event: Event): void {
    this.bestMoveArrowToggled.emit((event.target as HTMLInputElement).checked);
  }

  onHideEvalBarChange(event: Event): void {
    const shouldHide = (event.target as HTMLInputElement).checked;
    const isHidden = !this.showEvalBar;

    if (shouldHide !== isHidden) {
      this.toggleEvalBar.emit();
    }
  }

  moveRows(): MoveRow[] {
    const rows: MoveRow[] = [];

    for (let index = 0; index < this.moves.length; index += 2) {
      rows.push({
        moveNumber: Math.floor(index / 2) + 1,
        white: {
          index,
          text: this.moves[index],
        },
        black:
          index + 1 < this.moves.length
            ? {
                index: index + 1,
                text: this.moves[index + 1],
              }
            : null,
      });
    }

    return rows;
  }

  isMovePlayed(index: number): boolean {
    return index < this.moveCursor;
  }

  isMoveActive(index: number): boolean {
    return index + 1 === this.moveCursor;
  }

  rowVariations(row: MoveRow): AnalysisVariationChoice[] {
    const list: AnalysisVariationChoice[] = [];
    if (row.white && this.variationsByPly[row.white.index]) {
      list.push(...this.variationsByPly[row.white.index]);
    }
    if (row.black && this.variationsByPly[row.black.index]) {
      list.push(...this.variationsByPly[row.black.index]);
    }
    return list;
  }

  private formatScore(score: EngineScore): string {
    if (score.type === 'mate') {
      return `M${score.value}`;
    }

    const pawns = score.value / 100;
    return `${pawns >= 0 ? '+' : ''}${pawns.toFixed(2)}`;
  }
}
