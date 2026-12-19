import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { AppIconComponent } from '../ui/app-icon/app-icon';
import { MaterialBarComponent } from '../ui/material-bar/material-bar';

export type StudyCommentStage = 'context' | 'explanation' | 'conclusion' | 'none';

const STAGE_LABELS: Record<Exclude<StudyCommentStage, 'none'>, string> = {
  context: 'Contesto',
  explanation: 'Spiegazione',
  conclusion: 'Conclusione',
};

@Component({
  selector: 'app-study-guide-card',
  standalone: true,
  imports: [AppIconComponent, MaterialBarComponent],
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
    .study-material {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: 3px;
      padding: 6px 8px;
      border-radius: 10px;
      background: var(--surface-2n);
    }
    .study-comment {
      margin: 0;
      font-size: 14.5px;
      line-height: 1.55;
      color: var(--ink);
      white-space: pre-wrap;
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
    .coach-chip.active {
      border-color: var(--accent);
      background: var(--primary-soft);
      color: var(--accent);
    }
    .coach-summary {
      margin: 0;
      font-size: 12px;
      line-height: 1.4;
      color: var(--ink-2);
      font-family: var(--font-mono);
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
    <section class="ui-card study-card" aria-label="Guida di studio">
      <div class="study-head">
        <div class="study-title">
          <app-icon name="books" aria-hidden="true"></app-icon>
          <span class="ui-kicker">MODALITÀ STUDIO</span>
          @if (stageLabel(); as label) {
            <span class="study-stage">{{ label }}</span>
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
            {{ showThemes() ? 'Nascondi tema' : 'Mostra tema' }}
          </button>
        }
      </div>

      @if (showThemes() && themes().length > 0) {
        <div class="study-themes" aria-label="Temi della posizione">
          @for (theme of themes(); track theme) {
            <span class="study-theme-chip">{{ theme }}</span>
          }
        </div>
      }

      @if (commentText()) {
        <p class="study-comment" role="status">{{ commentText() }}</p>
        @if (hasBoardAnnotations()) {
          <p class="study-annot-note">
            <app-icon name="info" aria-hidden="true"></app-icon>
            Annotazioni grafiche del PGN evidenziate sulla scacchiera.
          </p>
        }
      } @else {
        <p class="study-comment-empty">
          @if (completed()) {
            Puzzle completato. Puoi rivedere le mosse con le frecce o passare al prossimo esercizio.
          } @else {
            Nessun commento PGN in questo punto. Osserva la posizione o attiva gli indicatori del coach visivo.
          }
        </p>
      }

      <div class="study-material" aria-label="Bilancio materiale">
        <app-material-bar [fen]="fen()" [color]="topColor()" [showLabel]="true" />
        <app-material-bar [fen]="fen()" [color]="bottomColor()" [showLabel]="true" />
      </div>

      <div class="study-coach-bar" role="group" aria-label="Indicatori coach visivo">
        <span class="study-coach-label">Coach</span>
        <button
          type="button"
          class="coach-chip"
          [class.active]="showVulnerable()"
          [attr.aria-pressed]="showVulnerable()"
          (click)="toggleVulnerable.emit()"
        >
          Pezzi esposti
        </button>
        <button
          type="button"
          class="coach-chip"
          [class.active]="showKingZone()"
          [attr.aria-pressed]="showKingZone()"
          (click)="toggleKingZone.emit()"
        >
          Case del Re
        </button>
      </div>

      @if (coachSummary()) {
        <p class="coach-summary" role="status">{{ coachSummary() }}</p>
      }

      @if (awaitingContinue()) {
        <div class="study-actions">
          <button type="button" class="ui-btn accent" (click)="continueRequested.emit()">
            Continua
            <app-icon name="chevron-right" aria-hidden="true"></app-icon>
          </button>
        </div>
      } @else if (completed() && canGoNextGame()) {
        <div class="study-actions">
          <button type="button" class="ui-btn accent" (click)="nextPuzzleRequested.emit()">
            Prossimo puzzle
            <app-icon name="chevron-right" aria-hidden="true"></app-icon>
          </button>
        </div>
      }
    </section>
  `,
})
export class StudyGuideCardComponent {
  readonly fen = input.required<string>();
  readonly orientation = input<'white' | 'black'>('white');
  readonly commentText = input('');
  readonly commentStage = input<StudyCommentStage>('none');
  readonly hasBoardAnnotations = input(false);
  readonly themes = input<string[]>([]);
  readonly showThemes = input(true);
  readonly awaitingContinue = input(false);
  readonly completed = input(false);
  readonly canGoNextGame = input(false);
  readonly showVulnerable = input(false);
  readonly showKingZone = input(false);
  readonly coachSummary = input('');

  readonly continueRequested = output<void>();
  readonly nextPuzzleRequested = output<void>();
  readonly toggleVulnerable = output<void>();
  readonly toggleKingZone = output<void>();
  readonly toggleThemes = output<void>();

  readonly stageLabel = computed(() => {
    const stage = this.commentStage();
    return stage === 'none' ? '' : STAGE_LABELS[stage];
  });
  readonly topColor = computed<'white' | 'black'>(() => (this.orientation() === 'white' ? 'black' : 'white'));
  readonly bottomColor = computed<'white' | 'black'>(() => this.orientation());
}
