import { ChangeDetectionStrategy, Component, HostListener, OnDestroy, inject, input, output, signal } from '@angular/core';
import { Chess } from 'chess.js';
import { RefutationService, type Mistake, type MoveRefutation } from '../../services/refutation.service';
import { HapticsService } from '../../services/haptics.service';
import { I18nService } from '../../i18n/i18n.service';
import { TrainingBoardComponent } from '../training-board/training-board';
import { AppDialogComponent } from '../ui/app-dialog/app-dialog';
import { AppIconComponent } from '../ui/app-icon/app-icon';
import { isPlainKeyEvent } from '../../utils/keyboard';
import { scoreLabel } from '../../utils/training-chess';

@Component({
  selector: 'app-refutation-strip',
  imports: [TrainingBoardComponent, AppDialogComponent, AppIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [`
    .ref-trigger {
      height: 32px;
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 0 12px;
      border: 1px solid var(--danger-border);
      border-radius: 999px;
      background: var(--bad-soft);
      color: var(--bad);
      font-size: 12.5px;
      font-weight: 600;
      cursor: pointer;
    }
    .ref-trigger app-icon { font-size: 14px; }
    .ref-body { display: grid; grid-template-columns: minmax(0, 1fr); gap: 12px; }
    .ref-meta {
      display: flex; align-items: center; justify-content: space-between; gap: 8px;
      padding: 8px 12px; border-radius: 12px; background: var(--surface-2n); font-size: 13.5px; font-weight: 600;
    }
    .ref-score {
      padding: 2px 8px; border-radius: 999px; background: var(--bad-soft); color: var(--bad);
      font-family: var(--font-mono); font-size: 12px; font-weight: 700;
    }
    .ref-pv { display: flex; flex-wrap: wrap; gap: 6px; }
    .ref-move {
      padding: 4px 9px; border: 1px solid var(--line); border-radius: 999px;
      background: var(--bg); color: var(--ink); font-family: var(--font-mono); font-size: 12px; font-weight: 600; cursor: pointer;
    }
    .ref-move.active { border-color: var(--accent); background: var(--primary-soft); color: var(--accent); }
    .ref-controls { display: flex; align-items: center; gap: 8px; }
    .ref-controls .ref-close { flex: 1; }
  `],
  template: `
    <button type="button" class="ref-trigger" (click)="explain()">
      <app-icon name="info"></app-icon>
      {{ i18n.t('ref.trigger') }}
    </button>
    <app-dialog [open]="opened()" [title]="i18n.t('ref.title')" (closed)="close()">
      @if (opened()) {
        <div class="ref-body">
          <div class="ref-meta" aria-live="polite">
            <span>{{ message() }}</span>
            @if (result()?.score; as sc) {
              <span class="ref-score">{{ formatScore(sc) }}</span>
            }
          </div>
          <app-training-board
            [fen]="result()?.frames?.[cursor()] ?? initial()"
            [orientation]="orientation()"
            [suggestion]="cursor() === 0 ? wrongUci() : undefined"
            arrowColor="red"
          />
          @if (result()?.pvSan?.length) {
            <div class="ref-pv">
              @for (san of result()!.pvSan; track $index) {
                <button type="button" class="ref-move" [class.active]="cursor() === $index + 1" (click)="jump($index + 1)">
                  {{ san }}
                </button>
              }
            </div>
          }
          <div class="ref-controls">
            <button type="button" class="ui-icon-btn" [attr.aria-label]="i18n.t('analysis.nav.prev')" [disabled]="!cursor()" (click)="step(-1)">
              <app-icon name="previous"></app-icon>
            </button>
            <button type="button" class="ui-icon-btn" [attr.aria-label]="i18n.t('analysis.nav.next')" [disabled]="cursor() >= (result()?.pvUci?.length ?? 0)" (click)="step(1)">
              <app-icon name="next"></app-icon>
            </button>
            <button type="button" class="ui-btn ink ref-close" (click)="close()">{{ i18n.t('ref.backToPuzzle') }}</button>
          </div>
        </div>
      }
    </app-dialog>
  `,
})
export class RefutationStripComponent implements OnDestroy {
  protected readonly i18n = inject(I18nService);
  readonly formatScore = scoreLabel;
  readonly visibility = output<boolean>();
  readonly mistake = input.required<Mistake>();
  readonly opened = signal(false);
  readonly initial = signal('');
  readonly wrongUci = signal('');
  readonly cursor = signal(0);
  readonly result = signal<MoveRefutation | null>(null);
  readonly message = signal('');
  readonly orientation = signal<'white' | 'black'>('white');
  private readonly service = inject(RefutationService);
  private readonly haptics = inject(HapticsService);
  private timer?: ReturnType<typeof setInterval>;
  private generation = 0;

  async explain() {
    this.haptics.tap();
    const token = ++this.generation;
    const mistake = this.mistake();
    const board = new Chess(mistake.fen);
    this.orientation.set(board.turn() === 'w' ? 'white' : 'black');
    this.wrongUci.set(board.move(mistake.move).lan);
    this.initial.set(board.fen());
    this.result.set(null);
    this.cursor.set(0);
    this.opened.set(true);
    this.visibility.emit(true);
    this.message.set(this.i18n.t('ref.calculating'));
    try {
      const result = await this.service.explain(mistake);
      if (token !== this.generation) return;
      this.result.set(result);
      this.message.set(
        result.score
          ? this.i18n.t('ref.after', { san: result.playedSan })
          : this.i18n.t('ref.noLine', { san: result.playedSan })
      );
      this.timer = setInterval(() => {
        if (this.cursor() < result.pvUci.length) this.cursor.update((n) => n + 1);
        else clearInterval(this.timer);
      }, 750);
    } catch {
      if (token === this.generation) this.message.set(this.i18n.t('ref.unavailable'));
    }
  }

  step(delta: number) {
    clearInterval(this.timer);
    this.cursor.update((n) => n + delta);
  }

  jump(ply: number) {
    clearInterval(this.timer);
    this.cursor.set(ply);
  }

  @HostListener('window:keydown', ['$event'])
  onKeydown(event: KeyboardEvent): void {
    if (!this.opened() || !isPlainKeyEvent(event)) return;
    const max = this.result()?.pvUci?.length ?? 0;
    if (event.key === 'ArrowLeft' && this.cursor() > 0) {
      event.preventDefault();
      this.step(-1);
    } else if (event.key === 'ArrowRight' && this.cursor() < max) {
      event.preventDefault();
      this.step(1);
    } else if (event.key === 'Home') {
      event.preventDefault();
      this.jump(0);
    } else if (event.key === 'End') {
      event.preventDefault();
      this.jump(max);
    }
  }

  close() {
    ++this.generation;
    clearInterval(this.timer);
    if (this.opened()) this.visibility.emit(false);
    this.opened.set(false);
  }

  ngOnDestroy() {
    this.close();
  }
}
