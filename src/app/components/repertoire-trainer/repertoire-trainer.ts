import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { LibraryService } from '../../services/library.service';
import { NavigationService } from '../../services/navigation.service';
import { RepertoireService, type Chapter, type DrillMode } from '../../services/repertoire.service';
import { SoundService } from '../../services/sound.service';
import { I18nService } from '../../i18n/i18n.service';
import { arrow } from '../../utils/training-chess';
import type { PgnMoveNode } from '../../utils/pgn-tree-parser';
import type { BoardMove } from '../chess-board/chess-board';
import { TrainingBoardComponent } from '../training-board/training-board';
import { AppIconComponent } from '../ui/app-icon/app-icon';
import { EmptyStateComponent } from '../ui/empty-state/empty-state';

@Component({
  selector: 'app-repertoire-trainer',
  imports: [TrainingBoardComponent, AppIconComponent, EmptyStateComponent],
  providers: [RepertoireService],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: '../training-board/training-page.scss',
  styles: [`
    .rep-chapters { display: grid; grid-template-columns: minmax(0, 1fr); gap: 8px; }
    .rep-chapter {
      width: 100%; display: grid; grid-template-columns: minmax(0, 1fr); gap: 8px;
      padding: 14px 16px; border: 1px solid var(--line); border-radius: 18px;
      background: var(--surface); color: var(--ink); text-align: left; cursor: pointer;
      transition: border-color var(--motion-fast) var(--ease-standard), background-color var(--motion-fast) var(--ease-standard);
    }
    .rep-chapter:hover { background: var(--surface-2n); }
    .rep-chapter[aria-pressed='true'] { border-color: var(--accent); background: var(--primary-soft); }
    .rep-chapter-head { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; }
    .rep-chapter-head strong { font-size: 15px; font-weight: 700; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .rep-chapter-meta { font-family: var(--font-mono); font-size: 12px; color: var(--ink-2); white-space: nowrap; }
  `],
  template: `
    <main id="main-content">
      <header class="tp-head">
        <button type="button" class="ui-icon-btn" [attr.aria-label]="i18n.t('common.back')" [title]="i18n.t('common.back')" (click)="nav.back('/library')">
          <app-icon name="arrow-left"></app-icon>
        </button>
        <div class="tp-head-copy">
          <span class="ui-kicker">{{ i18n.t('rep.kicker') }}</span>
          <h1 class="ui-display">{{ title() }}</h1>
          @if (node() && chapter()) {
            <p class="tp-head-sub">{{ chapter()!.title }}</p>
          }
        </div>
        @if (node()) {
          <div class="tp-head-trail">
            <span class="tp-pill" [class.accent]="guided()">{{ guided() ? i18n.t('rep.guided') : mode === 'learn' ? i18n.t('rep.learn') : i18n.t('rep.review') }}</span>
          </div>
        }
      </header>

      @if (node(); as n) {
        <div class="tp-layout">
          <div class="tp-board-col">
            <section class="ui-card tp-board-card">
              <div class="tp-board-wrap">
                <app-training-board
                  [fen]="n.fen"
                  [orientation]="color() === 'w' ? 'white' : 'black'"
                  [enabled]="!busy() && !completed()"
                  [suggestion]="guided() ? n.children[0]?.uci : undefined"
                  [hintSquare]="hint() ? (arrow(n.children[0]?.uci)?.from ?? null) : null"
                  (moved)="play($event)"
                />
              </div>
              <div class="tp-board-meta">
                <span class="tp-turn">
                  <span class="tp-turn-dot" [class.black]="color() === 'b'" aria-hidden="true"></span>
                  {{ i18n.t('rep.sideLabel', { color: color() === 'w' ? i18n.t('common.white') : i18n.t('common.black') }) }}
                </span>
                @if (path().length) {
                  <span class="tp-pill">{{ i18n.t('rep.movesCount', { count: path().length }) }}</span>
                }
              </div>
            </section>
          </div>

          <div class="tp-side-col">
            @if (message()) {
              <p class="tp-banner" [class.good]="completed()" [class.bad]="isOutOfBook()" [class.warn]="guided()" role="status">
                {{ message() }}
              </p>
            }

            @if (path().length) {
              <div class="tp-breadcrumbs">
                @for (san of path(); track $index) {
                  <span class="tp-crumb">{{ san }}</span>
                }
              </div>
            }

            @if (guided() && n.children[0]?.comment) {
              <div class="tp-comment">
                <span class="ui-kicker">{{ i18n.t('rep.theoryNote') }}</span>
                <p>{{ n.children[0]!.comment }}</p>
              </div>
            } @else if (comment()) {
              <div class="tp-comment">
                <span class="ui-kicker">{{ i18n.t('rep.theoryNote') }}</span>
                <p>{{ comment() }}</p>
              </div>
            }

            <section class="ui-card tp-card">
              <div class="tp-actions tp-actions-grow">
                @if (!completed()) {
                  <button type="button" class="ui-btn ghost" (click)="hint.set(true)">
                    <app-icon name="hint"></app-icon>
                    {{ i18n.t('analysis.puzzle.hint') }}
                  </button>
                } @else {
                  <button type="button" class="ui-btn accent" (click)="start(mode)">
                    {{ i18n.t('rep.nextPos') }}
                    <app-icon name="chevron-right"></app-icon>
                  </button>
                }
                <button type="button" class="ui-btn subtle" [disabled]="busy()" (click)="node.set(null)">{{ i18n.t('rep.chapters') }}</button>
              </div>
            </section>
          </div>
        </div>
      } @else if (chapters().length) {
        @if (message()) {
          <p class="tp-banner subtle" role="status">{{ message() }}</p>
        }

        <div class="tp-field">
          <span class="tp-field-label">{{ i18n.t('rep.colorLabel') }}</span>
          <div class="ui-seg" role="group" [attr.aria-label]="i18n.t('rep.colorLabel')">
            <button type="button" [class.active]="color() === 'w'" (click)="color.set('w')">{{ i18n.t('common.white') }}</button>
            <button type="button" [class.active]="color() === 'b'" (click)="color.set('b')">{{ i18n.t('common.black') }}</button>
          </div>
        </div>

        <div class="tp-kpi-grid">
          <div class="tp-kpi">
            <span class="tp-kpi-label">{{ i18n.t('rep.coverage') }}</span>
            <span class="tp-kpi-value">{{ coverage().seen }} / {{ coverage().total }}</span>
            <span class="sr-only">{{ i18n.t('rep.coverage') }} {{ coverage().seen }} / {{ coverage().total }}</span>
          </div>
          <div class="tp-kpi">
            <span class="tp-kpi-label">{{ i18n.t('review.accuracy') }}</span>
            <span class="tp-kpi-value">{{ coverage().accuracy }}%</span>
          </div>
          <div class="tp-kpi">
            <span class="tp-kpi-label">{{ i18n.t('rep.due') }}</span>
            <span class="tp-kpi-value">{{ coverage().due }}</span>
          </div>
        </div>

        <div class="tp-actions tp-actions-grow">
          <button type="button" class="ui-btn accent" (click)="start('learn')">
            <app-icon name="play"></app-icon>
            {{ i18n.t('rep.learnNew') }}
          </button>
          <button type="button" class="ui-btn ink" (click)="start('review')">
            <app-icon name="bolt"></app-icon>
            {{ i18n.t('rep.reviewDue') }}
          </button>
        </div>

        <span class="ui-kicker">{{ i18n.t('rep.chaptersHeading', { count: chapters().length }) }}</span>
        <div class="rep-chapters">
          @for (c of chapters(); track c) {
            @let m = metrics(c.positions);
            <button type="button" class="rep-chapter" [attr.aria-pressed]="chapter() === c" (click)="chapter.set(c)">
              <span class="rep-chapter-head">
                <strong>{{ c.title }}</strong>
                <span class="rep-chapter-meta">{{ m.seen }}/{{ m.total }} · {{ i18n.t('rep.dueShort', { count: m.due }) }}</span>
              </span>
              <span class="tp-progress-track" aria-hidden="true">
                <span class="tp-progress-fill" style="display:block" [style.width.%]="m.total ? (m.seen / m.total) * 100 : 0"></span>
              </span>
            </button>
          }
        </div>
      } @else if (message()) {
        <app-empty-state [title]="message()" [description]="i18n.t('rep.emptyDesc')" />
      }
    </main>
  `,
})
export class RepertoireTrainerComponent implements OnInit {
  protected readonly i18n = inject(I18nService);
  readonly arrow = arrow;
  readonly nav = inject(NavigationService);
  private sound = inject(SoundService);
  private library = inject(LibraryService);
  private service = inject(RepertoireService);
  private route = inject(ActivatedRoute);
  readonly title = signal(this.i18n.t('rep.title'));
  readonly chapters = signal<Chapter[]>([]);
  readonly chapter = signal<Chapter | null>(null);
  readonly color = signal<'w' | 'b'>('w');
  readonly node = signal<PgnMoveNode | null>(null);
  readonly guided = signal(false);
  readonly hint = signal(false);
  readonly busy = signal(false);
  readonly completed = signal(false);
  readonly path = signal<string[]>([]);
  readonly comment = signal('');
  readonly message = signal(this.i18n.t('common.loading'));
  isOutOfBook(): boolean {
    return this.message() === this.i18n.t('rep.outOfBook');
  }
  readonly coverage = computed(() => this.metrics(this.chapters().flatMap((c) => c.positions)));
  mode: DrillMode = 'learn';
  private demonstrated?: PgnMoveNode;

