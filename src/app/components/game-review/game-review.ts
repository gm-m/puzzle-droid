import { ChangeDetectionStrategy, Component, HostListener, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import type { AnalyzedPly, GameAnalysisRecord } from '../../models/game-analysis.models';
import type { PgnLibraryGame, PgnLibraryItem } from '../../models/library.models';
import { GameAnalysisService } from '../../services/game-analysis.service';
import { LibraryService } from '../../services/library.service';
import { NavigationService } from '../../services/navigation.service';
import { StockfishService } from '../../services/stockfish.service';
import { I18nService } from '../../i18n/i18n.service';
import { isPlainKeyEvent } from '../../utils/keyboard';
import { pgnParser } from '../../utils/pgn-parser';
import { TrainingBoardComponent } from '../training-board/training-board';
import { AppBottomSheetComponent } from '../ui/app-bottom-sheet/app-bottom-sheet';
import { AppIconComponent } from '../ui/app-icon/app-icon';
import { EmptyStateComponent } from '../ui/empty-state/empty-state';
import { MaterialBarComponent } from '../ui/material-bar/material-bar';
import { EvalGraphComponent } from './eval-graph';

@Component({
  selector: 'app-game-review',
  imports: [FormsModule, RouterLink, TrainingBoardComponent, AppBottomSheetComponent, AppIconComponent, EmptyStateComponent, MaterialBarComponent, EvalGraphComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: '../training-board/training-page.scss',
  styles: [`
    .gr-nav { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
    .gr-compare {
      display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px;
      padding: 10px 12px; border-radius: 14px; background: var(--surface-2n); font-size: 13.5px;
    }
    .gr-compare-moves { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; font-family: var(--font-mono); font-weight: 600; }
    .gr-moves-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
    .gr-moves-grid {
      display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px;
      max-height: 290px; overflow-y: auto; padding-right: 2px;
    }
    .gr-ply-btn {
      display: flex; align-items: center; justify-content: space-between; gap: 6px;
      min-height: 36px; padding: 6px 10px; border: 1px solid var(--line); border-radius: 10px;
      background: var(--bg); color: var(--ink); font-family: var(--font-mono); font-size: 12.5px;
      cursor: pointer; text-align: left;
      transition: background-color var(--motion-fast) var(--ease-standard), border-color var(--motion-fast) var(--ease-standard);
    }
    .gr-ply-btn:hover { background: var(--surface-2n); }
    .gr-ply-btn[aria-pressed='true'] { border-color: var(--accent); background: var(--primary-soft); font-weight: 700; }
    .gr-badge { font-weight: 700; padding: 1px 5px; border-radius: 6px; font-size: 11px; }
    .gr-badge.blunder { background: var(--bad-soft); color: var(--bad); }
    .gr-badge.mistake, .gr-badge.inaccuracy { background: var(--warn-soft); color: var(--warn); }
    .gr-badge.best { background: var(--good-soft); color: var(--good); }
    .gr-counts { display: flex; flex-wrap: wrap; gap: 6px; }
    .gr-error-pill {
      padding: 4px 10px; border-radius: 999px; font-family: var(--font-mono); font-size: 12px; font-weight: 700;
      background: var(--surface-2n); color: var(--ink);
    }
    .gr-error-pill.blunder { background: var(--bad-soft); color: var(--bad); }
    .gr-error-pill.mistake { background: var(--warn-soft); color: var(--warn); }
  `],
  template: `
    <main id="main-content">
      <header class="tp-head">
        <button type="button" class="ui-icon-btn" [attr.aria-label]="i18n.t('common.back')" [title]="i18n.t('common.back')" (click)="nav.back('/library')">
          <app-icon name="arrow-left"></app-icon>
        </button>
        <div class="tp-head-copy">
          <span class="ui-kicker">{{ i18n.t('review.kicker') }}</span>
          <h1 class="ui-display">{{ game() ? gameTitle(game()!) : i18n.t('review.title') }}</h1>
          @if (game()?.event) {
            <p class="tp-head-sub">{{ game()!.event }}</p>
          }
        </div>
      </header>

      @if (game(); as game) {
        <div class="tp-layout">
          <div class="tp-board-col">
            @if (plies().length) {
              @let active = plies()[selected()];
              <section class="ui-card tp-board-card">
                <app-eval-graph [plies]="plies()" [selected]="selected()" (select)="selected.set($event)" />
                <app-material-bar [fen]="active.fenBefore" [color]="orientation() === 'white' ? 'black' : 'white'" />
                <div class="tp-board-wrap">
                  <app-training-board
                    [fen]="active.fenBefore"
                    [orientation]="orientation()"
                    [suggestion]="active.bestUci"
                  />
                </div>
                <app-material-bar [fen]="active.fenBefore" [color]="orientation()" />
                <div class="gr-compare">
                  <div class="gr-compare-moves">
                    <span>{{ i18n.t('review.played', { san: active.playedSan }) }}{{ badges[active.classification] }}</span>
                    <span>·</span>
                    <span>{{ i18n.t('review.best', { san: active.bestSan }) }}</span>
                  </div>
                  @if (active.cpLoss > 0) {
                    <span class="tp-pill" [class.bad]="active.classification === 'blunder'" [class.warn]="active.classification === 'mistake' || active.classification === 'inaccuracy'">
                      -{{ active.cpLoss }} cp
                    </span>
                  }
                </div>
                <div class="gr-nav">
                  <button type="button" class="ui-btn subtle" [disabled]="selected() <= 0" (click)="step(-1)">
                    <app-icon name="previous"></app-icon>
                    {{ i18n.t('common.previous') }}
                  </button>
                  <span class="tp-pill">{{ active.ply }} / {{ plies().length }}</span>
                  <button type="button" class="ui-icon-btn" [attr.aria-label]="i18n.t('review.rotateBoard')" [title]="i18n.t('review.rotateBoard')" (click)="flipBoard()">
                    <app-icon name="rotate"></app-icon>
                  </button>
                  <button type="button" class="ui-btn subtle" [disabled]="selected() >= plies().length - 1" (click)="step(1)">
                    {{ i18n.t('common.next') }}
                    <app-icon name="next"></app-icon>
                  </button>
                </div>
              </section>
            } @else {
              <section class="ui-card tp-board-card">
                <div class="tp-board-wrap">
                  <app-training-board [fen]="game.initialFen" [orientation]="orientation()" />
                </div>
                <div class="tp-board-meta">
                  <span>{{ i18n.t('review.readyPlies', { count: game.uciMoves.length }) }}</span>
                </div>
              </section>
            }
          </div>

          <div class="tp-side-col">
            <section class="ui-card tp-card">
              <div class="tp-field">
                <span class="tp-field-label">{{ i18n.t('review.depth') }}</span>
                <div class="ui-seg" role="group" [attr.aria-label]="i18n.t('analysis.config.depth')">
                  <button type="button" [class.active]="depth === 12" [disabled]="running()" (click)="depth = 12">{{ i18n.t('review.depthFast') }}</button>
                  <button type="button" [class.active]="depth === 16" [disabled]="running()" (click)="depth = 16">{{ i18n.t('review.depthAccurate') }}</button>
                </div>
              </div>

              @if (running() || plies().length) {
                <div class="tp-progress-wrap">
                  <div class="tp-progress-meta">
                    <span>{{ i18n.t('review.analyzingPly', { current: plies().length, total: game.uciMoves.length }) }}</span>
                    <span>{{ progressPercent(game.uciMoves.length) }}%</span>
                  </div>
                  <div class="tp-progress-track">
                    <div class="tp-progress-fill" [style.width.%]="progressPercent(game.uciMoves.length)"></div>
                  </div>
                </div>
              }

              <div class="tp-actions tp-actions-grow">
                @if (running()) {
                  <button type="button" class="ui-btn danger-soft" (click)="stop()">{{ i18n.t('review.stop') }}</button>
                } @else {
                  <button type="button" class="ui-btn ink" [disabled]="!game.uciMoves.length" (click)="start()">
                    <app-icon name="bolt"></app-icon>
                    {{ i18n.t('review.start') }}
                  </button>
                }
                @if (report()) {
                  <button type="button" class="ui-btn accent" (click)="sheet.set(true)">
                    <app-icon name="plus"></app-icon>
                    {{ i18n.t('review.createFromMistakes') }}
                  </button>
                }
              </div>

              @if (status()) {
                <p class="tp-banner subtle" role="status">{{ status() }}</p>
              }
            </section>

            @if (created(); as item) {
              <section class="ui-card tp-card">
                <span class="ui-kicker">{{ i18n.t('review.collectionReady') }}</span>
                <p class="tp-banner good">{{ i18n.t('review.savedIn', { name: item.name }) }}</p>
                <div class="tp-actions tp-actions-grow">
                  <a class="ui-btn ink" routerLink="/analysis" [queryParams]="{resumeWoodpecker:1,pgnId:item.id,puzzleIndex:firstGenerated}">
                    {{ i18n.t('review.trainNow') }}
                  </a>
                  <a class="ui-btn ghost" routerLink="/library" [queryParams]="{libraryItem:item.id}">
                    {{ i18n.t('review.openCollection') }}
                  </a>
                </div>
              </section>
            }

            @if (report(); as r) {
              <div class="tp-kpi-grid">
                <div class="tp-kpi">
                  <span class="tp-kpi-label">{{ i18n.t('common.white') }}</span>
                  <span class="tp-kpi-value">{{ r.whiteAccuracy }}%</span>
                  <span class="tp-kpi-sub">{{ i18n.t('review.accuracy') }}</span>
                </div>
                <div class="tp-kpi">
                  <span class="tp-kpi-label">{{ i18n.t('common.black') }}</span>
                  <span class="tp-kpi-value">{{ r.blackAccuracy }}%</span>
                  <span class="tp-kpi-sub">{{ i18n.t('review.accuracy') }}</span>
                </div>
              </div>

              <div class="gr-counts">
                <span class="gr-error-pill blunder">{{ i18n.t('review.blunder', { count: countOf('blunder') }) }}</span>
                <span class="gr-error-pill mistake">{{ i18n.t('review.mistake', { count: countOf('mistake') }) }}</span>
                <span class="gr-error-pill">{{ i18n.t('review.inaccuracy', { count: countOf('inaccuracy') }) }}</span>
              </div>
            }

            @if (plies().length) {
              <section class="ui-card tp-card">
                <div class="gr-moves-head">
                  <span class="ui-kicker">{{ i18n.t('review.analyzedMoves') }}</span>
                  <div class="ui-seg compact" role="group" [attr.aria-label]="i18n.t('review.analyzedMoves')">
                    <button type="button" [class.active]="!onlyErrors()" (click)="onlyErrors.set(false)">{{ i18n.t('review.filterAll') }}</button>
                    <button type="button" [class.active]="onlyErrors()" (click)="onlyErrors.set(true)">{{ i18n.t('review.filterErrors') }}</button>
                  </div>
                </div>
                <div class="gr-moves-grid">
                  @for (p of visiblePlies(); track p.ply) {
                    <button type="button" class="gr-ply-btn" [attr.aria-pressed]="selected() === p.ply - 1" (click)="selected.set(p.ply - 1)">
                      <span>{{ movePrefix(p.ply) }} {{ p.playedSan }}</span>
                      @if (badges[p.classification]) {
                        <span class="gr-badge" [class]="p.classification">{{ badges[p.classification] }}</span>
                      }
                    </button>
                  }
                </div>
              </section>
            }
          </div>
        </div>
      } @else if (status()) {
        <app-empty-state [title]="status()" [description]="i18n.t('review.emptyDesc')" />
      }

      <app-bottom-sheet [open]="sheet()" [title]="i18n.t('review.sheetTitle')" (closed)="sheet.set(false)">
        <div class="tp-sheet-form">
          <div class="tp-field">
            <span class="tp-field-label">{{ i18n.t('review.color') }}</span>
            <div class="ui-seg" role="group" [attr.aria-label]="i18n.t('review.color')">
              <button type="button" [class.active]="color === 'both'" (click)="color = 'both'">{{ i18n.t('review.both') }}</button>
              <button type="button" [class.active]="color === 'w'" (click)="color = 'w'">{{ i18n.t('common.white') }}</button>
              <button type="button" [class.active]="color === 'b'" (click)="color = 'b'">{{ i18n.t('common.black') }}</button>
            </div>
          </div>

          <div class="tp-field">
            <span class="tp-field-label">{{ i18n.t('review.threshold') }}</span>
            <div class="ui-seg" role="group" [attr.aria-label]="i18n.t('review.threshold')">
              <button type="button" [class.active]="threshold === 200" (click)="threshold = 200">Blunder ≥ 200 cp</button>
              <button type="button" [class.active]="threshold === 100" (click)="threshold = 100">{{ i18n.t('review.mistake', { count: '≥ 100 cp' }) }}</button>
            </div>
          </div>

          <p class="tp-banner" [class.good]="previewCount() > 0" [class.subtle]="previewCount() === 0">
            {{ i18n.t('review.foundCount', { count: previewCount() }) }}
          </p>

          <div class="tp-field">
            <label for="gr-target">{{ i18n.t('review.target') }}</label>
            <select id="gr-target" class="tp-input" [(ngModel)]="target">
              <option value="">{{ i18n.t('review.newCollection') }}</option>
              @for (i of library.items(); track i.id) {
                @if (i.mode === 'puzzle') {
                  <option [value]="i.id">{{ i.name }}</option>
                }
              }
            </select>
          </div>

          @if (!target) {
            <div class="tp-field">
              <label for="gr-name">{{ i18n.t('library.paste.name') }}</label>
              <input id="gr-name" class="tp-input" [(ngModel)]="name" maxlength="100" />
            </div>
          }

          <button type="button" class="ui-btn accent" [disabled]="saving() || !previewCount() || (!name.trim() && !target)" (click)="save()">
            {{ i18n.t('review.saveCollection') }}
          </button>
        </div>
      </app-bottom-sheet>
    </main>
  `,
})
export class GameReviewComponent implements OnInit, OnDestroy {
  protected readonly i18n = inject(I18nService);
  readonly library = inject(LibraryService);
  readonly nav = inject(NavigationService);
  private readonly analysis = inject(GameAnalysisService);
  private readonly engine = inject(StockfishService);
  private readonly params = inject(ActivatedRoute).snapshot.paramMap;
  private readonly key = this.params.get('itemId') + ':' + this.params.get('gameIndex');
  readonly game = signal<PgnLibraryGame | null>(null);
  readonly plies = signal<AnalyzedPly[]>([]);
  readonly report = signal<GameAnalysisRecord | null>(null);
  readonly selected = signal(0);
  readonly orientation = signal<'white' | 'black'>('white');
  readonly onlyErrors = signal(false);
  readonly badges = { best: '!', good: '', inaccuracy: '?!', mistake: '?', blunder: '??' };
  readonly visiblePlies = computed(() =>
    this.onlyErrors()
      ? this.plies().filter((p) => p.classification === 'blunder' || p.classification === 'mistake' || p.classification === 'inaccuracy')
      : this.plies(),
  );
  readonly running = signal(false);
  readonly sheet = signal(false);
  readonly saving = signal(false);
  readonly created = signal<PgnLibraryItem | null>(null);
  readonly status = signal(this.i18n.t('common.loading'));
  depth = 12;
  color = 'both';
  threshold = 200;
  target = '';
  name = this.i18n.t('review.defaultName');
  firstGenerated = 0;
  private controller?: AbortController;

  async ngOnInit() {
    await this.library.load();
    const item = this.library.all().find((i) => i.id === this.params.get('itemId'));
    const index = Number(this.params.get('gameIndex'));
    const game = item?.games[index] ?? (history.state?.reviewPgn ? pgnParser.parsePgnGames(history.state.reviewPgn, 'import')[index] : null);
    this.game.set(game ?? null);
    if (game) {
      this.orientation.set(game.initialFen.split(' ')[1] === 'b' ? 'black' : 'white');
    }
    this.status.set(game ? '' : this.i18n.t('review.notFound'));
    if (game) {
      const cached = await this.analysis.cached(this.key);
      if (
        cached?.plies.length === game.uciMoves.length &&
        cached?.plies.every((p, i) => p.playedUci === game.uciMoves[i] && p.fenBefore === game.positions[i].fen)
      ) {
        this.restore(cached);
      }
    }
  }

  gameTitle(game: PgnLibraryGame): string {
    if (game.white && game.black) return `${game.white} – ${game.black}`;
    return game.event || this.i18n.t('review.title');
  }

  movePrefix(ply: number): string {
    const num = Math.ceil(ply / 2);
    return ply % 2 === 1 ? `${num}.` : `${num}…`;
  }

  progressPercent(total: number): number {
    return total ? Math.round((this.plies().length / total) * 100) : 0;
  }

  countOf(classification: AnalyzedPly['classification']): number {
    return this.plies().filter((p) => p.classification === classification).length;
  }

  step(delta: number): void {
    const next = Math.max(0, Math.min(this.plies().length - 1, this.selected() + delta));
    this.selected.set(next);
  }

  flipBoard(): void {
    this.orientation.update((current) => (current === 'white' ? 'black' : 'white'));
  }

  @HostListener('window:keydown', ['$event'])
  onKeydown(event: KeyboardEvent): void {
    if (this.sheet() || !this.plies().length || !isPlainKeyEvent(event)) return;
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      this.step(-1);
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      this.step(1);
    } else if (event.key === 'Home') {
      event.preventDefault();
      this.selected.set(0);
    } else if (event.key === 'End') {
      event.preventDefault();
      this.selected.set(this.plies().length - 1);
    }
  }

  private restore(record: GameAnalysisRecord) {
    this.report.set(record);
    this.plies.set(record.plies);
    this.depth = record.depth;
    this.status.set(this.i18n.t('review.cached'));
  }

  async start() {
    const game = this.game();
    if (!game || this.running()) return;
    if ((this.report()?.depth ?? 0) >= this.depth) {
      this.status.set(this.i18n.t('review.alreadyAvailable'));
      return;
    }
    this.controller = new AbortController();
    this.running.set(true);
    this.report.set(null);
    this.selected.set(0);
    this.plies.set([]);
    this.status.set('');
    try {
      const record = await this.analysis.analyze(
        this.key,
        game,
        this.depth,
        (p) => this.plies.update((rows) => [...rows, p]),
        this.controller.signal,
      );
      if (record) this.restore(record);
      else this.status.set(this.i18n.t('review.aborted'));
    } catch {
      this.status.set(this.i18n.t('review.error'));
    } finally {
      this.running.set(false);
    }
  }

  stop() {
    this.controller?.abort();
  }

  previewCount() {
    return (
      this.report()?.plies.filter(
        (p) => p.cpLoss >= this.threshold && (this.color === 'both' || p.fenBefore.split(' ')[1] === this.color),
      ).length ?? 0
    );
  }

  async save() {
    const record = this.report();
    const game = this.game();
    if (!record || !game || this.saving()) return;
    this.saving.set(true);
    try {
      const games = this.analysis.extractPuzzlesPgn(record, this, game);
      this.firstGenerated = this.library.items().find((i) => i.id === this.target)?.games.length ?? 0;
      const item = this.target
        ? await this.library.appendGames(this.target, games)
        : await this.library.createGeneratedCollection(this.name.trim(), games, 'puzzle');
      this.created.set(item);
      this.sheet.set(false);
    } catch (e) {
      this.status.set(e instanceof Error ? e.message : 'Salvataggio non riuscito.');
      this.sheet.set(false);
    } finally {
      this.saving.set(false);
    }
  }

  ngOnDestroy() {
    this.stop();
    this.engine.destroy();
  }
}
