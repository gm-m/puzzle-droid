import { ChangeDetectionStrategy, Component, computed, effect, inject, input, output, signal } from '@angular/core';
import type { EngineLine } from '../../models/engine.models';
import { I18nService, type TranslationKey } from '../../i18n/i18n.service';
import {
  EVAL_BANDS,
  bandForCp,
  detectPositionCharacter,
  scoreEvalGuess,
  type EvalBandId,
  type EvalGuessInput,
  type EvalGuessResult,
} from '../../utils/eval-guess';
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

@Component({
  selector: 'app-eval-guess-card',
  standalone: true,
  imports: [AppIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [`
    :host {
      display: block;
      min-width: 0;
    }
    .eg-card {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: 10px;
      padding: var(--space-3);
      border-radius: var(--radius-md);
      background: var(--surface-1);
      border: 1px solid var(--border-color);
      box-shadow: var(--shadow-xs);
    }
    .eg-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding-bottom: 6px;
      border-bottom: 1px solid var(--surface-2n);
    }
    .eg-title-wrap {
      display: flex;
      align-items: center;
      gap: 8px;
      min-width: 0;
      h2 {
        margin: 0;
        font-size: 0.92rem;
        text-transform: uppercase;
        letter-spacing: 0.05em;
        color: var(--text-muted);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
    }
    .eg-avg {
      padding: 2px 8px;
      border-radius: 999px;
      background: var(--primary-soft);
      color: var(--accent);
      font-family: var(--font-mono);
      font-size: 11px;
      font-weight: 700;
      white-space: nowrap;
    }
    .eg-close {
      width: 34px;
      height: 34px;
      min-width: 34px;
      border: 0;
      border-radius: 8px;
      background: transparent;
      color: var(--ink-2);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      &:hover {
        background: var(--surface-2n);
        color: var(--ink);
      }
    }
    .eg-mode-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }
    .eg-prompt {
      margin: 0;
      font-size: 13px;
      font-weight: 600;
      color: var(--ink);
    }
    .eg-mode-switch {
      display: inline-flex;
      border: 1px solid var(--line);
      border-radius: 999px;
      padding: 2px;
      background: var(--surface-2);
      button {
        border: 0;
        border-radius: 999px;
        padding: 3px 9px;
        min-height: 24px;
        background: transparent;
        color: var(--ink-2);
        font-size: 11px;
        font-weight: 700;
        cursor: pointer;
        &.active {
          background: var(--accent);
          color: #fff;
        }
      }
    }
    .eg-bands {
      display: grid;
      grid-template-columns: repeat(7, minmax(0, 1fr));
      gap: 4px;
    }
    .eg-band-btn {
      display: grid;
      place-items: center;
      min-height: 40px;
      padding: 4px 2px;
      border: 1px solid var(--line);
      border-radius: 10px;
      background: var(--surface);
      color: var(--ink);
      font-family: var(--font-mono);
      font-size: 14px;
      font-weight: 700;
      cursor: pointer;
      transition: border-color 120ms ease, background-color 120ms ease;
      &.black-side {
        background: color-mix(in srgb, var(--ink) 6%, var(--surface));
      }
      &.white-side {
        background: color-mix(in srgb, var(--surface-elevated) 92%, var(--primary-soft));
      }
      &.active {
        border-color: var(--accent);
        background: var(--primary-soft);
        color: var(--accent);
        box-shadow: 0 0 0 1px var(--accent);
      }
    }
    .eg-band-caption {
      margin: 0;
      font-size: 12px;
      color: var(--ink-2);
      text-align: center;
      font-weight: 600;
    }
    .eg-precise {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: 6px;
    }
    .eg-slider-head {
      display: flex;
      justify-content: space-between;
      align-items: baseline;
      gap: 8px;
      strong {
        font-family: var(--font-mono);
        font-size: 15px;
        color: var(--accent);
      }
      span {
        font-size: 12px;
        color: var(--ink-2);
        font-weight: 600;
      }
    }
    .eg-slider-track {
      display: grid;
      grid-template-columns: auto minmax(0, 1fr) auto;
      align-items: center;
      gap: 8px;
      font-family: var(--font-mono);
      font-size: 11px;
      color: var(--ink-2);
      input[type='range'] {
        width: 100%;
        accent-color: var(--accent);
        cursor: pointer;
      }
    }
    .eg-submit {
      min-height: 40px;
      border: 0;
      border-radius: var(--radius-sm);
      background: var(--accent);
      color: #fff;
      font-weight: 700;
      font-size: 13.5px;
      cursor: pointer;
      &:disabled {
        opacity: 0.55;
        cursor: not-allowed;
      }
    }
    .eg-result-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      flex-wrap: wrap;
    }
    .eg-tier-pill {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 4px 10px;
      border-radius: 999px;
      font-size: 12.5px;
      font-weight: 700;
      &.exact {
        background: var(--good-soft);
        color: var(--good);
        border: 1px solid var(--success-border);
      }
      &.close {
        background: var(--info-soft);
        color: var(--info);
        border: 1px solid var(--info-border);
      }
      &.far {
        background: var(--warning-soft);
        color: var(--warning);
        border: 1px solid var(--warning-border);
      }
      &.opposite {
        background: var(--bad-soft);
        color: var(--bad);
        border: 1px solid var(--danger-border);
      }
    }
    .eg-char-pill {
      padding: 3px 8px;
      border-radius: 999px;
      font-size: 11px;
      font-weight: 700;
      border: 1px solid var(--border-color);
      background: var(--surface-2);
      color: var(--ink-2);
      &.tactical {
        border-color: var(--warning-border);
        background: var(--warning-soft);
        color: var(--warning);
      }
    }
    /* Dual-marker comparison bar */
    .eg-compare-bar-wrap {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: 5px;
    }
    .eg-bar {
      position: relative;
      height: 18px;
      border-radius: 999px;
      background: linear-gradient(90deg, #27272a 0%, #27272a 50%, #f4f4f5 50%, #f4f4f5 100%);
      border: 1px solid var(--border-strong);
      overflow: visible;
    }
    .eg-bar-mid {
      position: absolute;
      left: 50%;
      top: 0;
      bottom: 0;
      width: 1px;
      background: var(--ink-2);
      opacity: 0.45;
    }
    .eg-bar-delta {
      position: absolute;
      top: 3px;
      bottom: 3px;
      border-radius: 999px;
      opacity: 0.65;
      &.exact { background: var(--good); }
      &.close { background: var(--info); }
      &.far { background: var(--warning); }
      &.opposite { background: var(--bad); }
    }
    .eg-marker {
      position: absolute;
      top: 50%;
      width: 14px;
      height: 14px;
      border-radius: 50%;
      transform: translate(-50%, -50%);
      border: 2px solid var(--surface);
      box-shadow: 0 1px 4px rgba(0, 0, 0, 0.35);
      &.user {
        background: var(--accent);
        z-index: 2;
      }
      &.engine {
        background: var(--good);
        z-index: 3;
      }
    }
    .eg-bar-legend {
      display: flex;
      justify-content: space-between;
      gap: 8px;
      flex-wrap: wrap;
      font-size: 12px;
      color: var(--ink-2);
    }
    .eg-legend-item {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      strong {
        color: var(--ink);
        font-family: var(--font-mono);
      }
    }
    .eg-dot {
      width: 8px;
      height: 8px;
      border-radius: 50%;
      flex: 0 0 auto;
      &.user { background: var(--accent); }
      &.engine { background: var(--good); }
    }
    .eg-pv {
      display: flex;
      align-items: center;
      gap: 6px;
      flex-wrap: wrap;
      font-size: 12px;
      color: var(--ink-2);
    }
    .eg-pv-btn {
      padding: 3px 7px;
      border: 1px solid var(--line);
      border-radius: 6px;
      background: var(--surface-2n);
      color: var(--ink);
      font-family: var(--font-mono);
      font-size: 12px;
      font-weight: 600;
      cursor: pointer;
      &:hover {
        border-color: var(--accent);
        color: var(--accent);
      }
    }
    .eg-actions {
      display: flex;
      gap: 8px;
      button {
        flex: 1 1 0;
        min-height: 36px;
        border-radius: var(--radius-sm);
        border: 1px solid var(--border-strong);
        background: var(--surface-2);
        color: var(--ink);
        font-size: 12.5px;
        font-weight: 700;
        cursor: pointer;
        &:hover {
          background: var(--surface-2n);
        }
      }
    }
  `],
  template: `
    <section class="eg-card" [attr.aria-label]="i18n.t('evalGuess.title')">
      <div class="eg-head">
        <div class="eg-title-wrap">
          <h2>{{ i18n.t('evalGuess.title') }}</h2>
          @if (attempts() > 0) {
            <span class="eg-avg">{{ i18n.t('evalGuess.sessionAvg', { avg: sessionAverage(), count: attempts() }) }}</span>
          }
        </div>
        <button type="button" class="eg-close" [attr.aria-label]="i18n.t('common.close')" (click)="closed.emit()">
          <app-icon name="close"></app-icon>
        </button>
      </div>

      @if (!revealedResult()) {
        <div class="eg-mode-row">
          <p class="eg-prompt">{{ i18n.t('evalGuess.prompt') }}</p>
          <div class="eg-mode-switch" role="group" [attr.aria-label]="i18n.t('evalGuess.inputMode')">
            <button type="button" [class.active]="inputMode() === 'band'" (click)="inputMode.set('band')">
              {{ i18n.t('evalGuess.modeBands') }}
            </button>
            <button type="button" [class.active]="inputMode() === 'precise'" (click)="inputMode.set('precise')">
              {{ i18n.t('evalGuess.modePrecise') }}
            </button>
          </div>
        </div>

        @if (inputMode() === 'band') {
          <div class="eg-bands" role="group" [attr.aria-label]="i18n.t('evalGuess.prompt')">
            @for (band of bands; track band.id) {
              <button
                type="button"
                class="eg-band-btn"
                [class.black-side]="band.sign === -1"
                [class.white-side]="band.sign === 1"
                [class.active]="selectedBand() === band.id"
                [attr.aria-pressed]="selectedBand() === band.id"
                [title]="i18n.t(bandLabelKey(band.id))"
                (click)="selectedBand.set(band.id)"
              >
                {{ band.symbol }}
              </button>
            }
          </div>
          <p class="eg-band-caption">{{ i18n.t(bandLabelKey(selectedBand())) }}</p>
        } @else {
          <div class="eg-precise">
            <div class="eg-slider-head">
              <strong>{{ formattedPreciseCp() }}</strong>
              <span>{{ i18n.t(bandLabelKey(preciseBand().id)) }}</span>
            </div>
            <div class="eg-slider-track">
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
          </div>
        }

        <button type="button" class="eg-submit" [disabled]="submittedWaiting() && loading()" (click)="submitGuess()">
          {{ submittedWaiting() && loading() ? i18n.t('evalGuess.waitingEngine') : i18n.t('evalGuess.confirm') }}
        </button>
        @if (canStartGameSession()) {
          <div class="eg-actions">
            <button type="button" (click)="startGameSession.emit()">{{ i18n.t('gte.startFromAnalysis') }}</button>
          </div>
        }
      } @else {
        @let res = revealedResult()!;
        <div class="eg-result-head">
          <span class="eg-tier-pill" [class]="res.tier" role="status">
            {{ i18n.t(tierKey(res.tier)) }} · {{ res.accuracy }}%
          </span>
          @if (positionCharacter(); as char) {
            <span class="eg-char-pill" [class.tactical]="char === 'tactical'">
              {{ char === 'tactical' ? i18n.t('evalGuess.charTactical') : i18n.t('evalGuess.charStable') }}
            </span>
          }
        </div>

        <div class="eg-compare-bar-wrap">
          <div class="eg-bar" aria-hidden="true">
            <span class="eg-bar-mid"></span>
            <span
              class="eg-bar-delta"
              [class]="res.tier"
              [style.left.%]="Math.min(res.userWpPercent, res.engineWpPercent)"
              [style.width.%]="Math.max(2, Math.abs(res.engineWpPercent - res.userWpPercent))"
            ></span>
            <span class="eg-marker user" [style.left.%]="res.userWpPercent"></span>
            <span class="eg-marker engine" [style.left.%]="res.engineWpPercent"></span>
          </div>
          <div class="eg-bar-legend">
            <span class="eg-legend-item">
              <span class="eg-dot user" aria-hidden="true"></span>
              {{ i18n.t('evalGuess.yourEstimate') }}: <strong>{{ res.userGuessText }}</strong>
            </span>
            <span class="eg-legend-item">
              <span class="eg-dot engine" aria-hidden="true"></span>
              Stockfish: <strong>{{ res.engineBand.symbol }} {{ res.engineScoreText }}</strong> ({{ res.engineWpPercent }}%)
            </span>
          </div>
        </div>

        @if (pvSanMoves().length > 0) {
          <div class="eg-pv">
            <span>{{ i18n.t('evalGuess.bestLine') }}:</span>
            @for (san of pvSanMoves(); track $index; let idx = $index) {
              <button type="button" class="eg-pv-btn" (click)="pvMoveSelected.emit(idx)">{{ san }}</button>
            }
          </div>
        }

        <div class="eg-actions">
          <button type="button" (click)="resetCurrent()">{{ i18n.t('evalGuess.retry') }}</button>
          <button type="button" (click)="closed.emit()">{{ i18n.t('evalGuess.backToEngine') }}</button>
        </div>
      }
    </section>
  `,
})
export class EvalGuessCardComponent {
  protected readonly i18n = inject(I18nService);
  protected readonly bands = EVAL_BANDS;
  protected readonly Math = Math;

  readonly fen = input.required<string>();
  readonly engineLines = input<EngineLine[]>([]);
  readonly pvSanMoves = input<string[]>([]);
  readonly loading = input(false);
  readonly canStartGameSession = input(false);

  readonly revealedChange = output<boolean>();
  readonly pvMoveSelected = output<number>();
  readonly startGameSession = output<void>();
  readonly closed = output<void>();

  readonly inputMode = signal<'band' | 'precise'>('band');
  readonly selectedBand = signal<EvalBandId>('equal');
  readonly preciseCp = signal(0);
  readonly submittedInput = signal<EvalGuessInput | null>(null);
  readonly submittedWaiting = signal(false);
  readonly revealedResult = signal<EvalGuessResult | null>(null);

  readonly attempts = signal(0);
  private readonly accuracySum = signal(0);
  readonly sessionAverage = computed(() =>
    this.attempts() > 0 ? Math.round(this.accuracySum() / this.attempts()) : 0,
  );

  readonly preciseBand = computed(() => bandForCp(this.preciseCp()));
  readonly formattedPreciseCp = computed(() => {
    const pawns = this.preciseCp() / 100;
    return `${pawns >= 0 ? '+' : ''}${pawns.toFixed(2)}`;
  });

  readonly positionCharacter = computed(() => detectPositionCharacter(this.engineLines()));

  private lastFen = '';

  constructor() {
    effect(() => {
      const currentFen = this.fen();
      if (currentFen !== this.lastFen) {
        this.lastFen = currentFen;
        this.submittedInput.set(null);
        this.submittedWaiting.set(false);
        this.revealedResult.set(null);
        this.revealedChange.emit(false);
      }
    });

    effect(() => {
      const pending = this.submittedInput();
      const lines = this.engineLines();
      if (pending && this.submittedWaiting() && lines.length > 0 && !this.revealedResult()) {
        this.finishReveal(pending, lines[0]);
      }
    });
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

  onPreciseInput(event: Event): void {
    const value = Number((event.target as HTMLInputElement).value);
    if (Number.isFinite(value)) {
      this.preciseCp.set(value);
    }
  }

  submitGuess(): void {
    const guess: EvalGuessInput =
      this.inputMode() === 'band'
        ? { mode: 'band', bandId: this.selectedBand() }
        : { mode: 'precise', cp: this.preciseCp() };

    this.submittedInput.set(guess);
    const primary = this.engineLines()[0];
    if (primary) {
      this.finishReveal(guess, primary);
    } else {
      this.submittedWaiting.set(true);
    }
  }

  resetCurrent(): void {
    this.submittedInput.set(null);
    this.submittedWaiting.set(false);
    this.revealedResult.set(null);
    this.revealedChange.emit(false);
  }

  private finishReveal(guess: EvalGuessInput, primary: EngineLine): void {
    const result = scoreEvalGuess(guess, primary.score);
    this.submittedWaiting.set(false);
    this.revealedResult.set(result);
    this.attempts.update((n) => n + 1);
    this.accuracySum.update((sum) => sum + result.accuracy);
    this.revealedChange.emit(true);
  }
}
