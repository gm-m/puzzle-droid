import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { Chess } from 'chess.js';
import type { Key } from 'chessground/types';
import { DailyReviewService, type DailyReviewItem, type DailyReviewSource } from '../../services/daily-review.service';
import { LibraryService } from '../../services/library.service';
import { NavigationService } from '../../services/navigation.service';
import { SoundService } from '../../services/sound.service';
import { I18nService } from '../../i18n/i18n.service';
import { tacticalThemes } from '../../utils/tactical-themes';
import { TrainingBoardComponent } from '../training-board/training-board';
import type { BoardMove } from '../chess-board/chess-board';
import { AppIconComponent } from '../ui/app-icon/app-icon';
import { EmptyStateComponent } from '../ui/empty-state/empty-state';
import { LoadingIndicatorComponent } from '../ui/loading-indicator/loading-indicator';
import { RefutationStripComponent } from '../refutation-strip/refutation-strip';
import type { Mistake } from '../../services/refutation.service';

@Component({
  selector: 'app-daily-review',
  imports: [TrainingBoardComponent, RouterLink, AppIconComponent, EmptyStateComponent, LoadingIndicatorComponent, RefutationStripComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: '../training-board/training-page.scss',
  styles: [`
    .dr-filters { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 12px; }
  `],
  template: `
    <main id="main-content">
      <header class="tp-head">
        <button type="button" class="ui-icon-btn" [attr.aria-label]="i18n.t('common.back')" [title]="i18n.t('common.back')" (click)="nav.back('/library')">
          <app-icon name="arrow-left"></app-icon>
        </button>
        <div class="tp-head-copy">
          <span class="ui-kicker">{{ theme ? i18n.t('daily.kickerTheme') : i18n.t('daily.kickerDefault') }}</span>
          <h1 class="ui-display">{{ theme || i18n.t('daily.title') }}</h1>
        </div>
        @if (current()) {
          <div class="tp-head-trail">
            <span class="tp-pill accent">{{ index + 1 }} / {{ queue.length }}</span>
          </div>
        }
      </header>

      @if (!loading() && !theme && availableSources().length > 1) {
        <div class="dr-filters" role="group" [attr.aria-label]="i18n.t('daily.filterAria')">
          <button type="button" class="ui-pill" [class.active]="sourceFilter() === 'all'" (click)="setSourceFilter('all')">
            {{ i18n.t('filter.all') }} ({{ allQueue.length }})
          </button>
          @for (src of availableSources(); track src.source) {
            <button type="button" class="ui-pill" [class.active]="sourceFilter() === src.source" (click)="setSourceFilter(src.source)">
              {{ sourceLabel(src.source) }} ({{ src.count }})
            </button>
          }
        </div>
      }

      @if (loading()) {
        <app-loading-indicator [label]="i18n.t('daily.loading')" [visibleLabel]="true" />
      } @else if (current(); as item) {
        <div class="tp-progress-wrap">
          <div class="tp-progress-meta">
            <span>{{ sourceLabel(item.source) }} · {{ item.label }}</span>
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
                  [fen]="fen()"
                  [enabled]="!feedback() && !!item.solutionUci.length"
                  [orientation]="item.fen.split(' ')[1] === 'w' ? 'white' : 'black'"
                  [lastMove]="lastMove()"
                  (moved)="move($event)"
                />
              </div>
              <div class="tp-board-meta">
                <span class="tp-turn">
                  <span class="tp-turn-dot" [class.black]="fen().split(' ')[1] === 'b'" aria-hidden="true"></span>
                  {{ i18n.t('board.turnAria', { color: fen().split(' ')[1] === 'w' ? i18n.t('common.white') : i18n.t('common.black') }) }}
                </span>
                <span class="tp-pill">{{ sourceLabel(item.source) }}</span>
              </div>
            </section>
          </div>

          <div class="tp-side-col">
            @if (feedback()) {
              <p class="tp-banner" [class.good]="solvedLast()" [class.bad]="!solvedLast()" role="status">
                {{ feedback() }}
              </p>
            }

            @if (mistake(); as wrong) {
              <div>
                <app-refutation-strip [mistake]="wrong" />
              </div>
            }

            @if (item.source === 'bookmark' && !feedback()) {
              <div class="tp-comment">
                <span class="ui-kicker">{{ i18n.t('daily.bookmarkNoteKicker') }}</span>
                @if (note(item.id); as savedNote) {
                  <p>{{ savedNote }}</p>
                } @else {
                  <p>{{ i18n.t('daily.bookmarkHint') }}</p>
                }
              </div>
            }

            <section class="ui-card tp-card">
              <div class="tp-actions tp-actions-grow">
                @if (feedback()) {
                  <button type="button" class="ui-btn accent" (click)="next()">
                    {{ i18n.t('daily.continue') }}
                    <app-icon name="chevron-right"></app-icon>
                  </button>
                } @else if (item.source === 'bookmark') {
                  <button type="button" class="ui-btn danger-soft" (click)="grade(false)">{{ i18n.t('daily.reviewAgain') }}</button>
                  <button type="button" class="ui-btn ink" (click)="grade(true)">
                    <app-icon name="check"></app-icon>
                    {{ i18n.t('daily.remembered') }}
                  </button>
                } @else {
                  <button type="button" class="ui-btn subtle" (click)="grade(false)">
                    <app-icon name="eye"></app-icon>
                    {{ i18n.t('rush.review.showSolution') }}
                  </button>
                }
              </div>
            </section>
          </div>
        </div>
      } @else {
        <app-empty-state
          [title]="status()"
          [description]="queue.length ? i18n.t('daily.emptyDone') : i18n.t('daily.emptyIdle')"
        />
        <div class="tp-actions">
          <a class="ui-btn ink" routerLink="/library">{{ i18n.t('daily.backLibrary') }}</a>
        </div>
      }
    </main>
  `,
})
export class DailyReviewComponent implements OnInit {
  protected readonly i18n = inject(I18nService);
  readonly daily = inject(DailyReviewService);
  readonly nav = inject(NavigationService);
  private readonly sound = inject(SoundService);
  private readonly library = inject(LibraryService);
  private readonly params = inject(ActivatedRoute).snapshot.queryParamMap;
  readonly theme = this.params.get('theme');
  allQueue: DailyReviewItem[] = [];
  queue: DailyReviewItem[] = [];
  readonly sourceFilter = signal<'all' | DailyReviewSource>('all');
  index = -1;
  private ply = 0;
  private started = 0;
  readonly loading = signal(true);
  readonly fen = signal('');
  readonly lastMove = signal<[Key, Key] | null>(null);
  readonly feedback = signal('');
  readonly solvedLast = signal(false);
  readonly mistake = signal<Mistake | null>(null);
  readonly status = signal(this.i18n.t('common.loading'));
  readonly current = signal<DailyReviewItem | null>(null);

  async ngOnInit() {
    await this.library.load();
    await this.daily.loadRepertoireProgress();
    this.daily.refresh();
    const item = this.library.all().find((i) => i.id === this.params.get('item'));
    if (this.theme && item) {
      this.allQueue = item.games.flatMap((game, index) => {
        if (!tacticalThemes(game).includes(this.theme!)) return [];
        const entry = this.daily.puzzle(item, index);
        return entry ? [entry] : [];
      });
    } else {
      this.allQueue = this.daily.dueItems();
    }
    this.queue = [...this.allQueue];
    this.loading.set(false);
    this.next();
  }

  availableSources(): Array<{ source: DailyReviewSource; count: number }> {
    const counts = new Map<DailyReviewSource, number>();
    for (const item of this.allQueue) {
      counts.set(item.source, (counts.get(item.source) ?? 0) + 1);
    }
    return [...counts.entries()].map(([source, count]) => ({ source, count }));
  }

  setSourceFilter(filter: 'all' | DailyReviewSource): void {
    if (this.sourceFilter() === filter) return;
    this.sourceFilter.set(filter);
    this.queue = filter === 'all' ? [...this.allQueue] : this.allQueue.filter((item) => item.source === filter);
    this.index = -1;
    this.next();
  }

  sourceLabel(source: DailyReviewItem['source']): string {
    if (source === 'woodpecker') return 'Woodpecker';
    if (source === 'rush-mistake') return this.i18n.t('daily.source.rush');
    if (source === 'repertoire') return this.i18n.t('daily.source.repertoire');
    return this.i18n.t('daily.source.bookmarks');
  }

  progressPercent(): number {
    return this.queue.length ? Math.round(((this.index + 1) / this.queue.length) * 100) : 0;
  }

  note(id: string) {
    return this.library.bookmarks().find((b) => b.id === id)?.note;
  }

  next() {
    const item = this.queue[++this.index] ?? null;
    this.current.set(item);
    this.feedback.set('');
    this.mistake.set(null);
    this.lastMove.set(null);
    this.ply = 0;
    this.started = Date.now();
    if (item) this.fen.set(item.fen);
    else this.status.set(this.queue.length ? this.i18n.t('daily.status.completed') : this.i18n.t('daily.status.noneDue'));
  }

  move(move: BoardMove) {
    const item = this.current();
    if (!item || this.feedback()) return;
    const beforeFen = this.fen();
    const chess = new Chess(beforeFen);
    const played = chess.move(move);
    const isRepertoireMatch = item.source === 'repertoire' && this.ply === 0 && item.acceptedMoves?.includes(played.lan);
    if (!isRepertoireMatch && played.lan !== item.solutionUci[this.ply]) {
      this.sound.play('error');
      this.mistake.set({ fen: beforeFen, move: played.lan });
      void this.grade(false);
      return;
    }
    this.lastMove.set([played.from as Key, played.to as Key]);
    this.ply++;
    if (this.ply < item.solutionUci.length) {
      const reply = chess.move(item.solutionUci[this.ply++]);
      this.lastMove.set([reply.from as Key, reply.to as Key]);
      this.sound.playMove(reply);
    } else {
      this.sound.play('success');
    }
    this.fen.set(chess.fen());
    if (this.ply === item.solutionUci.length) void this.grade(true);
  }

  async grade(solved: boolean) {
    const item = this.current();
    if (!item || this.feedback()) return;
    const chess = new Chess(item.fen);
    const solution = item.solutionUci.map((m) => chess.move(m).san).join(' ');
    this.solvedLast.set(solved);
    this.feedback.set(solved ? this.i18n.t('daily.feedback.correct') : this.i18n.t('daily.feedback.wrong', { solution }));
    try {
      await this.daily.recordOutcome(item, solved, Date.now() - this.started);
    } catch {
      this.solvedLast.set(false);
      this.feedback.set(this.i18n.t('daily.feedback.saveError'));
    }
  }
}
