import { ChangeDetectionStrategy, Component, HostListener, OnDestroy, computed, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Chess } from 'chess.js';
import type { Key } from 'chessground/types';
import type { EngineLine } from '../../models/engine.models';
import type { PgnLibraryGame } from '../../models/library.models';
import { I18nService, type TranslationKey } from '../../i18n/i18n.service';
import { SoundService } from '../../services/sound.service';
import { StockfishService } from '../../services/stockfish.service';
import {
  EVAL_BANDS,
  bandForCp,
  detectPositionCharacter,
  scoreEvalGuess,
  type EvalBandId,
  type EvalGuessInput,
  type EvalGuessResult,
} from '../../utils/eval-guess';
import {
  selectEvalGuessPlies,
  summarizeEvalGuessSession,
  type EvalBiasInsightCode,
  type EvalGuessSessionRecord,
  type EvalSessionCountPreset,
  type EvalSessionOrientation,
} from '../../utils/eval-guess-session';
import { TrainingBoardComponent } from '../training-board/training-board';
import { AppBottomSheetComponent } from '../ui/app-bottom-sheet/app-bottom-sheet';
import { AppIconComponent } from '../ui/app-icon/app-icon';

const BAND_LABEL_KEYS: Record<EvalBandId, TranslationKey> = {
  'black-winning': 'evalGuess.band.blackWinning',
  'black-clear': 'evalGuess.band.blackClear',
  'black-slight': 'evalGuess.band.blackSlight',
  equal: 'evalGuess.band.equal',
  'white-slight': 'evalGuess.band.whiteSlight',
  'white-clear': 'evalGuess.band.whiteClear',
  'white-winning': 'evalGuess.band.whiteWinning',
};

const INSIGHT_KEYS: Record<EvalBiasInsightCode, TranslationKey> = {
  overestimateWhite: 'gte.bias.overestimateWhite',
  overestimateBlack: 'gte.bias.overestimateBlack',
  tooConservative: 'gte.bias.tooConservative',
  tooDramatic: 'gte.bias.tooDramatic',
  weakOnTactical: 'gte.bias.weakOnTactical',
  weakOnStable: 'gte.bias.weakOnStable',
  balanced: 'gte.bias.balanced',
};

