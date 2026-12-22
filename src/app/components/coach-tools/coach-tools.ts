import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { I18nService, type TranslationKey } from '../../i18n/i18n.service';

export type CoachTool =
  | 'vulnerable'
  | 'inactive'
  | 'threat'
  | 'kingZone'
  | 'pieceFocus'
  | 'structure'
  | 'assisted';

interface LegendItem {
  color: 'red' | 'yellow' | 'blue' | 'green';
  label: TranslationKey;
}

const TOOL_LEGENDS: Record<CoachTool, LegendItem[]> = {
  vulnerable: [
    { color: 'red', label: 'coach.legend.risk' },
    { color: 'yellow', label: 'coach.legend.target' },
    { color: 'blue', label: 'coach.legend.undefended' },
  ],
  inactive: [
    { color: 'yellow', label: 'coach.legend.yours' },
    { color: 'blue', label: 'coach.legend.enemy' },
  ],
  threat: [
    { color: 'red', label: 'coach.legend.threat' },
    { color: 'yellow', label: 'coach.legend.idea' },
  ],
  kingZone: [
    { color: 'red', label: 'coach.legend.controlled' },
    { color: 'blue', label: 'coach.legend.escape' },
  ],
  pieceFocus: [
    { color: 'red', label: 'coach.legend.attacks' },
    { color: 'blue', label: 'coach.legend.defends' },
    { color: 'green', label: 'coach.legend.defendedBy' },
  ],
  structure: [
    { color: 'green', label: 'coach.legend.passed' },
    { color: 'red', label: 'coach.legend.isolated' },
    { color: 'yellow', label: 'coach.legend.doubled' },
    { color: 'blue', label: 'coach.legend.outpost' },
  ],
  assisted: [
    { color: 'green', label: 'coach.legend.goodMove' },
    { color: 'yellow', label: 'coach.legend.okMove' },
    { color: 'red', label: 'coach.legend.badMove' },
  ],
};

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
      padding: 0 10px;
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
    .meta-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 6px 10px;
      margin: 6px 2px 0;
    }
    .legend {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 6px 10px;
      font-size: 11px;
      font-weight: 600;
      color: var(--ink-2);
    }
    .legend-item {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      white-space: nowrap;
    }
    .dot {
      width: 8px;
      height: 8px;
      border-radius: 50%;
      flex: 0 0 auto;
      &.red { background: #dc2626; }
      &.yellow { background: #d97706; }
      &.blue { background: #2563eb; }
      &.green { background: #16a34a; }
    }
    .king-switch {
      display: inline-flex;
      border: 1px solid var(--line);
      border-radius: 999px;
      padding: 1px;
      background: var(--surface-2);
      button {
        border: 0;
        border-radius: 999px;
        min-height: 22px;
        padding: 1px 8px;
        background: transparent;
        color: var(--ink-2);
        font-size: 11px;
        font-weight: 700;
        cursor: pointer;
        &.active {
          background: var(--accent);
          color: #fff;
        }
      }
    }
    .summary {
      margin: 5px 2px 0;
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
    @if (legend().length > 0) {
      <div class="meta-row">
        <div class="legend" aria-hidden="true">
          @for (item of legend(); track item.label) {
            <span class="legend-item">
              <span class="dot" [class]="item.color"></span>
              {{ i18n.t(item.label) }}
            </span>
          }
        </div>
        @if (active() === 'kingZone') {
          <div class="king-switch" role="group" [attr.aria-label]="i18n.t('coach.kingZone')">
            <button type="button" [class.active]="kingTarget() === 'white'" (click)="kingTargetChanged.emit('white')">
              {{ i18n.t('coach.kingWhite') }}
            </button>
            <button type="button" [class.active]="kingTarget() === 'black'" (click)="kingTargetChanged.emit('black')">
              {{ i18n.t('coach.kingBlack') }}
            </button>
          </div>
        }
      </div>
    }
    <p class="summary" role="status">{{ summary() || i18n.t('coach.pickTool') }}</p>
  `,
})
export class CoachToolsComponent {
  protected readonly i18n = inject(I18nService);
  readonly active = input<CoachTool | null>(null);
  readonly summary = input('');
  readonly kingTarget = input<'white' | 'black'>('black');
  readonly toolSelected = output<CoachTool | null>();
  readonly kingTargetChanged = output<'white' | 'black'>();

  protected readonly legend = computed<LegendItem[]>(() => {
    const tool = this.active();
    return tool ? TOOL_LEGENDS[tool] : [];
  });

  protected readonly tools: { id: CoachTool; label: TranslationKey }[] = [
    { id: 'vulnerable', label: 'coach.vulnerable' },
    { id: 'inactive', label: 'coach.inactive' },
    { id: 'threat', label: 'coach.threat' },
    { id: 'kingZone', label: 'coach.kingZone' },
    { id: 'pieceFocus', label: 'coach.pieceFocus' },
    { id: 'structure', label: 'coach.structure' },
    { id: 'assisted', label: 'coach.assisted' },
  ];
}
