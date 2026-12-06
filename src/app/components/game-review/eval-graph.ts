import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import type { AnalyzedPly } from '../../models/game-analysis.models';
import { winProbability } from '../../services/game-analysis.service';

@Component({
  selector:'app-eval-graph', changeDetection: ChangeDetectionStrategy.OnPush,
  styles:[`svg {width:100%;height:7rem;background:var(--surface-2);border-radius:.5rem} circle {cursor:pointer}
    .blunder {fill:var(--bad)} .mistake,.inaccuracy {fill:var(--warn)}`],
  template:`<svg viewBox="0 0 640 100" preserveAspectRatio="none" role="group" aria-label="Valutazione per semimossa">
    <line x1="0" x2="640" y1="50" y2="50" stroke="var(--border-strong)"/>
    <polyline [attr.points]="line()" fill="none" stroke="var(--ink-2)" stroke-width="2"/>
    @for (p of points(); track p.index) {
      <circle [attr.cx]="p.x" [attr.cy]="p.y" [attr.r]="selected() === p.index ? 5 : 3" [attr.class]="p.move.classification"
        fill="var(--ink)" role="button" tabindex="0" [attr.aria-label]="p.move.ply + '. ' + p.move.playedSan"
        (click)="select.emit(p.index)" (keydown.enter)="select.emit(p.index)" (keydown.space)="$event.preventDefault(); select.emit(p.index)"/>
    }</svg>`
})
export class EvalGraphComponent {
  readonly plies = input.required<AnalyzedPly[]>();
  readonly selected = input(0);
  readonly select = output<number>();
  readonly points = computed(() => this.plies().map((move,index,all) => ({ move,index,
    x:5+630*index/Math.max(1,all.length-1), y:95-90*winProbability(move.evalAfter) })));
  readonly line = computed(() => this.points().map(p => p.x+','+p.y).join(' '));
}
