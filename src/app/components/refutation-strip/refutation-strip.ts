import { ChangeDetectionStrategy, Component, OnDestroy, inject, input, output, signal } from '@angular/core';
import { Chess } from 'chess.js';
import { RefutationService, type Mistake, type MoveRefutation } from '../../services/refutation.service';
import { HapticsService } from '../../services/haptics.service';
import { TrainingBoardComponent } from '../training-board/training-board';
import { AppDialogComponent } from '../ui/app-dialog/app-dialog';
import { scoreLabel } from '../../utils/training-chess';

@Component({
  selector: 'app-refutation-strip', imports: [TrainingBoardComponent, AppDialogComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<button class="ui-btn subtle" (click)="explain()">Perché è sbagliata?</button>
    <app-dialog [open]="opened()" title="Confutazione" (closed)="close()">
      @if (opened()) {
        <app-training-board [fen]="result()?.frames?.[cursor()] ?? initial()" [orientation]="orientation()"
          [suggestion]="cursor() === 0 ? wrongUci() : undefined" arrowColor="red"/>
        <p aria-live="polite">{{ message() }} {{ result()?.pvSan?.slice(0, cursor())?.join(' ') }}</p>
        <button class="ui-btn" aria-label="Mossa precedente" [disabled]="!cursor()" (click)="step(-1)">◀</button>
        <button class="ui-btn" aria-label="Mossa successiva" [disabled]="cursor() >= (result()?.pvUci?.length ?? 0)" (click)="step(1)">▶</button>
        <button class="ui-btn ink" (click)="close()">Torna al puzzle</button>
      }
    </app-dialog>`
})
export class RefutationStripComponent implements OnDestroy {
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
    this.opened.set(true); this.visibility.emit(true);
    this.message.set('Calcolo della risposta…');
    try {
      const result = await this.service.explain(mistake);
      if (token !== this.generation) return;
      this.result.set(result);
      this.message.set(result.playedSan + ' · ' + (result.score ? scoreLabel(result.score) : 'Nessuna linea disponibile'));
      this.timer = setInterval(() => {
        if (this.cursor() < result.pvUci.length) this.cursor.update(n => n + 1);
        else clearInterval(this.timer);
      }, 750);
    } catch { if (token === this.generation) this.message.set('Motore non disponibile.'); }
  }

  step(delta: number) { clearInterval(this.timer); this.cursor.update(n => n + delta); }
  close() { ++this.generation; clearInterval(this.timer); if (this.opened()) this.visibility.emit(false); this.opened.set(false); }
  ngOnDestroy() { this.close(); }
}
