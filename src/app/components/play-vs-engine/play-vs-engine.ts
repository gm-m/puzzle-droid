import { ChangeDetectionStrategy, Component, OnDestroy, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { Chess } from 'chess.js';
import type { EngineScore } from '../../models/engine.models';
import type { SparringConfig } from '../../models/sparring.models';
import { StockfishService } from '../../services/stockfish.service';
import { asCentipawns } from '../../utils/training-chess';
import { STARTING_FEN } from '../../utils/pgn-parser';
import { TrainingBoardComponent } from '../training-board/training-board';
import type { BoardMove } from '../chess-board/chess-board';
import { EvalBarComponent } from '../eval-bar/eval-bar';
import { AppBottomSheetComponent } from '../ui/app-bottom-sheet/app-bottom-sheet';

@Component({
  selector: 'app-play-vs-engine', imports: [TrainingBoardComponent, FormsModule, EvalBarComponent, AppBottomSheetComponent],
  changeDetection: ChangeDetectionStrategy.OnPush, styleUrl: '../training-board/training-page.scss',
  styles: ['.sparring-board { width:min(100%, 58vh); margin:auto; display:flex; align-items:stretch; gap:.4rem } .sparring-board app-training-board { min-width:0; flex:1 }'],
  template: `<main id="main-content"><h1>{{ config.title || 'Gioca contro Stockfish' }}</h1>
    <p>Obiettivo · {{ config.goal === 'win' ? 'Vinci' : config.goal === 'draw' ? 'Patta' : 'Partita libera' }}</p>
    <div class="sparring-board">
      @if (showEval) { <app-eval-bar [score]="score()"/> }
      <app-training-board [fen]="fen()" [enabled]="!setup() && !busy() && !end() && playerTurn()" [orientation]="config.playerColor"
      [suggestion]="hint()" (moved)="play($event)"/>
    </div>
    <p>{{ chess.history().join(' ') }}</p>
    <p role="status">{{ end() || message() }}</p>
    <div class="actions">
      @if (lost()) {
        <button class="ui-btn" (click)="undo()">Annulla mossa</button>
        <button class="ui-btn" (click)="undo(true)">Vedi mossa migliore</button>
      }
      @if (end()) { <button class="ui-btn ink" (click)="analysis()">Analizza questa partita</button> }
      @else if (!setup()) {
        @if (!busy() && !playerTurn()) { <button class="ui-btn" (click)="reply()">Chiedi risposta al motore</button> }
        <button class="ui-btn subtle" (click)="finish('Resa')">Abbandona partita</button>
      }
      <button class="ui-btn" (click)="back()">Indietro</button>
    </div>
    <app-bottom-sheet [open]="setup()" title="Gioca da questa posizione" (closed)="back()">
      <label>Colore <select [(ngModel)]="config.playerColor"><option value="white">Bianco</option><option value="black">Nero</option></select></label>
      <label>Livello Stockfish <select [(ngModel)]="level">
        @for (preset of presets; track preset.label; let i = $index) { <option [ngValue]="i">{{ preset.label }}</option> }
      </select></label>
      <label>Obiettivo <select [(ngModel)]="config.goal"><option value="free">Libero</option><option value="win">Vinci</option><option value="draw">Patta</option></select></label>
      <label><input type="checkbox" [(ngModel)]="showEval"> Mostra barra eval</label>
      <button class="ui-btn accent" (click)="start()">Inizia partita</button>
    </app-bottom-sheet></main>`
})
export class PlayVsEngineComponent implements OnDestroy {
  private readonly engine = inject(StockfishService);
  private readonly router = inject(Router);
  readonly config: SparringConfig = { initialFen: STARTING_FEN, playerColor: 'white', goal: 'free', ...history.state?.sparring };
  readonly chess = new Chess(this.config.initialFen);
  readonly fen = signal(this.chess.fen());
  readonly presets = [{label:'Principiante ~1000', skill:0, ms:100}, {label:'Club ~1500', skill:8, ms:350},
    {label:'Esperto ~2000', skill:15, ms:700}, {label:'Massimo', skill:20, ms:1500}];
  level = 1;
  showEval = false;
  readonly setup = signal(true);
  readonly busy = signal(false);
  readonly lost = signal(false);
  readonly hint = signal<string | undefined>(undefined);
  readonly message = signal('');
  readonly end = signal('');
  readonly score = signal<EngineScore | null>(null);
  private best?: string;
  private before = '';
  private generation = 0;

  async ngOnInit() {
    if (!this.config.title || this.config.goal !== 'free') return;
    this.engine.init();
    const line = await this.engine.evaluatePosition(this.fen(), 12);
    if (!this.setup() || this.generation || this.config.goal !== 'free' || !line) return;
    const sign = this.config.playerColor === 'white' ? 1 : -1;
    this.config.goal = sign * asCentipawns(line.score) >= 200 ? 'win' : 'draw';
    this.message.set('Obiettivo suggerito dalla valutazione iniziale.');
  }

  playerTurn() { return this.chess.turn() === (this.config.playerColor === 'white' ? 'w' : 'b'); }
  async start() {
    this.setup.set(false);
    this.engine.init();
    const preset = this.presets[this.level];
    this.config.skillLevel = preset.skill;
    this.config.moveTimeMs = preset.ms;
    if (!this.terminal() && !this.playerTurn()) await this.reply();
    else this.message.set('Tocca a te.');
  }

  async play(move: BoardMove) {
    if (this.busy() || this.end() || !this.playerTurn()) return;
    const generation = this.generation;
    this.before = this.chess.fen();
    this.lost.set(false);
    this.hint.set(undefined);
    this.chess.move(move);
    this.fen.set(this.chess.fen());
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
        this.message.set('Vantaggio perso. Vuoi riprovare l’ultima mossa?');
        return;
      }
    }
    await this.reply();
  }

  async reply() {
    const generation = this.generation;
    this.lost.set(false);
    this.busy.set(true);
    this.message.set('Stockfish sta pensando…');
    const move = await this.engine.findBestMove(this.fen(), this.config);
    if (generation !== this.generation) return;
    this.busy.set(false);
    if (!move) { this.message.set('Risposta del motore non disponibile.'); return; }
    this.chess.move(move);
    this.fen.set(this.chess.fen());
    if (!this.terminal()) {
      if (this.showEval) {
        this.busy.set(true);
        const line = await this.engine.evaluatePosition(this.fen(), 12);
        if (generation !== this.generation) return;
        this.score.set(line?.score ?? null);
        this.busy.set(false);
      }
      this.message.set('Tocca a te.');
    }
  }

  undo(show = false) {
    this.chess.undo();
    this.fen.set(this.chess.fen());
    this.lost.set(false);
    this.score.set(null);
    this.hint.set(show ? this.best : undefined);
    this.message.set('Riprova.');
  }

  private terminal(): boolean {
    if (!this.chess.isGameOver()) return false;
    const won = this.chess.isCheckmate() && !this.playerTurn();
    const reached = this.config.goal === 'win' && won || this.config.goal === 'draw' && (won || this.chess.isDraw());
    this.finish((this.chess.isCheckmate() ? won ? 'Hai vinto per matto.' : 'Stockfish vince per matto.' : 'Patta.') +
      (reached ? ' Obiettivo raggiunto.' : ''));
    return true;
  }
  finish(text: string) {
    ++this.generation;
    this.engine.stop();
    const winner = text === 'Resa' ? this.config.playerColor === 'white' ? 'b' : 'w' :
      this.chess.isCheckmate() ? this.chess.turn() === 'w' ? 'b' : 'w' : null;
    this.chess.header('Result', winner === 'w' ? '1-0' : winner === 'b' ? '0-1' : '1/2-1/2');
    this.end.set(text);
  }
  analysis() { void this.router.navigate(['/analysis'], {state: {trainingPgn: this.chess.pgn(), trainingFen: this.config.initialFen}}); }
  back() { void this.router.navigateByUrl(this.config.returnUrl || '/library'); }
  ngOnDestroy() { ++this.generation; this.engine.destroy(); }
}
