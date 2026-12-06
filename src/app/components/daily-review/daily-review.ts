import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { Chess } from 'chess.js';
import { DailyReviewService, woodpeckerKey, type DailyReviewItem } from '../../services/daily-review.service';
import { LibraryService } from '../../services/library.service';
import { tacticalThemes } from '../../utils/tactical-themes';
import { TrainingBoardComponent } from '../training-board/training-board';
import type { BoardMove } from '../chess-board/chess-board';

@Component({
  selector:'app-daily-review', imports:[TrainingBoardComponent, RouterLink], changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl:'../training-board/training-page.scss', template:`<main id="main-content"><h1>{{ theme || 'Ripasso del giorno' }}</h1>
    @if (current(); as item) {
      <p>{{ index + 1 }} / {{ queue.length }} · {{ item.label }}</p>
      <app-training-board [fen]="fen()" [enabled]="!feedback() && !!item.solutionUci.length"
        [orientation]="item.fen.split(' ')[1] === 'w' ? 'white' : 'black'" (moved)="move($event)"/>
      <p role="status">{{ feedback() }}</p>
      @if (feedback()) { <button class="ui-btn accent" (click)="next()">Continua</button> }
      @else if (item.source === 'bookmark') {
        <p>{{ note(item.id) }}</p>
        <div class="actions"><button class="ui-btn" (click)="grade(false)">Da rivedere</button><button class="ui-btn ink" (click)="grade(true)">Ricordata</button></div>
      } @else { <button class="ui-btn subtle" (click)="grade(false)">Mostra soluzione</button> }
    } @else { <p role="status">{{ status() }}</p> }
    <a class="ui-btn" routerLink="/library">Torna alla libreria</a></main>`
})
export class DailyReviewComponent implements OnInit {
  readonly daily = inject(DailyReviewService);
  private readonly library = inject(LibraryService);
  private readonly params = inject(ActivatedRoute).snapshot.queryParamMap;
  readonly theme = this.params.get('theme');
  queue: DailyReviewItem[] = [];
  index = -1;
  private ply = 0;
  private started = 0;
  readonly fen = signal('');
  readonly feedback = signal('');
  readonly status = signal('Caricamento…');
  readonly current = signal<DailyReviewItem | null>(null);
  async ngOnInit() {
    await this.library.load();
    this.daily.refresh();
    const item = this.library.all().find(i => i.id === this.params.get('item'));
    if (this.theme && item) {
      this.queue = item.games.flatMap((game,index) => {
        if (!tacticalThemes(game).includes(this.theme!)) return [];
        const entry = this.daily.puzzle(item, index, woodpeckerKey(item));
        return entry ? [entry] : [];
      });
    } else this.queue = this.daily.dueItems();
    this.next();
  }
  note(id: string) { return this.library.bookmarks().find(b => b.id === id)?.note; }
  next() {
    const item = this.queue[++this.index] ?? null;
    this.current.set(item); this.feedback.set(''); this.ply = 0; this.started = Date.now();
    if (item) this.fen.set(item.fen);
    else this.status.set(this.queue.length ? 'Ripasso completato.' : 'Nessuna posizione in scadenza.');
  }
  move(move: BoardMove) {
    const item = this.current();
    if (!item || this.feedback()) return;
    const chess = new Chess(this.fen());
    if (chess.move(move).lan !== item.solutionUci[this.ply]) { void this.grade(false); return; }
    this.ply++;
    if (this.ply < item.solutionUci.length) chess.move(item.solutionUci[this.ply++]);
    this.fen.set(chess.fen());
    if (this.ply === item.solutionUci.length) void this.grade(true);
  }
  async grade(solved: boolean) {
    const item = this.current();
    if (!item || this.feedback()) return;
    const chess = new Chess(item.fen);
    const solution = item.solutionUci.map(m => chess.move(m).san).join(' ');
    this.feedback.set(solved ? 'Corretto.' : 'Da ripassare. ' + solution);
    try { await this.daily.recordOutcome(item, solved, Date.now() - this.started); }
    catch { this.feedback.set('Impossibile salvare il risultato.'); }
  }
}
