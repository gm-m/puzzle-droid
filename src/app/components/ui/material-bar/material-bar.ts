import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { computeMaterial, type MaterialPiece } from '../../../utils/material';

const GLYPHS: Record<'white' | 'black', Record<MaterialPiece, string>> = {
  white: { q: '♕', r: '♖', b: '♗', n: '♘', p: '♙' },
  black: { q: '♛', r: '♜', b: '♝', n: '♞', p: '♟' },
};

@Component({
  selector: 'app-material-bar',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [`
    :host {
      display: block;
      min-width: 0;
    }
    .mat-bar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      min-height: 22px;
      padding: 0 2px;
      font-size: 13px;
      color: var(--ink-2);
    }
    .mat-side {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      min-width: 0;
    }
    .mat-dot {
      width: 9px;
      height: 9px;
      border-radius: 50%;
      border: 1px solid var(--border-strong);
      background: var(--surface);
      flex: 0 0 auto;
    }
    .mat-dot.black {
      background: var(--ink);
      border-color: var(--ink);
    }
    .mat-label {
      font-size: 11.5px;
      font-weight: 600;
      color: var(--ink-2);
      white-space: nowrap;
    }
    .mat-pieces {
      display: inline-flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 1px;
      line-height: 1;
      font-size: 14px;
      color: var(--ink);
      letter-spacing: -1px;
    }
    .mat-adv {
      padding: 1px 6px;
      border-radius: 999px;
      background: var(--surface-2n);
      color: var(--ink);
      font-family: var(--font-mono);
      font-size: 11px;
      font-weight: 700;
      white-space: nowrap;
    }
  `],
  template: `
    @let info = sideInfo();
    @if (info.captured.length > 0 || info.advantage > 0 || showLabel()) {
      <div class="mat-bar" [attr.aria-label]="ariaSummary()">
        <span class="mat-side">
          @if (showLabel()) {
            <span class="mat-dot" [class.black]="color() === 'black'" aria-hidden="true"></span>
            <span class="mat-label">{{ color() === 'white' ? 'Bianco' : 'Nero' }}</span>
          }
          @if (info.captured.length > 0) {
            <span class="mat-pieces" aria-hidden="true">{{ glyphs() }}</span>
          }
        </span>
        @if (info.advantage > 0) {
          <span class="mat-adv">+{{ info.advantage }}</span>
        }
      </div>
    }
  `,
})
export class MaterialBarComponent {
  readonly fen = input.required<string>();
  readonly color = input.required<'white' | 'black'>();
  readonly showLabel = input(false);

  readonly sideInfo = computed(() => computeMaterial(this.fen())[this.color()]);
  readonly glyphs = computed(() => {
    const capturedColor = this.color() === 'white' ? 'black' : 'white';
    return this.sideInfo().captured.map((p) => GLYPHS[capturedColor][p]).join('');
  });
  readonly ariaSummary = computed(() => {
    const label = this.color() === 'white' ? 'Bianco' : 'Nero';
    const adv = this.sideInfo().advantage;
    const count = this.sideInfo().captured.length;
    return `${label}: ${count} pezzi catturati${adv > 0 ? `, vantaggio +${adv}` : ''}`;
  });
}