  async ngOnInit() {
    try {
      await this.library.load();
      const item = this.library.all().find((i) => i.id === this.route.snapshot.paramMap.get('itemId'));
      if (!item) throw Error(this.i18n.t('rep.notFound'));
      this.title.set(item.name);
      const chapters = await this.service.load(item);
      this.chapters.set(chapters);
      this.chapter.set(chapters[0]);
      this.message.set('');
    } catch (e) {
      this.message.set(e instanceof Error ? e.message : this.i18n.t('rep.loadError'));
    }
  }

  metrics(nodes: PgnMoveNode[]) {
    const unique = new Map(nodes.filter((n) => n.fen.split(' ')[1] === this.color()).map((n) => [this.service.key(n), n]));
    const stats = [...unique.values()].flatMap((n) => this.service.stats(n) ?? []);
    const attempts = stats.reduce((sum, s) => sum + s.attempts, 0);
    const errors = stats.reduce((sum, s) => sum + s.wrongCount, 0);
    return {
      seen: stats.length,
      total: unique.size,
      accuracy: attempts ? Math.round((100 * (attempts - errors)) / attempts) : 0,
      due: stats.filter((s) => s.dueAt <= Date.now()).length,
    };
  }

  start(mode: DrillMode) {
    const chapter = this.chapter();
    if (!chapter) return;
    this.mode = mode;
    const node = this.service.candidates(chapter, mode, this.color())[0];
    this.comment.set('');
    this.path.set([]);
    if (!node) {
      this.node.set(null);
      this.message.set(this.i18n.t('rep.noPositions'));
      return;
    }
    this.ask(node);
  }

