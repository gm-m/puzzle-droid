import { ChangeDetectionStrategy, Component, computed, effect, inject, input, output, signal } from '@angular/core';
import { I18nService, type TranslationKey } from '../../i18n/i18n.service';
import { AppIconComponent } from '../ui/app-icon/app-icon';
import type { BoardShape } from '../../utils/pgn-annotations';
import type { ProgressiveHint } from '../../utils/board-coach';
import { computeMaterial } from '../../utils/material';
import type {
  CommentToken,
  StudyAuthorMistake,
  StudyVariationChip,
  StudyVariationPreview,
} from '../../utils/study-helpers';

export type StudyCommentStage = 'context' | 'explanation' | 'conclusion' | 'none';
export type StudyThreatStatus = 'idle' | 'loading' | 'active' | 'unavailable';

const STAGE_LABELS: Record<Exclude<StudyCommentStage, 'none'>, TranslationKey> = {
  context: 'study.stage.context',
  explanation: 'study.stage.explanation',
  conclusion: 'study.stage.conclusion',
};

@Component({
  selector: 'app-study-guide-card',
  standalone: true,
  imports: [AppIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [`
    :host {
      display: block;
      min-width: 0;
    }
    .study-card {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: 10px;
      padding: 14px;
      border-left: 3px solid var(--accent);
    }
    .study-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      flex-wrap: wrap;
    }
    .study-title {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      min-width: 0;
      flex-wrap: wrap;
    }
    .study-title app-icon {
      font-size: 14px;
      color: var(--accent);
    }
    .study-stage {
      padding: 2px 8px;
      border-radius: 999px;
      background: var(--primary-soft);
      color: var(--accent);
      font-size: 11px;
      font-weight: 700;
      letter-spacing: 0.02em;
    }
    .study-nag {
      padding: 2px 7px;
      border-radius: 999px;
      border: 1px solid var(--primary-border);
      background: var(--surface-2n);
      color: var(--ink);
      font-family: var(--font-mono);
      font-size: 11px;
      font-weight: 700;
    }
    .study-theme-toggle {
      height: 26px;
      padding: 0 9px;
      border: 1px solid var(--line);
      border-radius: 999px;
      background: var(--surface-2n);
      color: var(--ink-2);
      font-size: 11.5px;
      font-weight: 600;
      cursor: pointer;
    }
    .study-theme-toggle.active {
      border-color: var(--primary-border);
      background: var(--primary-soft);
      color: var(--accent);
    }
    .study-themes {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
    }
    .study-theme-chip {
      padding: 2px 8px;
      border-radius: 999px;
      border: 1px solid var(--line);
      background: var(--surface-2n);
      color: var(--ink-2);
      font-size: 11.5px;
      font-weight: 600;
    }
    .study-stats-note {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      margin: 0;
      padding: 4px 9px;
      border-radius: 8px;
      background: var(--surface-2n);
      color: var(--ink-2);
      font-size: 11.5px;
    }
    .study-stats-note app-icon {
      font-size: 13px;
      color: var(--accent);
      flex-shrink: 0;
    }
    .study-material {
      margin: 0;
      font-size: 12px;
      color: var(--ink-2);
    }
    .study-material strong {
      color: var(--ink);
      font-family: var(--font-mono);
    }
    .study-comment {
      margin: 0;
      font-size: 14.5px;
      line-height: 1.55;
      color: var(--ink);
      white-space: pre-wrap;
    }
    .comment-ref {
      display: inline;
      padding: 0 4px;
      margin: 0 1px;
      border: 1px solid var(--primary-border);
      border-radius: 5px;
      background: var(--primary-soft);
      color: var(--accent);
      font-family: var(--font-mono);
      font-size: 0.9em;
      font-weight: 600;
      line-height: 1.3;
      cursor: pointer;
    }
    .comment-ref.active,
    .comment-ref:hover,
    .comment-ref:focus-visible {
      background: var(--accent);
      color: var(--bg);
      outline: none;
    }
    .study-comment-empty {
      margin: 0;
      font-size: 13px;
      line-height: 1.45;
      color: var(--ink-2);
    }
    .study-annot-note {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      margin: 0;
      font-size: 11.5px;
      color: var(--ink-2);
    }
    .author-mistake {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: 6px;
      padding: 10px 12px;
      border: 1px solid var(--danger-border);
      border-radius: 10px;
      background: var(--bad-soft);
    }
    .author-mistake-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      flex-wrap: wrap;
    }
    .author-mistake-title {
      font-family: var(--font-mono);
      font-size: 12px;
      font-weight: 700;
      color: var(--bad);
    }
    .author-mistake-text {
      margin: 0;
      font-size: 13px;
      line-height: 1.45;
      color: var(--ink);
    }
    .author-mistake-line {
      margin: 0;
      font-family: var(--font-mono);
      font-size: 11.5px;
      color: var(--ink-2);
    }
    .study-variations {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: 6px;
    }
    .study-variations-label {
      font-family: var(--font-mono);
      font-size: 10px;
      letter-spacing: 0.08em;
      text-transform: uppercase;
      color: var(--ink-2);
    }
    .variation-chips {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
    }
    .variation-chip-btn {
      height: 28px;
      display: inline-flex;
      align-items: center;
      gap: 5px;
      padding: 0 10px;
      border: 1px solid var(--line);
      border-radius: 999px;
      background: var(--surface-2n);
      color: var(--ink);
      font-family: var(--font-mono);
      font-size: 11.5px;
      font-weight: 600;
      cursor: pointer;
    }
    .variation-chip-btn:hover {
      border-color: var(--accent);
      color: var(--accent);
    }
    .variation-chip-btn.has-comment {
      border-color: var(--primary-border);
    }
    .variation-preview {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: 8px;
      padding: 10px 12px;
      border: 1px solid var(--primary-border);
      border-radius: 10px;
      background: var(--primary-soft);
    }
    .variation-preview-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      flex-wrap: wrap;
    }
    .variation-preview-title {
      font-family: var(--font-mono);
      font-size: 12px;
      font-weight: 700;
      color: var(--accent);
    }
    .variation-preview-step {
      font-family: var(--font-mono);
      font-size: 11px;
      color: var(--ink-2);
    }
    .variation-preview-comment {
      margin: 0;
      font-size: 13px;
      line-height: 1.45;
      color: var(--ink);
    }
    .variation-preview-controls {
      display: flex;
      align-items: center;
      gap: 6px;
    }
    .variation-preview-controls .ui-btn {
      flex: 1;
      justify-content: center;
    }
    .study-hint-box {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: 4px;
      padding: 9px 11px;
      border: 1px solid var(--primary-border);
      border-radius: 10px;
      background: var(--surface-2n);
    }
    .study-hint-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }
    .study-hint-title {
      font-size: 12px;
      font-weight: 700;
      color: var(--accent);
    }
    .study-hint-level {
      font-family: var(--font-mono);
      font-size: 11px;
      color: var(--ink-2);
    }
    .study-hint-msg {
      margin: 0;
      font-size: 13px;
      line-height: 1.45;
      color: var(--ink);
    }
    .study-coach-bar {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 6px;
      padding-top: 8px;
      border-top: 1px solid var(--line);
    }
    .study-coach-label {
      font-family: var(--font-mono);
      font-size: 10px;
      letter-spacing: 0.08em;
      text-transform: uppercase;
      color: var(--ink-2);
      margin-right: 2px;
    }
    .coach-chip {
      height: 30px;
      display: inline-flex;
      align-items: center;
      gap: 5px;
      padding: 0 10px;
      border: 1px solid var(--line);
      border-radius: 999px;
      background: var(--bg);
      color: var(--ink-2);
      font-size: 12px;
      font-weight: 600;
      cursor: pointer;
    }
    .coach-chip:disabled {
      opacity: 0.5;
      cursor: not-allowed;
    }
    .coach-chip.active {
      border-color: var(--accent);
      background: var(--primary-soft);
      color: var(--accent);
    }
    .coach-chip.threat.active {
      border-color: var(--danger-border);
      background: var(--bad-soft);
      color: var(--bad);
    }
    .coach-summary {
      margin: 0;
      font-size: 12px;
      line-height: 1.4;
      color: var(--ink-2);
      font-family: var(--font-mono);
    }
    .coach-summary.threat {
      color: var(--bad);
    }
    .study-actions {
      display: flex;
      gap: 8px;
      padding-top: 2px;
    }
    .study-actions .ui-btn {
      flex: 1;
      justify-content: center;
    }
  `],
  template: `
    <section class="ui-card study-card" [attr.aria-label]="i18n.t('study.aria')">
      <div class="study-head">
        <div class="study-title">
          <app-icon name="books" aria-hidden="true"></app-icon>
          <span class="ui-kicker">{{ i18n.t('study.kicker') }}</span>
          @if (stageLabel(); as label) {
            <span class="study-stage">{{ label }}</span>
          }
          @if (nagSymbol()) {
            <span class="study-nag" [attr.aria-label]="i18n.t('study.nagAria')">{{ nagSymbol() }}</span>
          }
        </div>
        @if (themes().length > 0) {
          <button
            type="button"
            class="study-theme-toggle"
            [class.active]="showThemes()"
            [attr.aria-pressed]="showThemes()"
            (click)="toggleThemes.emit()"
          >
            {{ showThemes() ? i18n.t('study.hideTheme') : i18n.t('study.showTheme') }}
          </button>
        }
      </div>

      @if (woodpeckerStatsNote()) {
        <p class="study-stats-note" role="note">
          <app-icon name="info" aria-hidden="true"></app-icon>
          {{ woodpeckerStatsNote() }}
        </p>
      }

      @if (showThemes() && themes().length > 0) {
        <div class="study-themes" [attr.aria-label]="i18n.t('study.themesAria')">
          @for (theme of themes(); track theme) {
            <span class="study-theme-chip">{{ theme }}</span>
          }
        </div>
      }

      @if (variationPreview(); as preview) {
        @let frame = preview.frames[preview.stepIndex];
        <div class="variation-preview" role="region" [attr.aria-label]="i18n.t('study.variationAria')">
          <div class="variation-preview-head">
            <span class="variation-preview-title">{{ i18n.t('study.variationTitle', { title: frame?.moveLabel || preview.title }) }}</span>
            <span class="variation-preview-step">{{ preview.stepIndex + 1 }}/{{ preview.frames.length }}</span>
          </div>
          @if (frame?.commentText) {
            <p class="variation-preview-comment">{{ frame.commentText }}</p>
          } @else {
            <p class="variation-preview-comment">{{ i18n.t('study.variationEmpty') }}</p>
          }
          <div class="variation-preview-controls">
            <button
              type="button"
              class="ui-icon-btn"
              [attr.aria-label]="i18n.t('study.variationPrev')"
              [disabled]="preview.stepIndex <= 0"
              (click)="stepVariation.emit(-1)"
            >
              <app-icon name="previous"></app-icon>
            </button>
            <button
              type="button"
              class="ui-icon-btn"
              [attr.aria-label]="i18n.t('study.variationNext')"
              [disabled]="preview.stepIndex >= preview.frames.length - 1"
              (click)="stepVariation.emit(1)"
            >
              <app-icon name="next"></app-icon>
            </button>
            <button type="button" class="ui-btn ink" (click)="closeVariation.emit()">{{ i18n.t('ref.backToPuzzle') }}</button>
          </div>
        </div>
      } @else {
        @if (authorMistake(); as trap) {
          <div class="author-mistake" role="status" [attr.aria-label]="i18n.t('study.authorMistakeAria')">
            <div class="author-mistake-head">
              <span class="author-mistake-title">{{ i18n.t('study.authorMistakeTitle', { san: trap.san, nag: trap.nagSymbol }) }}</span>
              <button
                type="button"
                class="variation-chip-btn has-comment"
                (click)="openVariation.emit(trap.nodeId)"
              >
                {{ i18n.t('study.exploreLine') }}
              </button>
            </div>
            @if (trap.commentText) {
              <p class="author-mistake-text">{{ trap.commentText }}</p>
            }
            <p class="author-mistake-line">{{ trap.linePreview }}</p>
          </div>
        }

        @if (commentText()) {
          <p class="study-comment" role="status">
            @if (commentTokens().length > 0) {
              @for (token of commentTokens(); track $index) {
                @if (token.kind === 'ref') {
                  <button
                    type="button"
                    class="comment-ref"
                    [class.active]="activeRefIndex() === $index"
                    [attr.aria-pressed]="activeRefIndex() === $index"
                    (mouseenter)="onRefEnter(token.shapes)"
                    (mouseleave)="onRefLeave()"
                    (focus)="onRefEnter(token.shapes)"
                    (blur)="onRefLeave()"
                    (click)="onRefClick($index, token.shapes)"
                  >{{ token.text }}</button>
                } @else {
                  {{ token.text }}
                }
              }
            } @else {
              {{ commentText() }}
            }
          </p>
          @if (hasBoardAnnotations()) {
            <p class="study-annot-note">
              <app-icon name="info" aria-hidden="true"></app-icon>
              {{ i18n.t('analysis.comment.annotations') }}
            </p>
          }
        } @else {
          <p class="study-comment-empty">
            @if (completed()) {
              {{ i18n.t('study.completedEmpty') }}
            } @else {
              {{ i18n.t('study.noComment') }}
            }
          </p>
        }

        @if (variationChips().length > 0) {
          <div class="study-variations" role="group" [attr.aria-label]="i18n.t('study.variationsAria')">
            <span class="study-variations-label">{{ i18n.t('study.variations') }}</span>
            <div class="variation-chips">
              @for (chip of variationChips(); track chip.nodeId) {
                <button
                  type="button"
                  class="variation-chip-btn"
                  [class.has-comment]="chip.hasComment"
                  [title]="chip.preview"
                  (click)="openVariation.emit(chip.nodeId)"
                >
                  {{ chip.label }}
                </button>
              }
            </div>
          </div>
        }
      }

      @if (progressiveHint(); as hint) {
        <div class="study-hint-box" role="status" [attr.aria-label]="i18n.t('study.hintAria')">
          <div class="study-hint-head">
            <span class="study-hint-title">{{ hint.title }}</span>
            <span class="study-hint-level">{{ i18n.t('study.hintLevel', { level: hint.level }) }}</span>
          </div>
          <p class="study-hint-msg">{{ hint.message }}</p>
        </div>
      }

      <p class="study-material">{{ i18n.t('study.material') }} <strong>{{ materialLabel() }}</strong></p>

      @if (coachDisabledReason()) {
        <p class="coach-summary" role="note">{{ coachDisabledReason() }}</p>
      } @else {
        <div class="study-coach-bar" role="group" [attr.aria-label]="i18n.t('study.coachAria')">
          <span class="study-coach-label">{{ i18n.t('study.coach') }}</span>
          <button
            type="button"
            class="coach-chip"
            [class.active]="showVulnerable()"
            [attr.aria-pressed]="showVulnerable()"
            (click)="toggleVulnerable.emit()"
          >
            {{ i18n.t('study.vulnerable') }}
          </button>
          <button
            type="button"
            class="coach-chip"
            [class.active]="showInactive()"
            [attr.aria-pressed]="showInactive()"
            (click)="toggleInactive.emit()"
          >
            {{ i18n.t('study.inactive') }}
          </button>
          <button
            type="button"
            class="coach-chip"
            [class.active]="showKingZone()"
            [attr.aria-pressed]="showKingZone()"
            (click)="toggleKingZone.emit()"
          >
            {{ i18n.t('study.kingZone') }}
          </button>
          <button
            type="button"
            class="coach-chip"
            [class.active]="showPieceFocus()"
            [attr.aria-pressed]="showPieceFocus()"
            (click)="togglePieceFocus.emit()"
          >
            {{ i18n.t('study.pieceFocus') }}
          </button>
          <button
            type="button"
            class="coach-chip threat"
            [class.active]="threatStatus() === 'active' || threatStatus() === 'loading'"
            [attr.aria-pressed]="threatStatus() === 'active'"
            [disabled]="threatStatus() === 'loading'"
            (click)="toggleThreat.emit()"
          >
            {{ threatStatus() === 'loading' ? i18n.t('study.calc') : threatStatus() === 'active' ? i18n.t('study.hideThreat') : i18n.t('study.showThreat') }}
          </button>
          @if (canRequestHint()) {
            <button
              type="button"
              class="coach-chip"
              [class.active]="(progressiveHint()?.level ?? 0) > 0"
              (click)="hintRequested.emit()"
            >
              <app-icon name="hint" aria-hidden="true"></app-icon>
              {{ (progressiveHint()?.level ?? 0) === 0 ? i18n.t('study.hint') : (progressiveHint()!.level < 4 ? i18n.t('study.hint') + ' ' + progressiveHint()!.level + '/4 +' : i18n.t('study.hint') + ' 4/4') }}
            </button>
          }
        </div>
      }

      @if (threatSummary()) {
        <p class="coach-summary threat" role="status">{{ threatSummary() }}</p>
      }

      @if (coachSummary()) {
        <p class="coach-summary" role="status">{{ coachSummary() }}</p>
      }

      @if (awaitingContinue()) {
        <div class="study-actions">
          <button type="button" class="ui-btn accent" (click)="continueRequested.emit()">
            {{ i18n.t('daily.continue') }}
            <app-icon name="chevron-right" aria-hidden="true"></app-icon>
          </button>
        </div>
      } @else if (completed() && canGoNextGame()) {
        <div class="study-actions">
          <button type="button" class="ui-btn accent" (click)="nextPuzzleRequested.emit()">
            {{ i18n.t('study.nextPuzzle') }}
            <app-icon name="chevron-right" aria-hidden="true"></app-icon>
          </button>
        </div>
      }
    </section>
  `,
})
export class StudyGuideCardComponent {
  protected readonly i18n = inject(I18nService);
  readonly fen = input.required<string>();
  readonly commentText = input('');
  readonly commentTokens = input<CommentToken[]>([]);
  readonly commentStage = input<StudyCommentStage>('none');
  readonly nagSymbol = input('');
  readonly hasBoardAnnotations = input(false);
  readonly themes = input<string[]>([]);
  readonly showThemes = input(true);
  readonly awaitingContinue = input(false);
  readonly completed = input(false);
  readonly canGoNextGame = input(false);
  readonly showVulnerable = input(false);
  readonly showInactive = input(false);
  readonly showKingZone = input(false);
  readonly showPieceFocus = input(false);
  readonly coachSummary = input('');
  readonly authorMistake = input<StudyAuthorMistake | null>(null);
  readonly variationChips = input<StudyVariationChip[]>([]);
  readonly variationPreview = input<StudyVariationPreview | null>(null);
  readonly progressiveHint = input<ProgressiveHint | null>(null);
  readonly canRequestHint = input(false);
  readonly threatStatus = input<StudyThreatStatus>('idle');
  readonly threatSummary = input('');
  readonly coachDisabledReason = input('');
  readonly woodpeckerStatsNote = input('');

  readonly continueRequested = output<void>();
  readonly nextPuzzleRequested = output<void>();
  readonly toggleVulnerable = output<void>();
  readonly toggleInactive = output<void>();
  readonly toggleKingZone = output<void>();
  readonly togglePieceFocus = output<void>();
  readonly toggleThreat = output<void>();
  readonly toggleThemes = output<void>();
  readonly hintRequested = output<void>();
  readonly referenceHover = output<BoardShape[]>();
  readonly openVariation = output<string>();
  readonly stepVariation = output<number>();
  readonly closeVariation = output<void>();

  readonly activeRefIndex = signal<number | null>(null);

  readonly stageLabel = computed(() => {
    const stage = this.commentStage();
    return stage === 'none' ? '' : this.i18n.t(STAGE_LABELS[stage]);
  });
  readonly materialLabel = computed(() => {
    const { white, black } = computeMaterial(this.fen());
    if (white.advantage > 0) return `${this.i18n.t('common.white')} +${white.advantage}`;
    if (black.advantage > 0) return `${this.i18n.t('common.black')} +${black.advantage}`;
    return this.i18n.t('study.materialEven');
  });

  constructor() {
    effect(() => {
      // Reset sticky reference highlight whenever the comment text or position changes.
      this.fen();
      this.commentText();
      this.activeRefIndex.set(null);
    });
  }

  onRefEnter(shapes: BoardShape[]): void {
    if (this.activeRefIndex() === null) {
      this.referenceHover.emit(shapes);
    }
  }

  onRefLeave(): void {
    if (this.activeRefIndex() === null) {
      this.referenceHover.emit([]);
    }
  }

  onRefClick(index: number, shapes: BoardShape[]): void {
    if (this.activeRefIndex() === index) {
      this.activeRefIndex.set(null);
      this.referenceHover.emit([]);
      return;
    }
    this.activeRefIndex.set(index);
    this.referenceHover.emit(shapes);
  }
}
