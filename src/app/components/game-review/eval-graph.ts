import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import type { AnalyzedPly } from '../../models/game-analysis.models';
import { winProbability } from '../../services/game-analysis.service';

@Component({
  selector: 'app-eval-graph',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [`
    :host { display: block; }
    .graph-shell {
      position: relative;
      border-radius: 14px;
      overflow: hidden;
      border: 1px solid var(--line);
      background: var(--surface-2n);
    }
    svg {
      display: block;
      width: 100%;
      height: 6.5rem;
      cursor: pointer;
    }
    .area-white { fill: color-mix(in srgb, var(--surface) 88%, transparent); }
    .area-black { fill: color-mix(in srgb, var(--ink) 18%, transparent); }
    .midline { stroke: var(--border-strong); stroke-dasharray: 4 4; stroke-width: 1; }
    .cursor-line { stroke: var(--accent); stroke-width: 1.5; opacity: 0.7; }
    .eval-line { fill: none; stroke: var(--ink); stroke-width: 1.8; stroke-linejoin: round; }
    circle { cursor: pointer; transition: r 120ms ease; }
    .best, .good { fill: var(--ink-2); opacity: 0.45; }
    .inaccuracy { fill: var(--warn); }
    .mistake { fill: var(--warn); }
    .blunder { fill: var(--bad); }
    circle.active { stroke: var(--surface); stroke-width: 2; opacity: 1; }
  `],
  template: `
    <div class="graph-shell">
      <svg viewBox="0 0 640 100" preserveAspectRatio="none" role="group" aria-label="Valutazione per semimossa"
        (click)="onSvgClick($event)">
        <rect x="0" y="0" width="640" height="50" class="area-white" />
        <rect x="0" y="50" width="640" height="50" class="area-black" />
        <polygon [attr.points]="whiteArea()" class="area-white" />
        <line x1="0" x2="640" y1="50" y2="50" class="midline" />
        @if (selectedPoint(); as sp) {
          <line [attr.x1]="sp.x" [attr.x2]="sp.x" y1="0" y2="100" class="cursor-line" />
        }
        <polyline [attr.points]="line()" class="eval-line" />
        @for (p of points(); track p.index) {
          <circle
            [attr.cx]="p.x"
            [attr.cy]="p.y"
            [attr.r]="selected() === p.index ? 5.5 : isCritical(p.move.classification) ? 3.8 : 2"
            [attr.class]="p.move.classification + (selected() === p.index ? ' active' : '')"
            role="button"
            tabindex="0"
            [attr.aria-label]="p.move.ply + '. ' + p.move.playedSan"
            (click)="$event.stopPropagation(); select.emit(p.index)"
            (keydown.enter)="select.emit(p.index)"
            (keydown.space)="$event.preventDefault(); select.emit(p.index)"
          />
        }
      </svg>
    </div>
  `,
})
export class EvalGraphComponent {
  readonly plies = input.required<AnalyzedPly[]>();
  readonly selected = input(0);
  readonly select = output<number>();

  readonly points = computed(() =>
    this.plies().map((move, index, all) => ({
      move,
      index,
      x: 6 + (628 * index) / Math.max(1, all.length - 1),
      y: 94 - 88 * winProbability(move.evalAfter),
    })),
  );

  readonly line = computed(() => this.points().map((p) => `${p.x},${p.y}`).join(' '));

  readonly whiteArea = computed(() => {
    const pts = this.points();
    if (!pts.length) return '';
    const first = pts[0].x;
    const last = pts[pts.length - 1].x;
    return `${first},100 ${this.line()} ${last},100`;
  });

  readonly selectedPoint = computed(() => this.points()[this.selected()] ?? null);

  isCritical(c: AnalyzedPly['classification']): boolean {
    return c === 'blunder' || c === 'mistake' || c === 'inaccuracy';
  }

  onSvgClick(event: MouseEvent): void {
    const pts = this.points();
    if (!pts.length) return;
    const svg = event.currentTarget as SVGSVGElement;
    const rect = svg.getBoundingClientRect();
    if (!rect.width) return;
    const x = ((event.clientX - rect.left) / rect.width) * 640;
    let best = 0;
    let bestDist = Infinity;
    for (const p of pts) {
      const dist = Math.abs(p.x - x);
      if (dist < bestDist) {
        bestDist = dist;
        best = p.index;
      }
    }
    this.select.emit(best);
  }
}
