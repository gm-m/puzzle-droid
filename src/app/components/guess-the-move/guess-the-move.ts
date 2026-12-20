import { ChangeDetectionStrategy, Component, OnDestroy, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import type { Key } from 'chessground/types';
import type { PgnLibraryGame } from '../../models/library.models';
import type { BoardMove } from '../chess-board/chess-board';
import { SoundService } from '../../services/sound.service';
import { StockfishService } from '../../services/stockfish.service';
import { I18nService } from '../../i18n/i18n.service';
import { asCentipawns } from '../../utils/training-chess';
import { TrainingBoardComponent } from '../training-board/training-board';
import { AppBottomSheetComponent } from '../ui/app-bottom-sheet/app-bottom-sheet';
import { AppIconComponent } from '../ui/app-icon/app-icon';
import { RefutationStripComponent } from '../refutation-strip/refutation-strip';
import type { Mistake } from '../../services/refutation.service';

@Component({
  selector: 'app-guess-the-move',
  imports: [FormsModule, TrainingBoardComponent, AppBottomSheetComponent, AppIconComponent, RefutationStripComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: '../training-board/training-page.scss',
  styles: [`
    .gtm-missed { display: grid; grid-template-columns: minmax(0, 1fr); gap: 8px; }
    .gtm-missed-row {
      display: flex; align-items: center; justify-content: space-between; gap: 10px;
      padding: 10px 12px; border: 1px solid var(--line); border-radius: 14px;
      background: var(--bg); color: var(--ink); font-size: 14px; font-weight: 600; cursor: pointer; text-align: left;
    }
    .gtm-missed-row:hover { background: var(--surface-2n); }
  `],
  template: `
    <main id="main-content">
      <header class="tp-head">
        <button type="button" class="ui-icon-btn" [attr.aria-label]="i18n.t('gtm.backAnalysis')" [title]="i18n.t('gtm.backAnalysis')" (click)="closed.emit(index())">
          <app-icon name="arrow-left"></app-icon>
        </button>
        <div class="tp-head-copy">
          <span class="ui-kicker">{{ i18n.t('gtm.kicker') }}</span>
          <h1 class="ui-display">{{ i18n.t('gtm.title') }}</h1>
          @if (game().white && game().black) {
            <p class="tp-head-sub">{{ game().white }} – {{ game().black }}</p>
          }
        </div>
        <div class="tp-head-trail">
          @if (scoresCount() > 0) {
            <span class="tp-pill" [class.good]="average() >= 80" [class.warn]="average() >= 50 && average() < 80" [class.bad]="average() < 50">
              {{ average() }}%
            </span>
          }
        </div>
      </header>

      @if (index() < game().uciMoves.length) {
        <div class="tp-progress-wrap">
          <div class="tp-progress-meta">
            <span>{{ i18n.t('gtm.ply', { current: index() + 1, total: game().uciMoves.length }) }}</span>
            <span>{{ progressPercent() }}%</span>
          </div>
          <div class="tp-progress-track">
            <div class="tp-progress-fill" [style.width.%]="progressPercent()"></div>
          </div>
        </div>

        <div class="tp-layout">
          <div class="tp-board-col">
            <section class="ui-card tp-board-card">
              <div class="tp-board-wrap">
                <app-training-board
                  [fen]="position().fen"
                  [orientation]="color === 'black' ? 'black' : 'white'"
                  [lastMove]="lastMove()"
                  [enabled]="!setup() && !busy() && !answered()"
                  (moved)="play($event)"
                />
              </div>
              <div class="tp-board-meta">
                <span class="tp-turn">
                  <span class="tp-turn-dot" [class.black]="position().fen.split(' ')[1] === 'b'" aria-hidden="true"></span>
                  {{ busy() ? i18n.t('gtm.evaluating') : position().fen.split(' ')[1] === 'w' ? i18n.t('gtm.turnWhite') : i18n.t('gtm.turnBlack') }}
                </span>
                @if (game().positions[index()].label && index() > 0) {
                  <span class="tp-pill">{{ game().positions[index()].label }}</span>
                }
              </div>
            </section>
          </div>

          <div class="tp-side-col">
            @if (message()) {
              <p class="tp-banner" [class.good]="tone() === 'good'" [class.warn]="tone() === 'warn'" [class.bad]="tone() === 'bad'" role="status">
                {{ message() }}
              </p>
            }

            @if (comment()) {
              <div class="tp-comment">
                <span class="ui-kicker">{{ i18n.t('analysis.comment.title') }}</span>
                <p>{{ comment() }}</p>
              </div>
            }

            @if (mistake(); as wrong) {
              <div>
                <app-refutation-strip [mistake]="wrong" />
              </div>
            }

            <section class="ui-card tp-card">
              <div class="tp-actions tp-actions-grow">
                @if (answered()) {
                  <button type="button" class="ui-btn accent" (click)="advance()">
                    {{ i18n.t('gtm.continueMaster') }}
                  </button>
                  @if (!revealed()) {
                    <button type="button" class="ui-btn ghost" (click)="reveal()">
                      <app-icon name="hint"></app-icon>
                      {{ i18n.t('gtm.showMaster') }}
                    </button>
                  }
                  <button type="button" class="ui-btn subtle" (click)="retry()">{{ i18n.t('rush.review.retry') }}</button>
                }
                <button type="button" class="ui-btn subtle" (click)="closed.emit(index())">{{ i18n.t('gtm.backAnalysis') }}</button>
              </div>
            </section>
          </div>
        </div>
      } @else {
        @if (comment()) {
          <div class="tp-comment">
            <span class="ui-kicker">{{ i18n.t('gtm.finalComment') }}</span>
            <p>{{ comment() }}</p>
          </div>
        }

        <section class="ui-card tp-card">
          <span class="ui-kicker">{{ i18n.t('gtm.completed') }}</span>
          <h2 class="ui-display">{{ i18n.t('gtm.summary') }}</h2>
          <p class="tp-banner good">{{ i18n.t('gtm.summaryMeta', { avg: average(), exact: exact(), alt: alternatives() }) }}</p>

          <div class="tp-kpi-grid">
            <div class="tp-kpi">
              <span class="tp-kpi-label">{{ i18n.t('gtm.score') }}</span>
              <span class="tp-kpi-value">{{ average() }}%</span>
            </div>
            <div class="tp-kpi">
              <span class="tp-kpi-label">{{ i18n.t('gtm.master') }}</span>
              <span class="tp-kpi-value">{{ exact() }}</span>
            </div>
            <div class="tp-kpi">
              <span class="tp-kpi-label">{{ i18n.t('gtm.alternatives') }}</span>
              <span class="tp-kpi-value">{{ alternatives() }}</span>
            </div>
          </div>

          @if (missed().length) {
            <span class="ui-kicker">{{ i18n.t('gtm.missedHeading') }}</span>
            <div class="gtm-missed">
              @for (ply of missed(); track ply) {
                <button type="button" class="gtm-missed-row" (click)="closed.emit(ply)">
                  <span>{{ i18n.t('gtm.reviewMove', { label: game().positions[ply + 1].label }) }}</span>
                  <app-icon name="chevron-right"></app-icon>
                </button>
              }
            </div>
          }

          <div class="tp-actions">
            <button type="button" class="ui-btn ink" (click)="closed.emit(index())">{{ i18n.t('gtm.backAnalysis') }}</button>
          </div>
        </section>
      }

      <app-bottom-sheet [open]="setup()" [title]="i18n.t('gtm.title')" (closed)="closed.emit(0)">
        <div class="tp-sheet-form">
          <div class="tp-field">
            <span class="tp-field-label">{{ i18n.t('analysis.quick.playAs') }}</span>
            <div class="ui-seg" role="group" [attr.aria-label]="i18n.t('review.color')">
              <button type="button" [class.active]="color === 'white'" (click)="color = 'white'">{{ i18n.t('common.white') }}</button>
              <button type="button" [class.active]="color === 'black'" (click)="color = 'black'">{{ i18n.t('common.black') }}</button>
              <button type="button" [class.active]="color === 'both'" (click)="color = 'both'">{{ i18n.t('review.both') }}</button>
            </div>
          </div>

          <div class="tp-field">
            <label for="gtm-start">{{ i18n.t('gtm.startMove') }}</label>
            <input id="gtm-start" class="tp-input" type="number" min="1" [(ngModel)]="startMove" />
          </div>

          <div class="ui-card tp-switch-card">
            <label class="ui-row">
              <span class="ui-row-copy">
                <span class="ui-row-title">{{ i18n.t('gtm.evalTitle') }}</span>
                <span class="ui-row-sub">{{ i18n.t('gtm.evalSub') }}</span>
              </span>
              <input type="checkbox" class="ui-switch" [(ngModel)]="evaluate" />
            </label>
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
export class GuessTheMoveComponent implements OnDestroy {
  protected readonly i18n = inject(I18nService);
  readonly game = input.required<PgnLibraryGame>();
  readonly closed = output<number>();
  private engine = inject(StockfishService);
  private sound = inject(SoundService);
  readonly setup = signal(true);
  readonly index = signal(0);
  readonly revealed = signal(false);
  readonly answered = signal(false);
  readonly busy = signal(false);
  readonly message = signal('');
  readonly tone = signal<'neutral' | 'good' | 'warn' | 'bad'>('neutral');
  readonly comment = signal('');
  readonly mistake = signal<Mistake | null>(null);
  color = 'white';
  startMove = 6;
  evaluate = true;
  private scores = new Map<number, number>();
  private timer?: ReturnType<typeof setTimeout>;
  private alive = true;

  position() {
    return this.game().positions[this.index()];
  }

  lastMove(): [Key, Key] | null {
    const prev = this.index() > 0 ? this.game().uciMoves[this.index() - 1] : '';
    return prev.length >= 4 ? [prev.slice(0, 2) as Key, prev.slice(2, 4) as Key] : null;
  }

  progressPercent(): number {
    const total = this.game().uciMoves.length;
    return total ? Math.round((this.index() / total) * 100) : 0;
  }

  scoresCount() {
    return this.scores.size;
  }

  average() {
    return Math.round([...this.scores.values()].reduce((a, b) => a + b, 0) / (this.scores.size || 1));
  }

  exact() {
    return [...this.scores.values()].filter((n) => n === 100).length;
  }

  alternatives() {
    return [...this.scores.values()].filter((n) => n === 80).length;
  }

  missed() {
    return [...this.scores.keys()].filter((ply) => this.scores.get(ply) !== 100);
  }

  start() {
    this.setup.set(false);
    const start = this.game().positions.findIndex((p) => Number(p.fen.split(' ')[5]) >= Math.max(1, this.startMove));
    this.index.set(start < 0 || start >= this.game().uciMoves.length ? 0 : start);
    this.nextTurn();
  }

  private nextTurn() {
    this.answered.set(false);
    this.revealed.set(false);
    this.mistake.set(null);
    if (this.index() >= this.game().uciMoves.length) return;
    const turn = this.position().fen.split(' ')[1] === 'w' ? 'white' : 'black';
    if (this.color !== 'both' && turn !== this.color) {
      this.busy.set(true);
      this.timer = setTimeout(() => {
        this.busy.set(false);
        this.advance();
      }, 500);
    }
  }

  advance() {
    const comment = this.game().positions[this.index() + 1].comment;
    if (comment) this.comment.set(comment);
    this.index.update((n) => n + 1);
    this.nextTurn();
  }

  reveal() {
    this.revealed.set(true);
    this.tone.set('neutral');
    this.message.set(this.i18n.t('gtm.masterPlayed', { san: this.game().positions[this.index() + 1].san ?? '' }));
  }

  retry() {
    this.answered.set(false);
    this.mistake.set(null);
    this.tone.set('neutral');
    this.message.set(this.i18n.t('rush.review.retry') + '.');
  }

  async play(move: BoardMove) {
    if (this.busy() || this.answered()) return;
    const ply = this.index();
    const fen = this.position().fen;
    const actual = move.from + move.to + (move.promotion ?? '');
    const expected = this.game().uciMoves[ply];
    if (actual === expected) {
      if (!this.scores.has(ply)) this.scores.set(ply, 100);
      this.sound.play('success');
      this.tone.set('good');
      this.message.set(this.i18n.t('gtm.masterMove'));
      this.advance();
      return;
    }
    this.busy.set(true);
    let points = 0;
    let label = this.i18n.t('gtm.different');
    this.tone.set('warn');
    if (this.evaluate) {
      const lines = await this.engine.evaluateMoves(fen, [actual, expected], 12);
      if (!this.alive) return;
      const a = lines?.find((l) => l.pv[0] === actual);
      const b = lines?.find((l) => l.pv[0] === expected);
      if (a && b) {
        const loss = (asCentipawns(b.score) - asCentipawns(a.score)) * (fen.split(' ')[1] === 'w' ? 1 : -1);
        points = loss <= 35 ? 80 : loss <= 120 ? 40 : 0;
        label = points === 80 ? this.i18n.t('gtm.greatAlt') : points === 40 ? this.i18n.t('gtm.inaccurate') : this.i18n.t('gtm.error');
        this.tone.set(points === 80 ? 'good' : points === 40 ? 'warn' : 'bad');
        if (!points) this.mistake.set({ fen, move: actual });
      } else {
        label = this.i18n.t('gtm.evalUnavailable');
      }
    }
    if (!this.scores.has(ply)) this.scores.set(ply, points);
    this.revealed.set(points === 80);
    this.message.set(
      points === 80
        ? `${label} ${this.i18n.t('gtm.masterPlayed', { san: this.game().positions[ply + 1].san ?? '' })}`
        : label
    );
    this.sound.play(points === 80 ? 'move' : 'error');
    this.busy.set(false);
    this.answered.set(true);
  }

  ngOnDestroy() {
    this.alive = false;
    clearTimeout(this.timer);
  }
}