  private ask(node: PgnMoveNode) {
    this.node.set(node);
    this.hint.set(false);
    this.completed.set(false);
    this.demonstrated = undefined;
    this.guided.set(this.mode === 'learn' && !this.service.stats(node));
    this.message.set(this.guided() ? this.i18n.t('rep.followArrow') : this.i18n.t('rep.playMove'));
  }

  async play(move: BoardMove) {
    const node = this.node();
    if (!node || this.busy() || this.completed()) return;
    const child = this.service.continuation(node, move.from + move.to + (move.promotion ?? ''));
    this.busy.set(true);
    try {
      if (!child) {
        await this.service.record(node, false);
        this.sound.play('error');
        this.hint.set(false);
        this.message.set(this.i18n.t('rep.outOfBook'));
        return;
      }
      if (this.guided()) {
        this.demonstrated = child;
        this.guided.set(false);
        this.hint.set(false);
        this.sound.playMove({ san: child.san });
        this.comment.set(child.comment ?? '');
        this.message.set(this.i18n.t('rep.repeatMove'));
        return;
      }
      await this.service.record(node, true);
      this.sound.playMove({ san: child.san });
      this.comment.set(child.comment ?? '');
      this.path.update((p) => [...p, child.san]);
      const reply = this.service.reply(child, this.mode, this.color());
      if (reply) {
        this.path.update((p) => [...p, reply.san]);
        if (this.service.eligible(reply, this.mode, this.color())) {
          this.ask(reply);
          return;
        }
      }
      this.node.set(reply ?? child);
      this.completed.set(true);
      this.sound.play('success');
      this.message.set(this.demonstrated && child !== this.demonstrated ? this.i18n.t('rep.validAlt') : this.i18n.t('rep.lineCompleted'));
    } catch {
      this.message.set(this.i18n.t('rep.saveError'));
    } finally {
      this.busy.set(false);
    }
  }
}
