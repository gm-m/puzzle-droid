import { ChangeDetectionStrategy, Component, OnDestroy, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { Chess } from 'chess.js';
import type { Key } from 'chessground/types';
import type { EngineScore } from '../../models/engine.models';
import type { SparringConfig } from '../../models/sparring.models';
import { SoundService } from '../../services/sound.service';
import { StockfishService } from '../../services/stockfish.service';
import { asCentipawns } from '../../utils/training-chess';
import { STARTING_FEN } from '../../utils/pgn-parser';
import { TrainingBoardComponent } from '../training-board/training-board';
import type { BoardMove } from '../chess-board/chess-board';
import { EvalBarComponent } from '../eval-bar/eval-bar';
import { AppBottomSheetComponent } from '../ui/app-bottom-sheet/app-bottom-sheet';
import { AppIconComponent } from '../ui/app-icon/app-icon';
import { MaterialBarComponent } from '../ui/material-bar/material-bar';

@Component({
  selector: 'app-play-vs-engine',
  imports: [TrainingBoardComponent, FormsModule, EvalBarComponent, AppBottomSheetComponent, AppIconComponent, MaterialBarComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './play-vs-engine.scss',
  template: `
    <main id="main-content" class="layout-shell" tabindex="-1">
      <header class="app-topbar">
        <div class="topbar-main">
          <button type="button" class="ui-icon-btn" aria-label="Indietro" title="Indietro" (click)="back()">
            <app-icon name="arrow-left"></app-icon>
          </button>
          <div class="topbar-title-wrap">
            <p class="topbar-kicker">Partita</p>
            <h1>{{ config.title || 'Gioca contro Stockfish' }}</h1>
            <p class="topbar-context">
              {{ presets[level].label }} · {{ config.goal === 'win' ? 'Vinci' : config.goal === 'draw' ? 'Patta' : 'Partita libera' }}
            </p>
          </div>
        </div>
        <span class="topbar-turn" [class.black]="chess.turn() === 'b'"
          [attr.title]="chess.turn() === 'w' ? 'Al tratto: Bianco' : 'Al tratto: Nero'">
          <span class="topbar-turn-dot" aria-hidden="true"></span>
          <span aria-hidden="true">{{ chess.turn() === 'w' ? 'B' : 'N' }}</span>
          <span class="sr-only">Al tratto: {{ chess.turn() === 'w' ? 'Bianco' : 'Nero' }}</span>
        </span>
      </header>

      <div class="content-area">
        <section class="poc-shell">
          <section class="board-section">
            <app-material-bar [fen]="fen()" [color]="config.playerColor === 'white' ? 'black' : 'white'" [showLabel]="true" />
            <div class="board-stage">
              <app-eval-bar [score]="score()" [hidden]="!showEval" />
              <app-training-board class="board-host"
                [fen]="fen()"
                [enabled]="!setup() && !busy() && !end() && playerTurn()"
                [orientation]="config.playerColor"
                [suggestion]="hint()"
                [lastMove]="lastMove()"
                (moved)="play($event)"
              />
            </div>
            <app-material-bar [fen]="fen()" [color]="config.playerColor" [showLabel]="true" />
          </section>

          <aside class="game-panel">
            @if (end() || busy() || message()) {
              <p class="tp-banner" [class.bad]="lost()" [class.good]="end().includes('Obiettivo raggiunto') || end().includes('Hai vinto')" role="status">
                {{ end() || (busy() ? 'Stockfish sta pensando…' : message()) }}
              </p>
            }

            <section class="ui-card tp-card">
              <h2>Mosse giocate</h2>
              @if (chess.history().length) {
                <div class="tp-move-strip">
                  @for (san of chess.history(); track $index) {
                    <span>
                      @if ($index % 2 === 0) {
                        <span class="tp-move-num">{{ $index / 2 + 1 }}.</span>
                      }
                      {{ san }}
                    </span>
                  }
                </div>
              } @else {
                <p class="empty-history">Nessuna mossa ancora giocata.</p>
              }

              <div class="tp-actions tp-actions-grow">
                @if (lost()) {
                  <button type="button" class="ui-btn ink" (click)="undo()">Annulla mossa</button>
                  <button type="button" class="ui-btn ghost" (click)="undo(true)">
                    <app-icon name="hint"></app-icon>
                    Vedi mossa migliore
                  </button>
                }
                @if (end()) {
                  <button type="button" class="ui-btn accent" (click)="analysis()">
                    <app-icon name="chart"></app-icon>
                    Analizza questa partita
                  </button>
                  <button type="button" class="ui-btn ghost" (click)="copyPgn()">
                    <app-icon name="copy"></app-icon>
                    Copia PGN
                  </button>
                  <button type="button" class="ui-btn subtle" (click)="downloadPgn()">
                    Esporta .pgn
                  </button>
                } @else if (!setup()) {
                  @if (!busy() && !playerTurn()) {
                    <button type="button" class="ui-btn ink" (click)="reply()">Chiedi risposta al motore</button>
                  }
                  @if (!lost() && !busy() && chess.history().length >= 2) {
                    <button type="button" class="ui-btn ghost" (click)="undoPair()">Annulla mossa</button>
                  }
                  <button type="button" class="ui-btn danger-soft" (click)="finish('Resa')">
                    <app-icon name="surrender"></app-icon>
                    Abbandona partita
                  </button>
                }
              </div>
            </section>
          </aside>
        </section>
      </div>

      <app-bottom-sheet [open]="setup()" title="Gioca da questa posizione" (closed)="back()">
        <div class="tp-sheet-form">
          <div class="tp-field">
            <span class="tp-field-label">Gioca con</span>
            <div class="ui-seg" role="group" aria-label="Colore">
              <button type="button" [class.active]="config.playerColor === 'white'" (click)="config.playerColor = 'white'">Bianco</button>
              <button type="button" [class.active]="config.playerColor === 'black'" (click)="config.playerColor = 'black'">Nero</button>
            </div>
          </div>

          <div class="tp-field">
            <span class="tp-field-label">Livello Stockfish</span>
            <div class="tp-preset-grid" role="group" aria-label="Livello Stockfish">
              @for (preset of presets; track preset.label; let i = $index) {
                <button type="button" class="tp-preset" [class.active]="level === i" (click)="level = i">
                  <strong>{{ preset.name }}</strong>
                  <small>{{ preset.elo }}</small>
                </button>
              }
            </div>
          </div>

          <div class="tp-field">
            <span class="tp-field-label">Obiettivo</span>
            <div class="ui-seg" role="group" aria-label="Obiettivo">
              <button type="button" [class.active]="config.goal === 'free'" (click)="config.goal = 'free'">Libero</button>
              <button type="button" [class.active]="config.goal === 'win'" (click)="config.goal = 'win'">Vinci</button>
              <button type="button" [class.active]="config.goal === 'draw'" (click)="config.goal = 'draw'">Patta</button>
            </div>
          </div>

          <div class="ui-card tp-switch-card">
            <label class="ui-row">
              <span class="ui-row-copy">
                <span class="ui-row-title">Mostra barra eval</span>
                <span class="ui-row-sub">Valutazione in tempo reale a fianco della scacchiera</span>
              </span>
              <input type="checkbox" class="ui-switch" [(ngModel)]="showEval" />
            </label>
          </div>

          <button type="button" class="ui-btn accent" (click)="start()">
            <app-icon name="play"></app-icon>
            Inizia partita
          </button>
        </div>
      </app-bottom-sheet>
    </main>
  `,
})
export class PlayVsEngineComponent implements OnInit, OnDestroy {
  private readonly engine = inject(StockfishService);
  private readonly sound = inject(SoundService);
  private readonly router = inject(Router);
  readonly config: SparringConfig = { initialFen: STARTING_FEN, playerColor: 'white', goal: 'free', ...history.state?.sparring };
  readonly chess = new Chess(this.config.initialFen);
  readonly fen = signal(this.chess.fen());
  readonly lastMove = signal<[Key, Key] | null>(null);
  readonly presets = [
    { label: 'Principiante ~1000', name: 'Principiante', elo: '~1000 Elo', skill: 0, ms: 100 },
    { label: 'Club ~1500', name: 'Club', elo: '~1500 Elo', skill: 8, ms: 350 },
    { label: 'Esperto ~2000', name: 'Esperto', elo: '~2000 Elo', skill: 15, ms: 700 },
    { label: 'Massimo', name: 'Massimo', elo: 'Stockfish 17', skill: 20, ms: 1500 },
  ];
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

  playerTurn() {
    return this.chess.turn() === (this.config.playerColor === 'white' ? 'w' : 'b');
  }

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
    const played = this.chess.move(move);
    this.sound.playMove(played);
    this.lastMove.set([played.from as Key, played.to as Key]);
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
    if (!move) {
      this.message.set('Risposta del motore non disponibile.');
      return;
    }
    const played = this.chess.move(move);
    this.sound.playMove(played);
    this.lastMove.set([played.from as Key, played.to as Key]);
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
    this.syncLastMove();
    this.fen.set(this.chess.fen());
    this.lost.set(false);
    this.score.set(null);
    this.hint.set(show ? this.best : undefined);
    this.message.set('Riprova.');
  }

  undoPair() {
    this.chess.undo();
    if (!this.playerTurn()) this.chess.undo();
    this.syncLastMove();
    this.fen.set(this.chess.fen());
    this.hint.set(undefined);
    this.message.set('Mossa annullata. Tocca a te.');
  }

  private syncLastMove() {
    const history = this.chess.history({ verbose: true });
    const last = history.at(-1);
    this.lastMove.set(last ? [last.from as Key, last.to as Key] : null);
  }

  private terminal(): boolean {
    if (!this.chess.isGameOver()) return false;
    const won = this.chess.isCheckmate() && !this.playerTurn();
    const reached = (this.config.goal === 'win' && won) || (this.config.goal === 'draw' && (won || this.chess.isDraw()));
    this.finish(
      (this.chess.isCheckmate() ? (won ? 'Hai vinto per matto.' : 'Stockfish vince per matto.') : 'Patta.') +
        (reached ? ' Obiettivo raggiunto.' : ''),
    );
    return true;
  }

  finish(text: string) {
    ++this.generation;
    this.engine.stop();
    const winner =
      text === 'Resa'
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
  }

  analysis() {
    void this.router.navigate(['/analysis'], { state: { trainingPgn: this.chess.pgn(), trainingFen: this.config.initialFen } });
  }

  async copyPgn() {
    const pgn = this.chess.pgn().trim();
    if (!pgn || !navigator?.clipboard?.writeText) {
      this.message.set('Impossibile copiare il PGN.');
      return;
    }
    try {
      await navigator.clipboard.writeText(pgn);
      this.message.set('PGN copiato negli appunti.');
    } catch {
      this.message.set('Impossibile copiare il PGN.');
    }
  }

  downloadPgn() {
    const pgn = this.chess.pgn().trim();
    if (!pgn) return;
    const blob = new Blob([pgn + '\n'], { type: 'application/x-chess-pgn' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'partita-vs-stockfish.pgn';
    a.click();
    URL.revokeObjectURL(url);
    this.message.set('File PGN esportato.');
  }

  back() {
    void this.router.navigateByUrl(this.config.returnUrl || '/library');
  }

  ngOnDestroy() {
    ++this.generation;
    this.engine.destroy();
  }
}
