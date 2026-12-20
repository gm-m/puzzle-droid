import { NgClass } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { NavigationService } from '../../services/navigation.service';
import { SettingsService } from '../../services/settings.service';
import { SparringStateService } from '../../services/sparring-state.service';
import { I18nService, type TranslationKey } from '../../i18n/i18n.service';
import {
  FILES,
  RANKS,
  boardGridToFen,
  fenToBoardGrid,
  fenToCastling,
  validateEditorFen,
  type CastlingRights,
  type EditorPieceChar,
} from '../../utils/board-editor';
import { STARTING_FEN } from '../../utils/pgn-parser';
import { AppIconComponent } from '../ui/app-icon/app-icon';

type EditorTool = 'move' | 'erase' | EditorPieceChar;

const PIECE_META: Record<EditorPieceChar, { role: string; color: 'white' | 'black'; labelKey: TranslationKey }> = {
  K: { role: 'king', color: 'white', labelKey: 'editor.piece.K' },
  Q: { role: 'queen', color: 'white', labelKey: 'editor.piece.Q' },
  R: { role: 'rook', color: 'white', labelKey: 'editor.piece.R' },
  B: { role: 'bishop', color: 'white', labelKey: 'editor.piece.B' },
  N: { role: 'knight', color: 'white', labelKey: 'editor.piece.N' },
  P: { role: 'pawn', color: 'white', labelKey: 'editor.piece.P' },
  k: { role: 'king', color: 'black', labelKey: 'editor.piece.k' },
  q: { role: 'queen', color: 'black', labelKey: 'editor.piece.q' },
  r: { role: 'rook', color: 'black', labelKey: 'editor.piece.r' },
  b: { role: 'bishop', color: 'black', labelKey: 'editor.piece.b' },
  n: { role: 'knight', color: 'black', labelKey: 'editor.piece.n' },
  p: { role: 'pawn', color: 'black', labelKey: 'editor.piece.p' },
};

const BOARD_COLORS: Record<'brown' | 'blue' | 'green' | 'grey', { light: string; dark: string }> = {
  brown: { light: '#f0d9b5', dark: '#b58863' },
  blue: { light: '#dee3e6', dark: '#8ca2ad' },
  green: { light: '#eaebdb', dark: '#73a653' },
  grey: { light: '#e2e8f0', dark: '#94a3b8' },
};

