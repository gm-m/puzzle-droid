import { exportDocument } from '../../utils/document-export';
import { ChangeDetectionStrategy, Component, OnDestroy, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { Chess } from 'chess.js';
import type { Key } from 'chessground/types';
import type { EngineScore } from '../../models/engine.models';
import type { SparringConfig } from '../../models/sparring.models';
import { SoundService } from '../../services/sound.service';
import { StockfishService } from '../../services/stockfish.service';
import { I18nService } from '../../i18n/i18n.service';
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
          <button type="button" class="ui-icon-btn" [attr.aria-label]="i18n.t('common.back')" [title]="i18n.t('common.back')" (click)="back()">
            <app-icon name="arrow-left"></app-icon>
          </button>
          <div class="topbar-title-wrap">
            <p class="topbar-kicker">{{ i18n.t('pve.kicker') }}</p>
            <h1>{{ config.title || i18n.t('library.sheet.playStockfish') }}</h1>
            <p class="topbar-context">
              {{ presets[level].name }} {{ presets[level].elo }} · {{ config.goal === 'win' ? i18n.t('pve.goalWin') : config.goal === 'draw' ? i18n.t('pve.goalDraw') : i18n.t('pve.goalFree') }}
            </p>
          </div>
        </div>
        <span class="topbar-turn" [class.black]="chess.turn() === 'b'"
          [attr.title]="i18n.t('analysis.turn', { color: chess.turn() === 'w' ? i18n.t('common.white') : i18n.t('common.black') })">
          <span class="topbar-turn-dot" aria-hidden="true"></span>
          <span aria-hidden="true">{{ chess.turn() === 'w' ? i18n.t('ws.turnShortWhite') : i18n.t('ws.turnShortBlack') }}</span>
          <span class="sr-only">{{ i18n.t('analysis.turn', { color: chess.turn() === 'w' ? i18n.t('common.white') : i18n.t('common.black') }) }}</span>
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
              <p class="tp-banner" [class.bad]="lost()" [class.good]="wonOrGoal()" role="status">
                {{ end() || (busy() ? i18n.t('pve.thinking') : message()) }}
              </p>
            }

            <section class="ui-card tp-card">
              <h2>{{ i18n.t('analysis.moves.title') }}</h2>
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
                <p class="empty-history">{{ i18n.t('pve.noMoves') }}</p>
              }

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
                  <button type="button" class="ui-btn ghost" (click)="copyPgn()">
                    <app-icon name="copy"></app-icon>
                    {{ i18n.t('analysis.quick.copyPgn') }}
                  </button>
                  <button type="button" class="ui-btn subtle" (click)="downloadPgn()">
                    {{ i18n.t('pve.exportPgn') }}
                  </button>
                } @else if (!setup()) {
                  @if (!busy() && !playerTurn()) {
                    <button type="button" class="ui-btn ink" (click)="reply()">{{ i18n.t('pve.askEngine') }}</button>
                  }
                  @if (!lost() && !busy() && chess.history().length >= 2) {
                    <button type="button" class="ui-btn ghost" (click)="undoPair()">{{ i18n.t('pve.undo') }}</button>
                  }
                  <button type="button" class="ui-btn danger-soft" (click)="finish(i18n.t('pve.resigned'))">
                    <app-icon name="surrender"></app-icon>
                    {{ i18n.t('pve.resign') }}
                  </button>
                }
              </div>
            </section>
          </aside>
        </section>
      </div>

      <app-bottom-sheet [open]="setup()" [title]="i18n.t('analysis.quick.playFrom')" (closed)="back()">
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
            <div class="tp-preset-grid" role="group" [attr.aria-label]="i18n.t('pve.level')">
              @for (preset of presets; track preset.label; let i = $index) {
                <button type="button" class="tp-preset" [class.active]="level === i" (click)="level = i">
                  <strong>{{ preset.name }}</strong>
                  <small>{{ preset.elo }}</small>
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
  readonly config: SparringConfig = { initialFen: STARTING_FEN, playerColor: 'white', goal: 'free', ...history.state?.sparring };
  readonly chess = new Chess(this.config.initialFen);
  readonly fen = signal(this.chess.fen());
  readonly lastMove = signal<[Key, Key] | null>(null);
  get presets() {
    return [
      { label: `${this.i18n.t('pve.preset.0')} ~1000`, name: this.i18n.t('pve.preset.0'), elo: '~1000 Elo', skill: 0, ms: 100 },
      { label: `${this.i18n.t('pve.preset.1')} ~1500`, name: this.i18n.t('pve.preset.1'), elo: '~1500 Elo', skill: 8, ms: 350 },
      { label: `${this.i18n.t('pve.preset.2')} ~2000`, name: this.i18n.t('pve.preset.2'), elo: '~2000 Elo', skill: 15, ms: 700 },
      { label: this.i18n.t('pve.preset.3'), name: this.i18n.t('pve.preset.3'), elo: 'Stockfish 17', skill: 20, ms: 1500 },
    ];
  }
  wonOrGoal(): boolean {
    const e = this.end();
    return e.includes(this.i18n.t('pve.goalReached').trim()) || e.includes(this.i18n.t('pve.winMate'));
  }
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
    this.message.set(this.i18n.t('pve.suggestedGoal'));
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
    else this.message.set(this.i18n.t('pve.yourTurn'));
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
        this.message.set(this.i18n.t('pve.advantageLost'));
        return;
      }
    }
    await this.reply();
  }

  async reply() {
    const generation = this.generation;
    this.lost.set(false);
    this.busy.set(true);
    this.message.set(this.i18n.t('pve.thinking'));
    const move = await this.engine.findBestMove(this.fen(), this.config);
    if (generation !== this.generation) return;
    this.busy.set(false);
    if (!move) {
      this.message.set(this.i18n.t('pve.engineUnavailable'));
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
      this.message.set(this.i18n.t('pve.yourTurn'));
    }
  }

  undo(show = false) {
    this.chess.undo();
    this.syncLastMove();
    this.fen.set(this.chess.fen());
    this.lost.set(false);
    this.score.set(null);
    this.hint.set(show ? this.best : undefined);
    this.message.set(this.i18n.t('rush.review.retry') + '.');
  }

  undoPair() {
    this.chess.undo();
    if (!this.playerTurn()) this.chess.undo();
    this.syncLastMove();
    this.fen.set(this.chess.fen());
    this.hint.set(undefined);
    this.message.set(this.i18n.t('pve.undone'));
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
  }

  analysis() {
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
    this.engine.destroy();
  }
}