@Component({
  selector: 'app-guess-the-eval',
  imports: [FormsModule, TrainingBoardComponent, AppBottomSheetComponent, AppIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: '../training-board/training-page.scss',
  styles: [`
    .gte-mode-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
    .gte-prompt { margin: 0; font-size: 13.5px; font-weight: 700; color: var(--ink); }
    .gte-mode-switch {
      display: inline-flex; border: 1px solid var(--line); border-radius: 999px; padding: 2px; background: var(--surface-2);
      button { border: 0; border-radius: 999px; padding: 3px 9px; min-height: 24px; background: transparent; color: var(--ink-2); font-size: 11px; font-weight: 700; cursor: pointer; }
      button.active { background: var(--accent); color: #fff; }
    }
    .gte-bands { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 5px; }
    .gte-band-btn {
      display: grid; place-items: center; min-height: 44px; padding: 4px 2px; border: 1px solid var(--line);
      border-radius: 10px; background: var(--surface); color: var(--ink); font-family: var(--font-mono); font-size: 15px; font-weight: 700; cursor: pointer;
    }
    .gte-band-btn.black-side { background: color-mix(in srgb, var(--ink) 6%, var(--surface)); }
    .gte-band-btn.active { border-color: var(--accent); background: var(--primary-soft); color: var(--accent); box-shadow: 0 0 0 1px var(--accent); }
    .gte-caption { margin: 0; font-size: 12.5px; color: var(--ink-2); text-align: center; font-weight: 600; }
    .gte-slider-head { display: flex; justify-content: space-between; align-items: baseline; gap: 8px; }
    .gte-slider-head strong { font-family: var(--font-mono); font-size: 16px; color: var(--accent); }
    .gte-slider-head span { font-size: 12px; color: var(--ink-2); font-weight: 600; }
    .gte-slider-track {
      display: grid; grid-template-columns: auto minmax(0, 1fr) auto; align-items: center; gap: 8px;
      font-family: var(--font-mono); font-size: 11px; color: var(--ink-2);
    }
    .gte-slider-track input { width: 100%; accent-color: var(--accent); cursor: pointer; }
    .gte-result-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; }
    .gte-char-pill {
      padding: 3px 9px; border-radius: 999px; font-size: 11px; font-weight: 700;
      border: 1px solid var(--border-color); background: var(--surface-2); color: var(--ink-2);
    }
    .gte-char-pill.tactical { border-color: var(--warning-border); background: var(--warning-soft); color: var(--warning); }
    .gte-bar {
      position: relative; height: 18px; border-radius: 999px;
      background: linear-gradient(90deg, #27272a 0%, #27272a 50%, #f4f4f5 50%, #f4f4f5 100%);
      border: 1px solid var(--border-strong);
    }
    .gte-bar-mid { position: absolute; left: 50%; top: 0; bottom: 0; width: 1px; background: var(--ink-2); opacity: 0.45; }
    .gte-bar-delta { position: absolute; top: 3px; bottom: 3px; border-radius: 999px; opacity: 0.65; }
    .gte-bar-delta.exact { background: var(--good); }
    .gte-bar-delta.close { background: var(--info); }
    .gte-bar-delta.far { background: var(--warning); }
    .gte-bar-delta.opposite { background: var(--bad); }
    .gte-marker {
      position: absolute; top: 50%; width: 14px; height: 14px; border-radius: 50%;
      transform: translate(-50%, -50%); border: 2px solid var(--surface); box-shadow: 0 1px 4px rgba(0, 0, 0, 0.35);
    }
    .gte-marker.user { background: var(--accent); z-index: 2; }
    .gte-marker.engine { background: var(--good); z-index: 3; }
    .gte-legend { display: flex; justify-content: space-between; gap: 8px; flex-wrap: wrap; font-size: 12.5px; color: var(--ink-2); }
    .gte-legend strong { color: var(--ink); font-family: var(--font-mono); }
    .gte-dot { display: inline-block; width: 8px; height: 8px; border-radius: 50%; margin-right: 4px; }
    .gte-dot.user { background: var(--accent); }
    .gte-dot.engine { background: var(--good); }
    .gte-meta-line { margin: 0; font-size: 12.5px; color: var(--ink-2); line-height: 1.45; }
    .gte-meta-line strong { color: var(--ink); font-family: var(--font-mono); }
    .gte-bias-meter { display: grid; grid-template-columns: minmax(0, 1fr); gap: 6px; padding: 10px 12px; border-radius: 12px; background: var(--surface-2); border: 1px solid var(--line); }
    .gte-bias-labels { display: flex; justify-content: space-between; font-size: 11.5px; font-weight: 700; color: var(--ink-2); }
    .gte-bias-track { position: relative; height: 10px; border-radius: 999px; background: var(--surface); border: 1px solid var(--line); }
    .gte-bias-center { position: absolute; left: 50%; top: 0; bottom: 0; width: 1px; background: var(--ink-2); opacity: 0.45; }
    .gte-bias-pin { position: absolute; top: 50%; width: 12px; height: 12px; border-radius: 50%; background: var(--accent); transform: translate(-50%, -50%); border: 2px solid var(--surface); }
    .gte-insights { margin: 0; padding-left: 18px; display: grid; grid-template-columns: minmax(0, 1fr); gap: 5px; font-size: 13px; color: var(--ink); }
    .gte-missed { display: grid; grid-template-columns: minmax(0, 1fr); gap: 8px; }
    .gte-missed-row {
      display: flex; align-items: center; justify-content: space-between; gap: 10px;
      padding: 10px 12px; border: 1px solid var(--line); border-radius: 14px;
      background: var(--bg); color: var(--ink); font-size: 13.5px; font-weight: 600; cursor: pointer; text-align: left;
    }
    .gte-missed-row:hover { background: var(--surface-2n); }
    .gte-missed-sub { font-family: var(--font-mono); font-size: 12px; color: var(--ink-2); }
  `],
  template: `
    <main id="main-content">
      <header class="tp-head">
        <button type="button" class="ui-icon-btn" [attr.aria-label]="i18n.t('gtm.backAnalysis')" [title]="i18n.t('gtm.backAnalysis')" (click)="closed.emit(currentPly())">
          <app-icon name="arrow-left"></app-icon>
        </button>
        <div class="tp-head-copy">
          <span class="ui-kicker">{{ i18n.t('gte.kicker') }}</span>
          <h1 class="ui-display">{{ i18n.t('gte.title') }}</h1>
          @if (game().white && game().black) {
            <p class="tp-head-sub">{{ game().white }} – {{ game().black }}</p>
          }
        </div>
        <div class="tp-head-trail">
          @if (summary().count > 0) {
            <span class="tp-pill" [class.good]="summary().averageAccuracy >= 80" [class.warn]="summary().averageAccuracy >= 55 && summary().averageAccuracy < 80" [class.bad]="summary().averageAccuracy < 55">
              {{ summary().averageAccuracy }}%
            </span>
          }
        </div>
      </header>

      @if (!finished()) {
        @if (totalPositions() > 0) {
          <div class="tp-progress-wrap">
            <div class="tp-progress-meta">
              <span>{{ i18n.t('gte.progress', { current: stepIndex() + 1, total: totalPositions() }) }}</span>
              <span>{{ progressPercent() }}%</span>
            </div>
            <div class="tp-progress-track">
              <div class="tp-progress-fill" [style.width.%]="progressPercent()"></div>
            </div>
          </div>
        }

        <div class="tp-layout">
          <div class="tp-board-col">
            <section class="ui-card tp-board-card">
              <div class="tp-board-wrap">
                <app-training-board
                  [fen]="currentPosition().fen"
                  [orientation]="boardOrientation()"
                  [lastMove]="lastMove()"
                  [suggestion]="revealedRecord() ? bestMoveUci() : undefined"
                  [enabled]="false"
                />
              </div>
              <div class="tp-board-meta">
                <span class="tp-turn">
                  <span class="tp-turn-dot" [class.black]="turnColor() === 'black'" aria-hidden="true"></span>
                  {{ turnColor() === 'white' ? i18n.t('gtm.turnWhite') : i18n.t('gtm.turnBlack') }}
                </span>
                @if (currentPosition().label && currentPly() > 0) {
                  <span class="tp-pill">{{ currentPosition().label }}</span>
                }
              </div>
            </section>
          </div>

          <div class="tp-side-col">
            <section class="ui-card tp-card">
              @if (!revealedRecord()) {
                <div class="gte-mode-row">
                  <p class="gte-prompt">{{ i18n.t('evalGuess.prompt') }}</p>
                  <div class="gte-mode-switch" role="group" [attr.aria-label]="i18n.t('evalGuess.inputMode')">
                    <button type="button" [class.active]="inputMode() === 'band'" (click)="inputMode.set('band')">
                      {{ i18n.t('evalGuess.modeBands') }}
                    </button>
                    <button type="button" [class.active]="inputMode() === 'precise'" (click)="inputMode.set('precise')">
                      {{ i18n.t('evalGuess.modePrecise') }}
                    </button>
                  </div>
                </div>

                @if (inputMode() === 'band') {
                  <div class="gte-bands" role="group" [attr.aria-label]="i18n.t('evalGuess.prompt')">
                    @for (band of bands; track band.id) {
                      <button
                        type="button"
                        class="gte-band-btn"
                        [class.black-side]="band.sign === -1"
                        [class.active]="selectedBand() === band.id"
                        [attr.aria-pressed]="selectedBand() === band.id"
                        [title]="i18n.t(bandLabelKey(band.id))"
                        (click)="selectedBand.set(band.id)"
                      >
                        {{ band.symbol }}
                      </button>
                    }
                  </div>
                  <p class="gte-caption">{{ i18n.t(bandLabelKey(selectedBand())) }}</p>
                } @else {
                  <div class="gte-slider-head">
                    <strong>{{ formattedPreciseCp() }}</strong>
                    <span>{{ i18n.t(bandLabelKey(preciseBand().id)) }}</span>
                  </div>
                  <div class="gte-slider-track">
                    <span>-6.0</span>
                    <input
                      type="range"
                      min="-600"
                      max="600"
                      step="25"
                      [value]="preciseCp()"
                      [attr.aria-label]="i18n.t('evalGuess.sliderAria')"
                      (input)="onPreciseInput($event)"
                    />
                    <span>+6.0</span>
                  </div>
                }

                <div class="tp-actions tp-actions-grow">
                  <button type="button" class="ui-btn accent" [disabled]="waitingEngine() && loadingEngine()" (click)="submitGuess()">
                    {{ waitingEngine() && loadingEngine() ? i18n.t('evalGuess.waitingEngine') : i18n.t('evalGuess.confirm') }}
                  </button>
                  <button type="button" class="ui-btn subtle" (click)="closed.emit(currentPly())">
                    {{ i18n.t('gtm.backAnalysis') }}
                  </button>
                </div>
              } @else {
                @let rec = revealedRecord()!;
                <div class="gte-result-head">
                  <span class="tp-pill" [class.good]="rec.result.tier === 'exact'" [class.warn]="rec.result.tier === 'close' || rec.result.tier === 'far'" [class.bad]="rec.result.tier === 'opposite'" role="status">
                    {{ i18n.t(tierKey(rec.result.tier)) }} · {{ rec.result.accuracy }}%
                  </span>
                  @if (rec.character; as char) {
                    <span class="gte-char-pill" [class.tactical]="char === 'tactical'">
                      {{ char === 'tactical' ? i18n.t('evalGuess.charTactical') : i18n.t('evalGuess.charStable') }}
                    </span>
                  }
                </div>

                <div class="gte-bar" aria-hidden="true">
                  <span class="gte-bar-mid"></span>
                  <span
                    class="gte-bar-delta"
                    [class]="rec.result.tier"
                    [style.left.%]="Math.min(rec.result.userWpPercent, rec.result.engineWpPercent)"
                    [style.width.%]="Math.max(2, Math.abs(rec.result.engineWpPercent - rec.result.userWpPercent))"
                  ></span>
                  <span class="gte-marker user" [style.left.%]="rec.result.userWpPercent"></span>
                  <span class="gte-marker engine" [style.left.%]="rec.result.engineWpPercent"></span>
                </div>

                <div class="gte-legend">
                  <span><span class="gte-dot user" aria-hidden="true"></span>{{ i18n.t('evalGuess.yourEstimate') }}: <strong>{{ rec.result.userGuessText }}</strong></span>
                  <span><span class="gte-dot engine" aria-hidden="true"></span>Stockfish: <strong>{{ rec.result.engineBand.symbol }} {{ rec.result.engineScoreText }}</strong> ({{ rec.result.engineWpPercent }}%)</span>
                </div>

                @if (pvSanLine()) {
                  <p class="gte-meta-line">{{ i18n.t('evalGuess.bestLine') }}: <strong>{{ pvSanLine() }}</strong></p>
                }
                @if (gameNextSan()) {
                  <p class="gte-meta-line">{{ i18n.t('gte.playedInGame', { san: gameNextSan() }) }}</p>
                }

                <div class="tp-actions tp-actions-grow">
                  <button type="button" class="ui-btn accent" (click)="nextPosition()">
                    {{ stepIndex() + 1 >= totalPositions() ? i18n.t('gte.viewSummary') : i18n.t('gte.nextPosition') }}
                  </button>
                  <button type="button" class="ui-btn subtle" (click)="closed.emit(currentPly())">
                    {{ i18n.t('gte.openInAnalysis') }}
                  </button>
                </div>
              }
            </section>

            @if (currentPosition().comment && revealedRecord()) {
              <div class="tp-comment">
                <span class="ui-kicker">{{ i18n.t('analysis.comment.title') }}</span>
                <p>{{ currentPosition().comment }}</p>
              </div>
            }
          </div>
        </div>
      } @else {
        @let sum = summary();
        <section class="ui-card tp-card">
          <span class="ui-kicker">{{ i18n.t('gte.completed') }}</span>
          <h2 class="ui-display">{{ i18n.t('gte.summaryTitle') }}</h2>
          <p class="tp-banner" [class.good]="sum.averageAccuracy >= 80" [class.warn]="sum.averageAccuracy >= 55 && sum.averageAccuracy < 80" [class.bad]="sum.averageAccuracy < 55">
            {{ i18n.t('gte.summaryBanner', { avg: sum.averageAccuracy, count: sum.count, exact: sum.tierCounts.exact }) }}
          </p>

          <div class="tp-kpi-grid">
            <div class="tp-kpi">
              <span class="tp-kpi-label">{{ i18n.t('gte.kpi.accuracy') }}</span>
              <span class="tp-kpi-value">{{ sum.averageAccuracy }}%</span>
            </div>
            <div class="tp-kpi">
              <span class="tp-kpi-label">{{ i18n.t('evalGuess.tier.exact') }}</span>
              <span class="tp-kpi-value">{{ sum.tierCounts.exact }}</span>
            </div>
            <div class="tp-kpi">
              <span class="tp-kpi-label">{{ i18n.t('evalGuess.tier.close') }}</span>
              <span class="tp-kpi-value">{{ sum.tierCounts.close }}</span>
            </div>
            <div class="tp-kpi">
              <span class="tp-kpi-label">{{ i18n.t('gte.kpi.avgDelta') }}</span>
              <span class="tp-kpi-value">{{ sum.meanAbsWpError }}%</span>
            </div>
          </div>

          <div class="gte-bias-meter">
            <span class="ui-kicker">{{ i18n.t('gte.biasHeading') }}</span>
            <div class="gte-bias-labels">
              <span>{{ i18n.t('gte.biasBlack') }}</span>
              <span>{{ signedBiasLabel(sum.meanSignedWpError) }}</span>
              <span>{{ i18n.t('gte.biasWhite') }}</span>
            </div>
            <div class="gte-bias-track" aria-hidden="true">
              <span class="gte-bias-center"></span>
              <span class="gte-bias-pin" [style.left.%]="biasPinPercent(sum.meanSignedWpError)"></span>
            </div>
            @if (sum.insights.length > 0) {
              <ul class="gte-insights">
                @for (code of sum.insights; track code) {
                  <li>{{ formatInsight(code, sum) }}</li>
                }
              </ul>
            }
          </div>

          @if (sum.biggestMisses.length > 0) {
            <span class="ui-kicker">{{ i18n.t('gte.missesHeading') }}</span>
            <div class="gte-missed">
              @for (item of sum.biggestMisses; track item.ply) {
                <button type="button" class="gte-missed-row" (click)="closed.emit(item.ply)">
                  <div>
                    <div>{{ item.moveLabel }}</div>
                    <div class="gte-missed-sub">
                      {{ i18n.t('evalGuess.yourEstimate') }}: {{ item.result.userGuessText }} · Stockfish: {{ item.result.engineBand.symbol }} {{ item.result.engineScoreText }}
                    </div>
                  </div>
                  <span class="tp-pill" [class.warn]="item.result.tier !== 'opposite'" [class.bad]="item.result.tier === 'opposite'">
                    {{ item.result.accuracy }}%
                  </span>
                </button>
              }
            </div>
          }

          <div class="tp-actions">
            <button type="button" class="ui-btn accent" (click)="restartSetup()">{{ i18n.t('gte.newSession') }}</button>
            <button type="button" class="ui-btn ink" (click)="closed.emit(currentPly())">{{ i18n.t('gtm.backAnalysis') }}</button>
          </div>
        </section>
      }

      <app-bottom-sheet [open]="setup()" [title]="i18n.t('gte.title')" (closed)="closed.emit(0)">
        <div class="tp-sheet-form">
          <div class="tp-field">
            <span class="tp-field-label">{{ i18n.t('gte.positionCount') }}</span>
            <div class="ui-seg" role="group" [attr.aria-label]="i18n.t('gte.positionCount')">
              <button type="button" [class.active]="preset === 6" (click)="preset = 6">6</button>
              <button type="button" [class.active]="preset === 10" (click)="preset = 10">10</button>
              <button type="button" [class.active]="preset === 15" (click)="preset = 15">15</button>
              <button type="button" [class.active]="preset === 'all'" (click)="preset = 'all'">{{ i18n.t('gte.presetAll') }}</button>
            </div>
          </div>

          <div class="tp-field">
            <label for="gte-start">{{ i18n.t('gtm.startMove') }}</label>
            <input id="gte-start" class="tp-input" type="number" min="1" [(ngModel)]="startMove" />
          </div>

          <div class="tp-field">
            <span class="tp-field-label">{{ i18n.t('gte.orientation') }}</span>
            <div class="ui-seg" role="group" [attr.aria-label]="i18n.t('gte.orientation')">
              <button type="button" [class.active]="orientation === 'white'" (click)="orientation = 'white'">{{ i18n.t('common.white') }}</button>
              <button type="button" [class.active]="orientation === 'black'" (click)="orientation = 'black'">{{ i18n.t('common.black') }}</button>
              <button type="button" [class.active]="orientation === 'turn'" (click)="orientation = 'turn'">{{ i18n.t('gte.orientationTurn') }}</button>
            </div>
          </div>

          <button type="button" class="ui-btn accent" (click)="start()">
            <app-icon name="play"></app-icon>
            {{ i18n.t('rush.start') }}
          </button>
        </div>
      </app-bottom-sheet>
    </main>
  `,
})
export class GuessTheEvalComponent implements OnDestroy {
  protected readonly i18n = inject(I18nService);
  protected readonly bands = EVAL_BANDS;
  protected readonly Math = Math;
  private readonly engine = inject(StockfishService);
  private readonly sound = inject(SoundService);

  readonly game = input.required<PgnLibraryGame>();
  readonly closed = output<number>();

  readonly setup = signal(true);
  readonly finished = signal(false);
  readonly plies = signal<number[]>([]);
  readonly stepIndex = signal(0);

  readonly inputMode = signal<'band' | 'precise'>('band');
  readonly selectedBand = signal<EvalBandId>('equal');
  readonly preciseCp = signal(0);

  readonly loadingEngine = signal(false);
  readonly waitingEngine = signal(false);
  readonly currentLines = signal<EngineLine[]>([]);
  readonly revealedRecord = signal<EvalGuessSessionRecord | null>(null);
  readonly records = signal<EvalGuessSessionRecord[]>([]);

  preset: EvalSessionCountPreset = 10;
  startMove = 8;
  orientation: EvalSessionOrientation = 'white';

  private pendingGuess: EvalGuessInput | null = null;
  private probeToken = 0;
  private alive = true;

  readonly totalPositions = computed(() => this.plies().length);
  readonly currentPly = computed(() => this.plies()[this.stepIndex()] ?? 0);
  readonly currentPosition = computed(() => this.game().positions[this.currentPly()] ?? this.game().positions[0]);
  readonly turnColor = computed<'white' | 'black'>(() =>
    this.currentPosition().fen.split(' ')[1] === 'b' ? 'black' : 'white',
  );
  readonly boardOrientation = computed<'white' | 'black' | undefined>(() =>
    this.orientation === 'turn' ? undefined : this.orientation,
  );
  readonly progressPercent = computed(() => {
    const total = this.totalPositions();
    if (total === 0) return 0;
    const completed = this.stepIndex() + (this.revealedRecord() ? 1 : 0);
    return Math.round((completed / total) * 100);
  });
  readonly lastMove = computed<[Key, Key] | null>(() => {
    const ply = this.currentPly();
    const prev = ply > 0 ? this.game().uciMoves[ply - 1] : '';
    return prev && prev.length >= 4 ? [prev.slice(0, 2) as Key, prev.slice(2, 4) as Key] : null;
  });
  readonly gameNextSan = computed(() => this.game().positions[this.currentPly() + 1]?.san ?? '');
  readonly bestMoveUci = computed(() => this.currentLines()[0]?.pv[0]);
  readonly pvSanLine = computed(() => {
    const pv = this.currentLines()[0]?.pv ?? [];
    if (pv.length === 0) return '';
    return this.uciPvToSan(this.currentPosition().fen, pv.slice(0, 5)).join(' ');
  });
  readonly preciseBand = computed(() => bandForCp(this.preciseCp()));
  readonly formattedPreciseCp = computed(() => {
    const pawns = this.preciseCp() / 100;
    return `${pawns >= 0 ? '+' : ''}${pawns.toFixed(2)}`;
  });
  readonly summary = computed(() => summarizeEvalGuessSession(this.records()));

  @HostListener('window:keydown', ['$event'])
  onKeyDown(event: KeyboardEvent): void {
    if (this.setup() || this.finished()) return;
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    const target = event.target as HTMLElement | null;
    if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;

    if (!this.revealedRecord()) {
      if (this.inputMode() === 'band' && event.key >= '1' && event.key <= '7') {
        const band = EVAL_BANDS[Number(event.key) - 1];
        if (band) {
          this.selectedBand.set(band.id);
          event.preventDefault();
        }
      } else if (event.key === 'Enter') {
        this.submitGuess();
        event.preventDefault();
      }
    } else if (event.key === 'Enter' || event.key === 'ArrowRight') {
      this.nextPosition();
      event.preventDefault();
    }
  }

  start(): void {
    const selected = selectEvalGuessPlies(this.game(), {
      startMove: this.startMove,
      preset: this.preset,
    });
    this.plies.set(selected);
    this.records.set([]);
    this.stepIndex.set(0);
    this.finished.set(selected.length === 0);
    this.setup.set(false);
    if (selected.length > 0) {
      void this.loadCurrentPosition();
    }
  }

  restartSetup(): void {
    this.probeToken += 1;
    this.finished.set(false);
    this.revealedRecord.set(null);
    this.setup.set(true);
  }

  onPreciseInput(event: Event): void {
    const value = Number((event.target as HTMLInputElement).value);
    if (Number.isFinite(value)) {
      this.preciseCp.set(value);
    }
  }

  submitGuess(): void {
    if (this.revealedRecord()) return;
    const guess: EvalGuessInput =
      this.inputMode() === 'band'
        ? { mode: 'band', bandId: this.selectedBand() }
        : { mode: 'precise', cp: this.preciseCp() };

    this.pendingGuess = guess;
    const lines = this.currentLines();
    if (lines.length > 0) {
      this.completeReveal(guess, lines);
    } else {
      this.waitingEngine.set(true);
      if (!this.loadingEngine()) {
        void this.loadCurrentPosition();
      }
    }
  }

  nextPosition(): void {
    const next = this.stepIndex() + 1;
    if (next >= this.totalPositions()) {
      this.finished.set(true);
      this.revealedRecord.set(null);
      return;
    }
    this.stepIndex.set(next);
    void this.loadCurrentPosition();
  }

  bandLabelKey(id: EvalBandId): TranslationKey {
    return BAND_LABEL_KEYS[id];
  }

  tierKey(tier: EvalGuessResult['tier']): TranslationKey {
    switch (tier) {
      case 'exact':
        return 'evalGuess.tier.exact';
      case 'close':
        return 'evalGuess.tier.close';
      case 'far':
        return 'evalGuess.tier.far';
      case 'opposite':
        return 'evalGuess.tier.opposite';
    }
  }

  signedBiasLabel(meanSignedWpError: number): string {
    if (Math.abs(meanSignedWpError) < 3) {
      return this.i18n.t('gte.biasNeutral');
    }
    return `${meanSignedWpError > 0 ? '+' : ''}${meanSignedWpError}%`;
  }

  biasPinPercent(meanSignedWpError: number): number {
    const clamped = Math.max(-35, Math.min(35, meanSignedWpError));
    return Math.round(50 + (clamped / 35) * 45);
  }

  formatInsight(code: EvalBiasInsightCode, summary: ReturnType<typeof summarizeEvalGuessSession>): string {
    return this.i18n.t(INSIGHT_KEYS[code], {
      delta: Math.abs(summary.meanSignedWpError),
      tactical: summary.tacticalAccuracy ?? 0,
      stable: summary.stableAccuracy ?? 0,
    });
  }

  private async loadCurrentPosition(): Promise<void> {
    const token = ++this.probeToken;
    const fen = this.currentPosition().fen;
    this.revealedRecord.set(null);
    this.currentLines.set([]);
    this.pendingGuess = null;
    this.waitingEngine.set(false);
    this.loadingEngine.set(true);

    const lines = await this.engine.evaluatePositionMultiPv(fen, 14, 2);
    if (!this.alive || token !== this.probeToken) {
      return;
    }

    const resolved = lines ?? [];
    this.currentLines.set(resolved);
    this.loadingEngine.set(false);

    if (this.pendingGuess && this.waitingEngine() && resolved.length > 0) {
      this.completeReveal(this.pendingGuess, resolved);
    } else if (this.waitingEngine() && resolved.length === 0) {
      this.waitingEngine.set(false);
    }
  }

  private completeReveal(guess: EvalGuessInput, lines: EngineLine[]): void {
    const primary = lines[0];
    if (!primary) return;

    const pos = this.currentPosition();
    const result = scoreEvalGuess(guess, primary.score);
    const character = detectPositionCharacter(lines);
    const record: EvalGuessSessionRecord = {
      ply: this.currentPly(),
      moveLabel: pos.label || `#${this.currentPly()}`,
      fen: pos.fen,
      guess,
      result,
      character,
      signedWpError: result.userWpPercent - result.engineWpPercent,
      turnColor: this.turnColor(),
    };

    this.waitingEngine.set(false);
    this.pendingGuess = null;
    this.revealedRecord.set(record);
    this.records.update((list) => [...list, record]);
    this.sound.play(result.tier === 'exact' ? 'success' : result.tier === 'close' ? 'move' : 'error');
  }

  private uciPvToSan(fen: string, pv: string[]): string[] {
    const board = new Chess(fen);
    const san: string[] = [];
    for (const uci of pv) {
      if (uci.length < 4) break;
      try {
        const moved = board.move({
          from: uci.slice(0, 2),
          to: uci.slice(2, 4),
          promotion: uci.length > 4 ? uci[4] : undefined,
        });
        if (!moved) break;
        san.push(moved.san);
      } catch {
        break;
      }
    }
    return san;
  }

  ngOnDestroy(): void {
    this.alive = false;
    this.probeToken += 1;
  }
}