@Component({
  selector: 'app-board-editor',
  standalone: true,
  imports: [NgClass, AppIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: '../training-board/training-page.scss',
  styles: [`
    .be-board {
      box-sizing: border-box;
      display: grid;
      grid-template-columns: repeat(8, minmax(0, 1fr));
      width: 100%;
      aspect-ratio: 1;
      border-radius: 14px;
      overflow: hidden;
      border: 1px solid var(--line);
      user-select: none;
    }
    .be-square {
      position: relative;
      padding: 0;
      border: 0;
      aspect-ratio: 1;
      display: grid;
      place-items: center;
      cursor: pointer;
    }
    .be-square.selected {
      box-shadow: inset 0 0 0 3px var(--accent);
    }
    .be-square piece {
      position: static;
      width: 90%;
      height: 90%;
      background-size: contain;
      background-repeat: no-repeat;
      background-position: center;
      pointer-events: none;
    }
    .be-coord {
      position: absolute;
      font-family: var(--font-mono);
      font-size: 9px;
      font-weight: 700;
      opacity: 0.65;
      pointer-events: none;
    }
    .be-coord-rank { top: 2px; left: 3px; }
    .be-coord-file { bottom: 2px; right: 3px; }
    .be-palette {
      box-sizing: border-box;
      display: grid;
      grid-template-columns: repeat(6, minmax(0, 1fr));
      gap: 6px;
    }
    .be-tool-btn {
      position: relative;
      aspect-ratio: 1;
      min-height: 44px;
      border: 1px solid var(--line);
      border-radius: 12px;
      background: var(--bg);
      color: var(--ink);
      display: grid;
      place-items: center;
      cursor: pointer;
      padding: 4px;
    }
    .be-tool-btn.active {
      border-color: var(--accent);
      background: var(--primary-soft);
      box-shadow: 0 0 0 1px var(--accent);
    }
    .be-tool-btn piece {
      position: static;
      width: 32px;
      height: 32px;
      background-size: contain;
      background-repeat: no-repeat;
      background-position: center;
      pointer-events: none;
    }
    .be-tools-row {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 8px;
    }
    .be-castling {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 8px;
      font-size: 13px;
    }
    .be-castling label {
      display: flex;
      align-items: center;
      gap: 6px;
      cursor: pointer;
    }
    .be-fen-row {
      display: flex;
      gap: 8px;
      align-items: center;
    }
    .be-fen-row input {
      flex: 1;
      min-width: 0;
      font-family: var(--font-mono);
      font-size: 12px;
    }
  `],
  template: `
    <main id="main-content">
      <header class="tp-head">
        <button type="button" class="ui-icon-btn" [attr.aria-label]="i18n.t('common.back')" [title]="i18n.t('common.back')" (click)="nav.back('/library')">
          <app-icon name="arrow-left"></app-icon>
        </button>
        <div class="tp-head-copy">
          <span class="ui-kicker">{{ i18n.t('editor.kicker') }}</span>
          <h1 class="ui-display">{{ i18n.t('editor.title') }}</h1>
        </div>
      </header>

      <div class="tp-layout">
        <div class="tp-board-col">
          <section class="ui-card tp-board-card">
            <div class="be-board cg-wrap" [ngClass]="'pieces-' + settings().pieceSet" role="grid" [attr.aria-label]="i18n.t('editor.boardAria')">
              @for (sq of squares(); track sq.name) {
                <button
                  type="button"
                  class="be-square"
                  [class.selected]="selectedSquare() === sq.name"
                  [style.background-color]="sq.light ? colors().light : colors().dark"
                  [attr.aria-label]="squareAria(sq.name, sq.piece)"
                  (click)="onSquareTap(sq.name)"
                >
                  @if (settings().showCoordinates && sq.showRank) {
                    <span class="be-coord be-coord-rank" [style.color]="sq.light ? colors().dark : colors().light">{{ sq.rank }}</span>
                  }
                  @if (settings().showCoordinates && sq.showFile) {
                    <span class="be-coord be-coord-file" [style.color]="sq.light ? colors().dark : colors().light">{{ sq.file }}</span>
                  }
                  @if (sq.piece; as p) {
                    <piece [ngClass]="pieceClass(p)"></piece>
                  }
                </button>
              }
            </div>

            <div class="tp-actions tp-actions-grow">
              <button type="button" class="ui-btn subtle" (click)="resetStart()">{{ i18n.t('editor.resetStart') }}</button>
              <button type="button" class="ui-btn subtle" (click)="clearBoard()">{{ i18n.t('editor.clear') }}</button>
              <button type="button" class="ui-btn subtle" (click)="flip()">
                <app-icon name="rotate"></app-icon>
                {{ i18n.t('editor.flip') }}
              </button>
            </div>
          </section>
        </div>

        <div class="tp-side-col">
          <section class="ui-card tp-card">
            <span class="ui-kicker">{{ i18n.t('editor.toolsKicker') }}</span>
            <div class="be-tools-row">
              <button type="button" class="ui-btn" [class.ink]="tool() === 'move'" [class.subtle]="tool() !== 'move'" (click)="selectTool('move')">
                {{ i18n.t('editor.movePiece') }}
              </button>
              <button type="button" class="ui-btn" [class.danger-soft]="tool() === 'erase'" [class.subtle]="tool() !== 'erase'" (click)="selectTool('erase')">
                <app-icon name="trash"></app-icon>
                {{ i18n.t('editor.erase') }}
              </button>
            </div>

            <div class="be-palette cg-wrap" [ngClass]="'pieces-' + settings().pieceSet" role="group" [attr.aria-label]="i18n.t('editor.whitePiecesAria')">
              @for (p of whitePieces; track p) {
                <button type="button" class="be-tool-btn" [class.active]="tool() === p" [attr.aria-label]="pieceLabel(p)" (click)="selectTool(p)">
                  <piece [ngClass]="pieceClass(p)"></piece>
                </button>
              }
            </div>

            <div class="be-palette cg-wrap" [ngClass]="'pieces-' + settings().pieceSet" role="group" [attr.aria-label]="i18n.t('editor.blackPiecesAria')">
              @for (p of blackPieces; track p) {
                <button type="button" class="be-tool-btn" [class.active]="tool() === p" [attr.aria-label]="pieceLabel(p)" (click)="selectTool(p)">
                  <piece [ngClass]="pieceClass(p)"></piece>
                </button>
              }
            </div>
          </section>

          <section class="ui-card tp-card">
            <div class="tp-field">
              <span class="tp-field-label">{{ i18n.t('editor.turn') }}</span>
              <div class="ui-seg" role="group" [attr.aria-label]="i18n.t('editor.turn')">
                <button type="button" [class.active]="turn() === 'w'" (click)="turn.set('w')">{{ i18n.t('common.white') }}</button>
                <button type="button" [class.active]="turn() === 'b'" (click)="turn.set('b')">{{ i18n.t('common.black') }}</button>
              </div>
            </div>

            <div class="tp-field">
              <span class="tp-field-label">{{ i18n.t('editor.castling') }}</span>
              <div class="be-castling">
                <label><input type="checkbox" [checked]="castling().K" (change)="toggleCastling('K', $event)" /> {{ i18n.t('common.white') }} O-O</label>
                <label><input type="checkbox" [checked]="castling().Q" (change)="toggleCastling('Q', $event)" /> {{ i18n.t('common.white') }} O-O-O</label>
                <label><input type="checkbox" [checked]="castling().k" (change)="toggleCastling('k', $event)" /> {{ i18n.t('common.black') }} O-O</label>
                <label><input type="checkbox" [checked]="castling().q" (change)="toggleCastling('q', $event)" /> {{ i18n.t('common.black') }} O-O-O</label>
              </div>
            </div>

            <div class="tp-field">
              <label for="be-fen">FEN</label>
              <div class="be-fen-row">
                <input id="be-fen" class="tp-input" [value]="fen()" (change)="onFenInput($event)" spellcheck="false" autocomplete="off" />
                <button type="button" class="ui-icon-btn" [attr.aria-label]="i18n.t('editor.copyFen')" [title]="i18n.t('editor.copyFen')" (click)="copyFen()">
                  <app-icon name="copy"></app-icon>
                </button>
              </div>
            </div>

            @if (!validation().ok) {
              <p class="tp-banner bad" role="alert">{{ validation().error }}</p>
            } @else if (notice()) {
              <p class="tp-banner good" role="status">{{ notice() }}</p>
            }

            <div class="tp-actions tp-actions-grow">
              <button type="button" class="ui-btn accent" [disabled]="!validation().ok" (click)="openInAnalysis()">
                <app-icon name="chart"></app-icon>
                {{ i18n.t('editor.analyzePosition') }}
              </button>
              <button type="button" class="ui-btn ink" [disabled]="!validation().ok" (click)="playVsStockfish()">
                <app-icon name="bolt"></app-icon>
                {{ i18n.t('editor.playVsStockfish') }}
              </button>
            </div>
          </section>
        </div>
      </div>
    </main>
  `,
})
export class BoardEditorComponent {
  protected readonly i18n = inject(I18nService);
  readonly nav = inject(NavigationService);
  private readonly router = inject(Router);
  private readonly sparring = inject(SparringStateService);
  readonly settings = inject(SettingsService).settings;

  readonly whitePieces: EditorPieceChar[] = ['K', 'Q', 'R', 'B', 'N', 'P'];
  readonly blackPieces: EditorPieceChar[] = ['k', 'q', 'r', 'b', 'n', 'p'];

  private readonly initialFen: string = history.state?.editorFen || STARTING_FEN;
  readonly grid = signal<Map<string, EditorPieceChar>>(fenToBoardGrid(this.initialFen));
  readonly turn = signal<'w' | 'b'>(this.initialFen.split(' ')[1] === 'b' ? 'b' : 'w');
  readonly castling = signal<CastlingRights>(fenToCastling(this.initialFen));
  readonly orientation = signal<'white' | 'black'>('white');
  readonly tool = signal<EditorTool>('move');
  readonly selectedSquare = signal<string | null>(null);
  readonly notice = signal('');

  readonly colors = computed(() => BOARD_COLORS[this.settings().boardTheme]);
  readonly fen = computed(() => boardGridToFen(this.grid(), this.turn(), this.castling()));
  readonly validation = computed(() => validateEditorFen(this.fen()));

  readonly squares = computed(() => {
    const ranks = this.orientation() === 'white' ? [...RANKS] : [...RANKS].reverse();
    const files = this.orientation() === 'white' ? [...FILES] : [...FILES].reverse();
    const current = this.grid();
    const result: Array<{
      name: string;
      file: string;
      rank: number;
      light: boolean;
      piece?: EditorPieceChar;
      showRank: boolean;
      showFile: boolean;
    }> = [];
    for (let rIdx = 0; rIdx < 8; rIdx++) {
      for (let fIdx = 0; fIdx < 8; fIdx++) {
        const file = files[fIdx];
        const rank = ranks[rIdx];
        const name = `${file}${rank}`;
        const fileNum = FILES.indexOf(file);
        result.push({
          name,
          file,
          rank,
          light: (fileNum + rank) % 2 === 1,
          piece: current.get(name),
          showRank: fIdx === 0,
          showFile: rIdx === 7,
        });
      }
    }
    return result;
  });

  pieceClass(piece: EditorPieceChar): string {
    const meta = PIECE_META[piece];
    return `${meta.role} ${meta.color}`;
  }

  pieceLabel(piece: EditorPieceChar): string {
    return this.i18n.t(PIECE_META[piece].labelKey);
  }

  squareAria(name: string, piece?: EditorPieceChar): string {
    return piece
      ? `${name}: ${this.pieceLabel(piece)}`
      : this.i18n.t('editor.squareEmpty', { name });
  }

  selectTool(next: EditorTool): void {
    this.tool.set(next);
    this.selectedSquare.set(null);
  }

  onSquareTap(square: string): void {
    this.notice.set('');
    const currentTool = this.tool();
    const next = new Map(this.grid());

    if (currentTool === 'erase') {
      next.delete(square);
      this.grid.set(next);
      return;
    }

    if (currentTool === 'move') {
      const from = this.selectedSquare();
      if (!from) {
        if (next.has(square)) this.selectedSquare.set(square);
        return;
      }
      if (from === square) {
        this.selectedSquare.set(null);
        return;
      }
      const moving = next.get(from);
      if (moving) {
        next.delete(from);
        next.set(square, moving);
        this.grid.set(next);
      }
      this.selectedSquare.set(null);
      return;
    }

    if (next.get(square) === currentTool) {
      next.delete(square);
    } else {
      if (currentTool === 'K' || currentTool === 'k') {
        for (const [sq, p] of next.entries()) {
          if (p === currentTool) next.delete(sq);
        }
      }
      next.set(square, currentTool);
    }
    this.grid.set(next);
  }

  resetStart(): void {
    this.grid.set(fenToBoardGrid(STARTING_FEN));
    this.turn.set('w');
    this.castling.set({ K: true, Q: true, k: true, q: true });
    this.selectedSquare.set(null);
    this.notice.set('');
  }

  clearBoard(): void {
    this.grid.set(new Map());
    this.castling.set({ K: false, Q: false, k: false, q: false });
    this.selectedSquare.set(null);
    this.notice.set('');
  }

  flip(): void {
    this.orientation.update((o) => (o === 'white' ? 'black' : 'white'));
  }

  toggleCastling(key: keyof CastlingRights, event: Event): void {
    const checked = (event.target as HTMLInputElement).checked;
    this.castling.update((c) => ({ ...c, [key]: checked }));
  }

  onFenInput(event: Event): void {
    const raw = (event.target as HTMLInputElement).value.trim();
    const parsed = fenToBoardGrid(raw);
    if (parsed.size > 0) {
      this.grid.set(parsed);
      this.turn.set(raw.split(/\s+/)[1] === 'b' ? 'b' : 'w');
      this.castling.set(fenToCastling(raw));
      this.selectedSquare.set(null);
    }
  }

  async copyFen(): Promise<void> {
    if (!navigator?.clipboard?.writeText) return;
    try {
      await navigator.clipboard.writeText(this.fen());
      this.notice.set(this.i18n.t('editor.fenCopied'));
    } catch {
      this.notice.set(this.i18n.t('editor.fenCopyError'));
    }
  }

  openInAnalysis(): void {
    if (!this.validation().ok) return;
    void this.router.navigate(['/analysis'], { state: { trainingFen: this.fen() } });
  }

  playVsStockfish(): void {
    if (!this.validation().ok) return;
    void this.sparring.start(this.fen(), 'free', this.i18n.t('editor.customTitle'));
  }
}
