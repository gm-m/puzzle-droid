import { ChangeDetectionStrategy, Component, OnDestroy, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import type { PgnLibraryGame } from '../../models/library.models';
import type { BoardMove } from '../chess-board/chess-board';
import { StockfishService } from '../../services/stockfish.service';
import { asCentipawns } from '../../utils/training-chess';
import { TrainingBoardComponent } from '../training-board/training-board';
import { AppBottomSheetComponent } from '../ui/app-bottom-sheet/app-bottom-sheet';
import { RefutationStripComponent } from '../refutation-strip/refutation-strip';
import type { Mistake } from '../../services/refutation.service';

@Component({
  selector:'app-guess-the-move', imports:[FormsModule, TrainingBoardComponent, AppBottomSheetComponent, RefutationStripComponent],
  changeDetection: ChangeDetectionStrategy.OnPush, styleUrl:'../training-board/training-page.scss', template:`
    <main><h1>Indovina la mossa</h1>
      @if (index() < game().uciMoves.length) {
        <app-training-board [fen]="position().fen" [orientation]="color === 'black' ? 'black' : 'white'"
          [enabled]="!setup() && !busy() && !answered()" (moved)="play($event)"/>
        <p>{{ comment() }}</p><p role="status">{{ message() }}</p>
        @if (mistake(); as wrong) { <app-refutation-strip [mistake]="wrong"/> }
        @if (answered()) {
          <button class="ui-btn accent" (click)="advance()">Continua con la linea del maestro</button>
          @if (!revealed()) { <button class="ui-btn" (click)="reveal()">Mostra mossa del maestro</button> }
          <button class="ui-btn" (click)="retry()">Riprova</button>
        }
      } @else {
        @if (comment()) { <p>{{ comment() }}</p> }
        <h2>Riepilogo</h2><p>{{ average() }}% · {{ exact() }} mosse del maestro · {{ alternatives() }} alternative valide</p>
        @for (ply of missed(); track ply) {
          <button class="ui-btn" (click)="closed.emit(ply)">Rivedi {{ game().positions[ply+1].label }} in Analisi</button>
        }
      }
      <button class="ui-btn subtle" (click)="closed.emit(index())">Torna in Analisi</button>
      <app-bottom-sheet [open]="setup()" title="Indovina la mossa" (closed)="closed.emit(0)">
        <label>Colore <select [(ngModel)]="color"><option value="white">Bianco</option><option value="black">Nero</option><option value="both">Entrambi</option></select></label>
        <label>Mossa di partenza <input type="number" min="1" [(ngModel)]="startMove"></label>
        <label><input type="checkbox" [(ngModel)]="evaluate"> Valuta alternative con Stockfish</label>
        <button class="ui-btn accent" (click)="start()">Inizia</button>
      </app-bottom-sheet>
    </main>`
})
export class GuessTheMoveComponent implements OnDestroy {
  readonly game = input.required<PgnLibraryGame>();
  readonly closed = output<number>();
  private engine = inject(StockfishService);
  readonly setup = signal(true);
  readonly index = signal(0);
  readonly revealed = signal(false);
  readonly answered = signal(false);
  readonly busy = signal(false);
  readonly message = signal('');
  readonly comment = signal('');
  readonly mistake = signal<Mistake | null>(null);
  color = 'white';
  startMove = 6;
  evaluate = true;
  private scores = new Map<number, number>();
  private timer?: ReturnType<typeof setTimeout>;
  private alive = true;
  position() { return this.game().positions[this.index()]; }
  average() { return Math.round([...this.scores.values()].reduce((a,b) => a+b, 0) / (this.scores.size || 1)); }
  exact() { return [...this.scores.values()].filter(n => n === 100).length; }
  alternatives() { return [...this.scores.values()].filter(n => n === 80).length; }
  missed() { return [...this.scores.keys()].filter(ply => this.scores.get(ply) !== 100); }
  start() {
    this.setup.set(false);
    const start = this.game().positions.findIndex(p => Number(p.fen.split(' ')[5]) >= Math.max(1,this.startMove));
    this.index.set(start < 0 || start >= this.game().uciMoves.length ? 0 : start);
    this.nextTurn();
  }
  private nextTurn() {
    this.answered.set(false); this.revealed.set(false); this.mistake.set(null);
    if (this.index() >= this.game().uciMoves.length) return;
    const turn = this.position().fen.split(' ')[1] === 'w' ? 'white' : 'black';
    if (this.color !== 'both' && turn !== this.color) {
      this.busy.set(true);
      this.timer = setTimeout(() => { this.busy.set(false); this.advance(); }, 500);
    }
  }
  advance() {
    const comment = this.game().positions[this.index()+1].comment;
    if (comment) this.comment.set(comment);
    this.index.update(n => n+1);
    this.nextTurn();
  }
  reveal() { this.revealed.set(true); this.message.set('Il maestro ha giocato ' + this.game().positions[this.index()+1].san + '.'); }
  retry() { this.answered.set(false); this.mistake.set(null); this.message.set('Riprova.'); }
  async play(move: BoardMove) {
    if (this.busy() || this.answered()) return;
    const ply = this.index(), fen = this.position().fen;
    const actual = move.from + move.to + (move.promotion ?? ''), expected = this.game().uciMoves[ply];
    if (actual === expected) {
      if (!this.scores.has(ply)) this.scores.set(ply, 100);
      this.message.set('Mossa del maestro!'); this.advance(); return;
    }
    this.busy.set(true);
    let points = 0;
    let label = 'Mossa diversa dalla partita.';
    if (this.evaluate) {
      const lines = await this.engine.evaluateMoves(fen, [actual, expected], 12);
      if (!this.alive) return;
      const a = lines?.find(l => l.pv[0] === actual), b = lines?.find(l => l.pv[0] === expected);
      if (a && b) {
        const loss = (asCentipawns(b.score) - asCentipawns(a.score)) * (fen.split(' ')[1] === 'w' ? 1 : -1);
        points = loss <= 35 ? 80 : loss <= 120 ? 40 : 0;
        label = points === 80 ? 'Ottima alternativa!' : points === 40 ? 'Giocabile, ma imprecisa.' : 'Errore.';
        if (!points) this.mistake.set({fen, move:actual});
      } else label = 'Valutazione non disponibile.';
    }
    if (!this.scores.has(ply)) this.scores.set(ply, points);
    this.revealed.set(points === 80);
    this.message.set(label + (points === 80 ? ' Il maestro ha giocato ' + this.game().positions[ply+1].san + '.' : ''));
    this.busy.set(false); this.answered.set(true);
  }
  ngOnDestroy() { this.alive = false; clearTimeout(this.timer); }
}
