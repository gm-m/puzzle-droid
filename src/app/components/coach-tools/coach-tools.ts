import { ChangeDetectionStrategy, Component, inject, input, output } from '@angular/core';
import { I18nService, type TranslationKey } from '../../i18n/i18n.service';

export type CoachTool = 'vulnerable' | 'inactive' | 'threat' | 'kingZone' | 'pieceFocus';

@Component({
  selector: 'app-coach-tools',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [`
    :host {
      display: block;
      min-width: 0;
    }
    .tools {
      display: flex;
      gap: 6px;
      overflow-x: auto;
      scrollbar-width: none;
    }
    .tool {
      flex: 0 0 auto;
      height: 36px;
      padding: 0 9px;
      border: 1px solid var(--line);
      border-radius: 999px;
      background: var(--bg);
      color: var(--ink-2);
      font-size: 12px;
      font-weight: 600;
      white-space: nowrap;
      cursor: pointer;
    }
    .tool.active {
      border-color: var(--accent);
      background: var(--primary-soft);
      color: var(--accent);
    }
    .summary {
      margin: 6px 2px 0;
      font-size: 12.5px;
      line-height: 1.4;
      color: var(--ink-2);
      overflow-wrap: anywhere;
    }
  `],
  template: `
    <div class="tools" role="group" [attr.aria-label]="i18n.t('study.coachAria')">
      @for (tool of tools; track tool.id) {
        <button
          type="button"
          class="tool"
          [class.active]="active() === tool.id"
          [attr.aria-pressed]="active() === tool.id"
          (click)="toolSelected.emit(active() === tool.id ? null : tool.id)"
        >
          {{ i18n.t(tool.label) }}
        </button>
      }
    </div>
    <p class="summary" role="status">{{ summary() || i18n.t('coach.pickTool') }}</p>
  `,
})
export class CoachToolsComponent {
  protected readonly i18n = inject(I18nService);
  readonly active = input<CoachTool | null>(null);
  readonly summary = input('');
  readonly toolSelected = output<CoachTool | null>();

  protected readonly tools: { id: CoachTool; label: TranslationKey }[] = [
    { id: 'vulnerable', label: 'coach.vulnerable' },
    { id: 'inactive', label: 'coach.inactive' },
    { id: 'threat', label: 'coach.threat' },
    { id: 'kingZone', label: 'coach.kingZone' },
    { id: 'pieceFocus', label: 'coach.pieceFocus' },
  ];
}
