import { exportDocument } from '../../utils/document-export';
import { ChangeDetectionStrategy, Component, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { Chess } from 'chess.js';
import type { Key } from 'chessground/types';
import type { EngineScore } from '../../models/engine.models';
import type { SparringConfig } from '../../models/sparring.models';
import { SoundService } from '../../services/sound.service';
import { StockfishService } from '../../services/stockfish.service';
import { I18nService, type TranslationKey } from '../../i18n/i18n.service';
import {
  analyzeCoachLocal,
  buildAssistedLineResult,
  buildInCheckThreat,
  buildThreatLineResult,
  flipFenForNullMove,
} from '../../utils/board-coach';
import type { BoardShape } from '../../utils/pgn-annotations';
import { asCentipawns } from '../../utils/training-chess';
import { STARTING_FEN } from '../../utils/pgn-parser';
import { CoachToolsComponent, type CoachTool } from '../coach-tools/coach-tools';
import { TrainingBoardComponent } from '../training-board/training-board';
import type { BoardMove } from '../chess-board/chess-board';
import { EvalBarComponent } from '../eval-bar/eval-bar';
import { AppBottomSheetComponent } from '../ui/app-bottom-sheet/app-bottom-sheet';
import { AppIconComponent } from '../ui/app-icon/app-icon';
import { MaterialBarComponent } from '../ui/material-bar/material-bar';

export interface EloPreset {
  elo: number | null;
  labelKey: TranslationKey;
  short: string;
}

interface MoveRow {
  moveNumber: number;
  white?: { index: number; text: string };
  black?: { index: number; text: string };
}

interface PlySnapshot {
  fen: string;
  san: string;
  lastMove: [Key, Key] | null;
}

export const PVE_ELO_MIN = 600;
export const PVE_ELO_MAX = 3000;
export const PVE_ELO_STEP = 50;

export const PVE_ELO_PRESETS: EloPreset[] = [
  { elo: 800, labelKey: 'pve.tier.beginner', short: '800' },
  { elo: 1100, labelKey: 'pve.tier.casual', short: '1100' },
  { elo: 1400, labelKey: 'pve.tier.club', short: '1400' },
  { elo: 1700, labelKey: 'pve.tier.intermediate', short: '1700' },
  { elo: 2000, labelKey: 'pve.tier.expert', short: '2000' },
  { elo: 2300, labelKey: 'pve.tier.master', short: '2300' },
  { elo: 2600, labelKey: 'pve.tier.gm', short: '2600' },
  { elo: null, labelKey: 'pve.tier.max', short: 'MAX' },
];

export function resolveStockfishStrength(elo: number | null): {
  skillLevel: number;
  moveTimeMs: number;
  depth: number;
  elo?: number;
} {
  if (elo === null) {
    return { skillLevel: 20, moveTimeMs: 1500, depth: 30 };
  }
  const clamped = Math.max(PVE_ELO_MIN, Math.min(PVE_ELO_MAX, Math.round(elo)));
  if (clamped < 1320) {
    if (clamped <= 750) return { skillLevel: 0, moveTimeMs: 60, depth: 1, elo: clamped };
    if (clamped <= 950) return { skillLevel: 0, moveTimeMs: 80, depth: 2, elo: clamped };
    if (clamped <= 1150) return { skillLevel: 1, moveTimeMs: 120, depth: 4, elo: clamped };
    return { skillLevel: 3, moveTimeMs: 180, depth: 6, elo: clamped };
  }
  const t = (clamped - 1320) / (PVE_ELO_MAX - 1320);
  const moveTimeMs = Math.round(250 + t * 850);
  return { skillLevel: 20, moveTimeMs, depth: 30, elo: clamped };
}

export function eloTierKey(elo: number | null): TranslationKey {
  if (elo === null) return 'pve.tier.max';
  if (elo <= 950) return 'pve.tier.beginner';
  if (elo <= 1300) return 'pve.tier.casual';
  if (elo <= 1650) return 'pve.tier.club';
  if (elo <= 1950) return 'pve.tier.intermediate';
  if (elo <= 2250) return 'pve.tier.expert';
  if (elo <= 2550) return 'pve.tier.master';
  return 'pve.tier.gm';
}

@Component({
  selector: 'app-play-vs-engine',
  imports: [TrainingBoardComponent, FormsModule, EvalBarComponent, AppBottomSheetComponent, AppIconComponent, MaterialBarComponent, CoachToolsComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './play-vs-engine.scss',
  template: `
    <main id="main-content" class="layout-shell" tabindex="-1">
      <header class="app-topbar">
        <div class="topbar-main">
          <button type="button" class="ui-icon-btn" [attr.aria-label]="i18n.t('common.back')" [title]="i18n.t('common.back')" (click)="back()">
            <app-icon name="arrow-left"></app-icon>
          </button>
          <div class="topbar-title-wrap">
            <p class="topbar-kicker">{{ i18n.t('pve.kicker') }}</p>
            <h1>{{ config.title || i18n.t('library.sheet.playStockfish') }}</h1>
            <p class="topbar-context">
              {{ ratingSummary() }} · {{ goalLabel() }}
            </p>
          </div>
        </div>
        <div class="topbar-tools">
          <span class="topbar-turn" [class.black]="displayTurn() === 'b'"
            [attr.title]="i18n.t('analysis.turn', { color: displayTurn() === 'w' ? i18n.t('common.white') : i18n.t('common.black') })">
            <span class="topbar-turn-dot" aria-hidden="true"></span>
            <span aria-hidden="true">{{ displayTurn() === 'w' ? i18n.t('ws.turnShortWhite') : i18n.t('ws.turnShortBlack') }}</span>
            <span class="sr-only">{{ i18n.t('analysis.turn', { color: displayTurn() === 'w' ? i18n.t('common.white') : i18n.t('common.black') }) }}</span>
          </span>
          <p class="topbar-engine" [class.thinking]="busy()" [class.ended]="!!end()" aria-live="polite">
            {{ selectedElo() === null ? 'SF 17' : selectedElo() + ' Elo' }}
          </p>
        </div>
      </header>

      <div class="content-area">
        <section class="poc-shell">
          <section class="board-section">
            <app-material-bar [fen]="displayFen()" [color]="boardOrientation() === 'white' ? 'black' : 'white'" [showLabel]="true" />
            <div class="board-stage">
              <app-eval-bar [score]="score()" [hidden]="!showEval" />
              <app-training-board class="board-host"
                [fen]="displayFen()"
                [enabled]="!setup() && !busy() && !end() && isAtLivePosition() && playerTurn()"
                [orientation]="boardOrientation()"
                [suggestion]="isAtLivePosition() && !activeCoachTool() ? hint() : undefined"
                [studyShapes]="studyBoardShapes()"
                [lastMove]="displayLastMove()"
                (moved)="play($event)"
                (squareSelected)="onBoardSquareSelected($event)"
              />
            </div>
            <app-material-bar [fen]="displayFen()" [color]="boardOrientation()" [showLabel]="true" />
          </section>

          <section class="pve-engine-region">
            <section class="pv-list">
              <div class="pv-list-header">
                <div class="header-left">
                  <h2>Stockfish</h2>
                  <span class="engine-state" [class.analyzing]="busy()" [class.ended]="!!end()" aria-live="polite">
                    @if (busy()) {
                      <span class="engine-spinner" aria-hidden="true"></span>
                    }
                    {{ end() ? i18n.t('pve.statusEnded') : busy() ? i18n.t('pve.statusThinking') : i18n.t('pve.statusReady') }}
                  </span>
                </div>
                <button type="button" class="engine-cog" [attr.aria-label]="i18n.t('pve.newGame')" [title]="i18n.t('pve.newGame')" (click)="openSettings()">
                  <app-icon name="settings"></app-icon>
                </button>
              </div>

              <div class="engine-overview">
                <span><strong>{{ ratingShort() }}</strong> {{ i18n.t(eloTierKey(selectedElo())) }}</span>
                <span><strong>{{ goalLabel() }}</strong> {{ i18n.t('pve.goal') }}</span>
                @if (showEval && evalText()) {
                  <span><strong>{{ evalText() }}</strong> {{ i18n.t('analysis.evalLabel') }}</span>
                }
              </div>

              @if (!isAtLivePosition()) {
                <p class="pve-status-msg" role="status">{{ i18n.t('pve.reviewingHistory') }}</p>
              } @else if (end() || busy() || message()) {
                <p class="pve-status-msg" [class.bad]="lost()" [class.good]="wonOrGoal()" role="status">
                  {{ end() || (busy() ? i18n.t('pve.thinking') : message()) }}
                </p>
              }

              @if (lost() || end() || (!setup() && !busy() && !playerTurn() && isAtLivePosition())) {
                <div class="tp-actions tp-actions-grow">
                  @if (lost()) {
                    <button type="button" class="ui-btn ink" (click)="undo()">{{ i18n.t('pve.undo') }}</button>
                    <button type="button" class="ui-btn ghost" (click)="undo(true)">
                      <app-icon name="hint"></app-icon>
                      {{ i18n.t('pve.seeBest') }}
                    </button>
                  }
                  @if (end()) {
                    <button type="button" class="ui-btn accent" (click)="analysis()">
                      <app-icon name="chart"></app-icon>
                      {{ i18n.t('pve.analyzeGame') }}
                    </button>
                    <button type="button" class="ui-btn ghost" (click)="openSettings()">
                      <app-icon name="play"></app-icon>
                      {{ i18n.t('pve.startGame') }}
                    </button>
                  } @else if (!setup() && !busy() && !playerTurn() && isAtLivePosition()) {
                    <button type="button" class="ui-btn ink" (click)="reply()">{{ i18n.t('pve.askEngine') }}</button>
                  }
                </div>
              }
            </section>
          </section>

          <section class="pve-moves-region">
            <section class="move-list">
              <div class="move-list-head">
                <h2>{{ i18n.t('analysis.moves.title') }}</h2>
                @if (!isAtLivePosition()) {
                  <button type="button" class="live-return-btn" (click)="goToLive()">
                    {{ i18n.t('pve.backToLive') }}
                  </button>
                }
              </div>
              @if (moveRows().length > 0) {
                <ol class="move-rows">
                  @for (row of moveRows(); track row.moveNumber) {
                    <li class="move-row">
                      <span class="move-number">{{ row.moveNumber }}.</span>
                      <div class="move-pair">
                        @if (row.white; as white) {
                          <button type="button" class="history-move-button"
                            [class.played]="white.index + 1 <= viewCursor()"
                            [class.active]="white.index + 1 === viewCursor()"
                            (click)="jumpToPly(white.index + 1)">
                            {{ white.text }}
                          </button>
                        }
                        @if (row.black; as black) {
                          <button type="button" class="history-move-button"
                            [class.played]="black.index + 1 <= viewCursor()"
                            [class.active]="black.index + 1 === viewCursor()"
                            (click)="jumpToPly(black.index + 1)">
                            {{ black.text }}
                          </button>
                        }
                      </div>
                    </li>
                  }
                </ol>
              } @else {
                <p class="empty-history">{{ i18n.t('pve.noMoves') }}</p>
              }
            </section>

            <div class="history-nav-shell">
              @if (coachOpen()) {
                @defer (when coachOpen()) {
                  <app-coach-tools
                    class="coach-tools"
                    id="pve-coach-tools"
                    [active]="coachTool()"
                    [summary]="coachSummary()"
                    [kingTarget]="effectiveCoachKingTarget()"
                    (toolSelected)="selectCoachTool($event)"
                    (kingTargetChanged)="coachKingTargetOverride.set($event)"
                  />
                }
              }
              <div class="history-nav">
                <div class="history-step-actions" role="group" [attr.aria-label]="i18n.t('analysis.nav.aria')">
                  <button type="button" class="history-icon-button" [disabled]="viewCursor() <= 0" [attr.aria-label]="i18n.t('analysis.nav.first')" (click)="jumpToPly(0)">
                    <app-icon name="first"></app-icon>
                  </button>
                  <button type="button" class="history-icon-button" [disabled]="viewCursor() <= 0" [attr.aria-label]="i18n.t('analysis.nav.prev')" (click)="jumpToPly(viewCursor() - 1)">
                    <app-icon name="previous"></app-icon>
                  </button>
                  <button type="button" class="history-icon-button" [disabled]="isAtLivePosition()" [attr.aria-label]="i18n.t('analysis.nav.next')" (click)="jumpToPly(viewCursor() + 1)">
                    <app-icon name="next"></app-icon>
                  </button>
                  <button type="button" class="history-icon-button" [disabled]="isAtLivePosition()" [attr.aria-label]="i18n.t('analysis.nav.last')" (click)="goToLive()">
                    <app-icon name="last"></app-icon>
                  </button>
                </div>

                <div class="history-utility-actions" role="group" [attr.aria-label]="i18n.t('analysis.actions.aria')">
                  <button type="button" class="coach-trigger"
                    [class.active]="coachOpen()"
                    [disabled]="setup()"
                    [title]="i18n.t('coach.toggle')"
                    [attr.aria-label]="i18n.t('coach.toggle')"
                    [attr.aria-expanded]="coachOpen()"
                    aria-controls="pve-coach-tools"
                    (click)="toggleCoach()">
                    <app-icon name="eye"></app-icon>
                  </button>
                  <button type="button" class="utility-icon-button"
                    [disabled]="busy() || !!end() || snapshots().length < 2 || !isAtLivePosition()"
                    [title]="i18n.t('pve.undo')"
                    [attr.aria-label]="i18n.t('pve.undo')"
                    (click)="undoPair()">
                    <app-icon name="arrow-left"></app-icon>
                  </button>
                  @if (end()) {
                    <button type="button" class="utility-icon-button accent"
                      [title]="i18n.t('pve.analyzeGame')"
                      [attr.aria-label]="i18n.t('pve.analyzeGame')"
                      (click)="analysis()">
                      <app-icon name="chart"></app-icon>
                    </button>
                  } @else {
                    <button type="button" class="utility-icon-button danger"
                      [disabled]="setup()"
                      [title]="i18n.t('pve.resign')"
                      [attr.aria-label]="i18n.t('pve.resign')"
                      (click)="finish(i18n.t('pve.resigned'))">
                      <app-icon name="surrender"></app-icon>
                    </button>
                  }
                  <button type="button" class="quick-menu-trigger"
                    [attr.aria-label]="quickMenuOpen() ? i18n.t('analysis.actions.quickClose') : i18n.t('analysis.actions.quickOpen')"
                    [attr.aria-expanded]="quickMenuOpen()"
                    (click)="quickMenuOpen.set(!quickMenuOpen())">
                    <app-icon name="more"></app-icon>
                  </button>
                </div>
              </div>

              @if (quickMenuOpen()) {
                <section class="quick-menu">
                  <p class="quick-menu-title">{{ i18n.t('analysis.quick.title') }}</p>
                  <div class="quick-action-grid">
                    <button type="button" class="quick-action" (click)="rotateBoard()">
                      <app-icon name="rotate"></app-icon>
                      {{ i18n.t('review.rotateBoard') }}
                    </button>
                    <button type="button" class="quick-action" (click)="analysis()">
                      <app-icon name="chart"></app-icon>
                      {{ i18n.t('analysis.analyze') }}
                    </button>
                    <button type="button" class="quick-action" (click)="openSettings()">
                      <app-icon name="settings"></app-icon>
                      {{ i18n.t('nav.settings') }}
                    </button>
                  </div>
                  <div class="quick-options">
                    <label class="quick-option">
                      <input type="checkbox" [(ngModel)]="showEval" (change)="quickMenuOpen.set(false)" />
                      {{ i18n.t('pve.showEval') }}
                    </label>
                  </div>
                  <div class="quick-copy-grid">
                    <button type="button" class="quick-action" [attr.aria-label]="i18n.t('analysis.quick.copyPgn')" (click)="copyPgn(); quickMenuOpen.set(false)">
                      <app-icon name="copy"></app-icon>
                      PGN
                    </button>
                    <button type="button" class="quick-action" [attr.aria-label]="i18n.t('pve.exportPgn')" (click)="downloadPgn(); quickMenuOpen.set(false)">
                      <app-icon name="books"></app-icon>
                      .pgn
                    </button>
                  </div>
                </section>
              }
            </div>
          </section>
        </section>
      </div>

      <app-bottom-sheet [open]="setup()" [title]="i18n.t('analysis.quick.playFrom')" (closed)="onSetupClosed()">
        <div class="tp-sheet-form">
          <div class="tp-field">
            <span class="tp-field-label">{{ i18n.t('analysis.quick.playAs') }}</span>
            <div class="ui-seg" role="group" [attr.aria-label]="i18n.t('review.color')">
              <button type="button" [class.active]="config.playerColor === 'white'" (click)="config.playerColor = 'white'">{{ i18n.t('common.white') }}</button>
              <button type="button" [class.active]="config.playerColor === 'black'" (click)="config.playerColor = 'black'">{{ i18n.t('common.black') }}</button>
            </div>
          </div>

          <div class="tp-field">
            <span class="tp-field-label">{{ i18n.t('pve.level') }}</span>
            <div class="elo-summary">
              <strong>{{ selectedElo() === null ? i18n.t('pve.maxLabel') : selectedElo() + ' Elo' }}</strong>
              <span>{{ i18n.t(eloTierKey(selectedElo())) }}</span>
            </div>
            <div class="elo-slider-row">
              <span>{{ eloMin }}</span>
              <input
                type="range"
                [min]="eloMin"
                [max]="eloMax"
                [step]="eloStep"
                [value]="selectedElo() ?? eloMax"
                [attr.aria-label]="i18n.t('pve.eloRangeAria')"
                (input)="onEloSlider($event)"
              />
              <span>{{ eloMax }}</span>
            </div>
            <div class="elo-preset-grid" role="group" [attr.aria-label]="i18n.t('pve.level')">
              @for (preset of eloPresets; track preset.short) {
                <button type="button" class="elo-chip" [class.active]="selectedElo() === preset.elo" (click)="selectEloPreset(preset.elo)">
                  <strong>{{ preset.short }}</strong>
                  <small>{{ i18n.t(preset.labelKey) }}</small>
                </button>
              }
            </div>
          </div>

          <div class="tp-field">
            <span class="tp-field-label">{{ i18n.t('pve.goal') }}</span>
            <div class="ui-seg" role="group" [attr.aria-label]="i18n.t('pve.goal')">
              <button type="button" [class.active]="config.goal === 'free'" (click)="config.goal = 'free'">{{ i18n.t('pve.goalFreeShort') }}</button>
              <button type="button" [class.active]="config.goal === 'win'" (click)="config.goal = 'win'">{{ i18n.t('pve.goalWin') }}</button>
              <button type="button" [class.active]="config.goal === 'draw'" (click)="config.goal = 'draw'">{{ i18n.t('pve.goalDraw') }}</button>
            </div>
          </div>

          <div class="ui-card tp-switch-card">
            <label class="ui-row">
              <span class="ui-row-copy">
                <span class="ui-row-title">{{ i18n.t('pve.showEval') }}</span>
                <span class="ui-row-sub">{{ i18n.t('pve.showEvalSub') }}</span>
              </span>
              <input type="checkbox" class="ui-switch" [(ngModel)]="showEval" />
            </label>
          </div>

          <button type="button" class="ui-btn accent" (click)="start()">
            <app-icon name="play"></app-icon>
            {{ i18n.t('pve.startGame') }}
          </button>
        </div>
      </app-bottom-sheet>
    </main>
  `,
})
export class PlayVsEngineComponent implements OnInit, OnDestroy {
  protected readonly i18n = inject(I18nService);
  private readonly engine = inject(StockfishService);
  private readonly sound = inject(SoundService);
  private readonly router = inject(Router);

  protected readonly eloMin = PVE_ELO_MIN;
  protected readonly eloMax = PVE_ELO_MAX;
  protected readonly eloStep = PVE_ELO_STEP;
  protected readonly eloPresets = PVE_ELO_PRESETS;
  protected readonly eloTierKey = eloTierKey;

  readonly config: SparringConfig = {
    initialFen: STARTING_FEN,
    playerColor: 'white',
    skillLevel: 8,
    moveTimeMs: 350,
    goal: 'free',
    ...history.state?.sparring,
  };
  readonly chess = new Chess(this.config.initialFen);
  readonly fen = signal(this.chess.fen());
  readonly lastMove = signal<[Key, Key] | null>(null);
  readonly selectedElo = signal<number | null>(this.config.elo ?? 1500);
  readonly boardOrientation = signal<'white' | 'black'>(this.config.playerColor);
  readonly snapshots = signal<PlySnapshot[]>([]);
  readonly viewCursor = signal(0);
  readonly quickMenuOpen = signal(false);
  readonly coachOpen = signal(false);
  readonly coachTool = signal<CoachTool | null>(null);
  readonly coachKingTargetOverride = signal<'white' | 'black' | null>(null);
  readonly coachSelectedSquare = signal<Key | null>(null);
  readonly threatSummary = signal('');
  readonly threatShapes = signal<BoardShape[]>([]);
  readonly assistedSummary = signal('');
  readonly assistedShapes = signal<BoardShape[]>([]);
  private threatGeneration = 0;
  private assistedGeneration = 0;

  showEval = false;
  readonly setup = signal(true);
  readonly hasStartedOnce = signal(false);
  readonly busy = signal(false);
  readonly lost = signal(false);
  readonly hint = signal<string | undefined>(undefined);
  readonly message = signal('');
  readonly end = signal('');
  readonly score = signal<EngineScore | null>(null);
  private best?: string;
  private before = '';
  private generation = 0;

  readonly isAtLivePosition = computed(() => this.viewCursor() === this.snapshots().length);

  readonly displayFen = computed(() => {
    const cursor = this.viewCursor();
    if (cursor === 0) return this.config.initialFen;
    return this.snapshots()[cursor - 1]?.fen ?? this.fen();
  });

  readonly displayLastMove = computed<[Key, Key] | null>(() => {
    const cursor = this.viewCursor();
    if (cursor === 0) return null;
    return this.snapshots()[cursor - 1]?.lastMove ?? null;
  });

  readonly displayTurn = computed<'w' | 'b'>(() => (this.displayFen().split(' ')[1] === 'b' ? 'b' : 'w'));

  readonly effectiveCoachKingTarget = computed<'white' | 'black'>(
    () => this.coachKingTargetOverride() ?? (this.boardOrientation() === 'white' ? 'black' : 'white'),
  );

  readonly activeCoachTool = computed<CoachTool | null>(() => (this.coachOpen() && !this.setup() ? this.coachTool() : null));

  readonly coachAnalysis = computed<{ shapes: BoardShape[]; summary: string }>(() => {
    const tool = this.activeCoachTool();
    if (!tool) return { shapes: [], summary: '' };
    return analyzeCoachLocal({
      fen: this.displayFen(),
      orientation: this.boardOrientation(),
      showVulnerable: tool === 'vulnerable',
      showInactive: tool === 'inactive',
      showKingZone: tool === 'kingZone',
      targetKing: this.effectiveCoachKingTarget(),
      showPieceFocus: tool === 'pieceFocus',
      selectedSquare: this.coachSelectedSquare(),
      showStructure: tool === 'structure',
      showAssistedPrompt: tool === 'assisted',
      t: (key, params) => this.i18n.t(key, params),
    });
  });

  readonly coachSummary = computed(() => this.assistedSummary() || this.threatSummary() || this.coachAnalysis().summary);

  readonly studyBoardShapes = computed<BoardShape[]>(() => [
    ...this.coachAnalysis().shapes,
    ...this.assistedShapes(),
    ...this.threatShapes(),
  ]);

  readonly moveRows = computed<MoveRow[]>(() => {
    const list = this.snapshots();
    const rows: MoveRow[] = [];
    const startsWithBlack = this.config.initialFen.split(' ')[1] === 'b';
    const startMoveNum = Math.max(1, Number(this.config.initialFen.split(' ')[5] ?? 1) || 1);

    let index = 0;
    let moveNumber = startMoveNum;
    if (startsWithBlack && list.length > 0) {
      rows.push({ moveNumber, black: { index: 0, text: list[0].san } });
      index = 1;
      moveNumber += 1;
    }
    while (index < list.length) {
      const white = { index, text: list[index].san };
      const black = index + 1 < list.length ? { index: index + 1, text: list[index + 1].san } : undefined;
      rows.push({ moveNumber, white, black });
      index += 2;
      moveNumber += 1;
    }
    return rows;
  });

  readonly ratingShort = computed(() => {
    const elo = this.selectedElo();
    return elo === null ? 'Stockfish 17' : `${elo} Elo`;
  });

  readonly ratingSummary = computed(() => {
    const elo = this.selectedElo();
    return `${this.i18n.t(eloTierKey(elo))} · ${elo === null ? 'Stockfish 17' : `${elo} Elo`}`;
  });

  readonly evalText = computed(() => {
    const s = this.score();
    if (!s) return '';
    if (s.type === 'mate') return `M${s.value}`;
    const pawns = s.value / 100;
    return `${pawns >= 0 ? '+' : ''}${pawns.toFixed(2)}`;
  });

  goalLabel(): string {
    return this.config.goal === 'win'
      ? this.i18n.t('pve.goalWin')
      : this.config.goal === 'draw'
        ? this.i18n.t('pve.goalDraw')
        : this.i18n.t('pve.goalFree');
  }

  wonOrGoal(): boolean {
    const e = this.end();
    return e.includes(this.i18n.t('pve.goalReached').trim()) || e.includes(this.i18n.t('pve.winMate'));
  }

  selectEloPreset(elo: number | null): void {
    this.selectedElo.set(elo);
  }

  onEloSlider(event: Event): void {
    const val = Number((event.target as HTMLInputElement).value);
    if (Number.isFinite(val)) {
      this.selectedElo.set(Math.max(PVE_ELO_MIN, Math.min(PVE_ELO_MAX, val)));
    }
  }

  openSettings(): void {
    this.quickMenuOpen.set(false);
    this.clearCoachTransient();
    this.setup.set(true);
  }

  onSetupClosed(): void {
    if (this.hasStartedOnce()) {
      this.setup.set(false);
      this.refreshCoachThreatIfActive();
      return;
    }
    this.back();
  }

  rotateBoard(): void {
    this.boardOrientation.update((o) => (o === 'white' ? 'black' : 'white'));
    this.quickMenuOpen.set(false);
  }

  toggleCoach(): void {
    this.selectCoachTool(null);
    this.coachOpen.update((open) => !open);
  }

  selectCoachTool(tool: CoachTool | null): void {
    this.clearCoachTransient();
    if (tool !== 'kingZone') {
      this.coachKingTargetOverride.set(null);
    }
    this.coachTool.set(tool);
    if (this.activeCoachTool() === 'threat') {
      if (this.busy()) {
        this.threatSummary.set(this.i18n.t('ws.threat.calculating'));
      } else {
        void this.computeCoachThreat();
      }
    }
  }

  onBoardSquareSelected(square: Key | null): void {
    const tool = this.activeCoachTool();
    if (tool === 'assisted') {
      if (!square) {
        this.clearCoachAssisted();
        return;
      }
      if (!this.busy()) {
        void this.computeCoachAssisted(square);
      }
      return;
    }
    if (tool === 'pieceFocus') {
      this.coachSelectedSquare.set(square);
    }
  }

  jumpToPly(ply: number): void {
    const clamped = Math.max(0, Math.min(this.snapshots().length, ply));
    if (clamped === this.viewCursor()) return;
    this.viewCursor.set(clamped);
    this.onCoachPositionChanged(true);
  }

  goToLive(): void {
    this.jumpToPly(this.snapshots().length);
  }

  private clearCoachThreat(): void {
    this.threatGeneration += 1;
    this.threatSummary.set('');
    this.threatShapes.set([]);
  }

  private clearCoachAssisted(): void {
    this.assistedGeneration += 1;
    this.assistedSummary.set('');
    this.assistedShapes.set([]);
  }

  private clearCoachTransient(): void {
    this.clearCoachThreat();
    this.clearCoachAssisted();
    this.coachSelectedSquare.set(null);
  }

  private onCoachPositionChanged(refreshThreat: boolean): void {
    this.clearCoachTransient();
    if (refreshThreat) {
      this.refreshCoachThreatIfActive();
    }
  }

  private refreshCoachThreatIfActive(): void {
    if (!this.busy() && !this.setup() && this.activeCoachTool() === 'threat') {
      void this.computeCoachThreat();
    }
  }

  private async computeCoachThreat(): Promise<void> {
    if (this.busy() || this.setup()) return;
    const fen = this.displayFen();
    const cursor = this.viewCursor();
    const t = (key: TranslationKey, params?: Record<string, string | number>) => this.i18n.t(key, params);
    const nullFen = flipFenForNullMove(fen);
    if (!nullFen) {
      const result = buildInCheckThreat(fen, t);
      this.threatSummary.set(result.summary);
      this.threatShapes.set(result.shapes);
      return;
    }

    const token = ++this.threatGeneration;
    const baselineScore = this.isAtLivePosition() ? this.score() : null;
    this.threatSummary.set(this.i18n.t('ws.threat.calculating'));
    this.threatShapes.set([]);
    this.engine.init();

    const line = await this.engine.evaluatePosition(nullFen, 10);
    if (
      token !== this.threatGeneration ||
      this.displayFen() !== fen ||
      this.viewCursor() !== cursor ||
      this.activeCoachTool() !== 'threat' ||
      this.busy()
    ) {
      return;
    }

    const result = buildThreatLineResult(nullFen, line, baselineScore, t);
    this.threatSummary.set(result.summary);
    this.threatShapes.set(result.shapes);
  }

  private async computeCoachAssisted(square: Key): Promise<void> {
    if (this.busy() || this.setup()) return;
    const fen = this.displayFen();
    const cursor = this.viewCursor();
    const probe = new Chess();
    try {
      probe.load(fen);
    } catch {
      return;
    }
    const piece = probe.get(square as never);
    if (!piece || piece.color !== probe.turn()) {
      this.clearCoachAssisted();
      return;
    }
    const pieceLabel = this.i18n.t(`board.piece.${piece.type}`);
    const verboseMoves = probe.moves({ square: square as never, verbose: true });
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
    this.engine.init();

    const ucis = [...ucisByDest.values()].map((entry) => entry.uci);
    const lines = await this.engine.evaluateMoves(fen, ucis, 10);
    if (
      token !== this.assistedGeneration ||
      this.displayFen() !== fen ||
      this.viewCursor() !== cursor ||
      this.activeCoachTool() !== 'assisted' ||
      this.busy()
    ) {
      return;
    }

    const result = buildAssistedLineResult(
      square,
      pieceLabel,
      probe.turn() === 'w',
      ucisByDest,
      lines,
      (key, params) => this.i18n.t(key, params),
    );
    if (!result) {
      this.clearCoachAssisted();
      return;
    }
    this.assistedShapes.set(result.shapes);
    this.assistedSummary.set(result.summary);
  }

  async ngOnInit() {
    if (!this.config.title || this.config.goal !== 'free') return;
    this.engine.init();
    const line = await this.engine.evaluatePosition(this.fen(), 12);
    if (!this.setup() || this.generation || this.config.goal !== 'free' || !line) return;
    const sign = this.config.playerColor === 'white' ? 1 : -1;
    this.config.goal = sign * asCentipawns(line.score) >= 200 ? 'win' : 'draw';
    this.message.set(this.i18n.t('pve.suggestedGoal'));
  }

  playerTurn() {
    return this.chess.turn() === (this.config.playerColor === 'white' ? 'w' : 'b');
  }

  async start() {
    ++this.generation;
    this.onCoachPositionChanged(false);
    this.engine.stop();
    this.chess.load(this.config.initialFen);
    this.fen.set(this.chess.fen());
    this.lastMove.set(null);
    this.snapshots.set([]);
    this.viewCursor.set(0);
    this.lost.set(false);
    this.hint.set(undefined);
    this.end.set('');
    this.score.set(null);
    this.busy.set(false);
    this.boardOrientation.set(this.config.playerColor);
    this.hasStartedOnce.set(true);
    this.setup.set(false);
    this.engine.init();

    const strength = resolveStockfishStrength(this.selectedElo());
    this.config.skillLevel = strength.skillLevel;
    this.config.moveTimeMs = strength.moveTimeMs;
    this.config.depth = strength.depth;
    this.config.elo = strength.elo;

    if (!this.terminal() && !this.playerTurn()) await this.reply();
    else {
      this.message.set(this.i18n.t('pve.yourTurn'));
      this.refreshCoachThreatIfActive();
    }
  }

  async play(move: BoardMove) {
    if (this.busy() || this.end() || !this.playerTurn() || !this.isAtLivePosition()) return;
    const generation = this.generation;
    this.onCoachPositionChanged(false);
    this.before = this.chess.fen();
    this.lost.set(false);
    this.hint.set(undefined);
    const played = this.chess.move(move);
    this.sound.playMove(played);
    this.recordMove(played.san, [played.from as Key, played.to as Key]);
    if (this.terminal()) return;
    this.busy.set(true);
    if (this.config.goal !== 'free' || this.showEval) {
      const prior = this.config.goal === 'free' ? null : await this.engine.evaluatePosition(this.before, 12);
      if (generation !== this.generation) return;
      const after = await this.engine.evaluatePosition(this.fen(), 12);
      if (generation !== this.generation) return;
      this.score.set(after?.score ?? null);
      const sign = this.config.playerColor === 'white' ? 1 : -1;
      const threshold = this.config.goal === 'win' ? 200 : -100;
      this.best = prior?.pv[0];
      if (prior && after && sign * asCentipawns(prior.score) >= threshold && sign * asCentipawns(after.score) < threshold) {
        this.lost.set(true);
        this.busy.set(false);
        this.message.set(this.i18n.t('pve.advantageLost'));
        this.refreshCoachThreatIfActive();
        return;
      }
    }
    await this.reply();
  }

  async reply() {
    const generation = this.generation;
    this.onCoachPositionChanged(false);
    this.lost.set(false);
    this.busy.set(true);
    this.message.set(this.i18n.t('pve.thinking'));
    const move = await this.engine.findBestMove(this.fen(), this.config);
    if (generation !== this.generation) return;
    this.busy.set(false);
    if (!move) {
      this.message.set(this.i18n.t('pve.engineUnavailable'));
      this.refreshCoachThreatIfActive();
      return;
    }
    const played = this.chess.move(move);
    this.sound.playMove(played);
    this.recordMove(played.san, [played.from as Key, played.to as Key]);
    if (!this.terminal()) {
      if (this.showEval) {
        this.busy.set(true);
        const line = await this.engine.evaluatePosition(this.fen(), 12);
        if (generation !== this.generation) return;
        this.score.set(line?.score ?? null);
        this.busy.set(false);
      }
      this.message.set(this.i18n.t('pve.yourTurn'));
      this.refreshCoachThreatIfActive();
    }
  }

  undo(show = false) {
    this.chess.undo();
    this.popSnapshot();
    this.lost.set(false);
    this.score.set(null);
    this.hint.set(show ? this.best : undefined);
    this.message.set(this.i18n.t('rush.review.retry') + '.');
    this.onCoachPositionChanged(true);
  }

  undoPair() {
    if (this.busy() || this.end()) return;
    this.chess.undo();
    this.popSnapshot();
    if (!this.playerTurn() && this.snapshots().length > 0) {
      this.chess.undo();
      this.popSnapshot();
    }
    this.hint.set(undefined);
    this.message.set(this.i18n.t('pve.undone'));
    this.onCoachPositionChanged(true);
  }

  private recordMove(san: string, lm: [Key, Key]): void {
    const nextFen = this.chess.fen();
    const wasLive = this.isAtLivePosition();
    this.fen.set(nextFen);
    this.lastMove.set(lm);
    const nextList = [...this.snapshots(), { fen: nextFen, san, lastMove: lm }];
    this.snapshots.set(nextList);
    if (wasLive) {
      this.viewCursor.set(nextList.length);
    }
  }

  private popSnapshot(): void {
    const nextList = this.snapshots().slice(0, -1);
    this.snapshots.set(nextList);
    this.viewCursor.set(nextList.length);
    this.fen.set(this.chess.fen());
    this.lastMove.set(nextList.at(-1)?.lastMove ?? null);
  }

  private terminal(): boolean {
    if (!this.chess.isGameOver()) return false;
    const won = this.chess.isCheckmate() && !this.playerTurn();
    const reached = (this.config.goal === 'win' && won) || (this.config.goal === 'draw' && (won || this.chess.isDraw()));
    this.finish(
      (this.chess.isCheckmate()
        ? (won ? this.i18n.t('pve.winMate') : this.i18n.t('pve.loseMate'))
        : this.i18n.t('pve.draw')) +
        (reached ? this.i18n.t('pve.goalReached') : ''),
    );
    return true;
  }

  finish(text: string) {
    ++this.generation;
    this.engine.stop();
    this.busy.set(false);
    const winner =
      text === this.i18n.t('pve.resigned')
        ? this.config.playerColor === 'white'
          ? 'b'
          : 'w'
        : this.chess.isCheckmate()
          ? this.chess.turn() === 'w'
            ? 'b'
            : 'w'
          : null;
    this.chess.header('Result', winner === 'w' ? '1-0' : winner === 'b' ? '0-1' : '1/2-1/2');
    this.end.set(text);
    this.refreshCoachThreatIfActive();
  }

  analysis() {
    this.quickMenuOpen.set(false);
    void this.router.navigate(['/analysis'], { state: { trainingPgn: this.chess.pgn(), trainingFen: this.config.initialFen } });
  }

  async copyPgn() {
    const pgn = this.chess.pgn().trim();
    if (!pgn || !navigator?.clipboard?.writeText) {
      this.message.set(this.i18n.t('pve.pgnCopyError'));
      return;
    }
    try {
      await navigator.clipboard.writeText(pgn);
      this.message.set(this.i18n.t('pve.pgnCopied'));
    } catch {
      this.message.set(this.i18n.t('pve.pgnCopyError'));
    }
  }

  async downloadPgn() {
    const pgn = this.chess.pgn().trim();
    if (!pgn) return;
    try {
      const msg = await exportDocument('partita-vs-stockfish.pgn', pgn + '\n');
      if (msg === 'File salvato.') this.message.set(this.i18n.t('settings.backup.saved'));
      else if (msg === 'Salvataggio annullato.') this.message.set(this.i18n.t('settings.backup.cancelled'));
      else if (msg.startsWith('Download')) this.message.set(this.i18n.t('settings.backup.downloadStarted'));
      else this.message.set(msg);
    } catch {
      this.message.set(this.i18n.t('pve.pgnSaveError'));
    }
  }

  back() {
    void this.router.navigateByUrl(this.config.returnUrl || '/library');
  }

  ngOnDestroy() {
    ++this.generation;
    this.clearCoachTransient();
    this.engine.destroy();
  }
}
