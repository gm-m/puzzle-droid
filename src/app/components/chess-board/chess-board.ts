import { NgClass } from '@angular/common';
import {
  AfterViewInit,
  Component,
  ElementRef,
  EventEmitter,
  HostListener,
  Input,
  OnChanges,
  Output,
  SimpleChanges,
  ViewChild,
  inject,
  signal,
} from '@angular/core';
import { I18nService, type TranslationKey } from '../../i18n/i18n.service';
import { read } from 'chessground/fen';
import { Chessground } from 'chessground';
import type { Api } from 'chessground/api';
import type { DrawShape } from 'chessground/draw';
import type { Key } from 'chessground/types';
import type { BoardShape } from '../../utils/pgn-annotations';

export type PromotionPiece = 'q' | 'r' | 'b' | 'n';

export interface BoardMove {
  from: Key;
  to: Key;
  promotion?: PromotionPiece;
}

export interface BoardArrow {
  from: Key;
  to: Key;
  brush?: 'green' | 'blue' | 'yellow' | 'red';
  lineWidth?: number;
}

interface PendingPromotion {
  from: Key;
  to: Key;
  color: 'white' | 'black';
}

const PROMOTION_CHOICES: { piece: PromotionPiece; role: string; labelKey: TranslationKey }[] = [
  { piece: 'q', role: 'queen', labelKey: 'board.promotion.q' },
  { piece: 'r', role: 'rook', labelKey: 'board.promotion.r' },
  { piece: 'b', role: 'bishop', labelKey: 'board.promotion.b' },
  { piece: 'n', role: 'knight', labelKey: 'board.promotion.n' },
];

@Component({
  selector: 'app-chess-board',
  imports: [NgClass],
  templateUrl: './chess-board.html',
  styleUrl: './chess-board.scss',
})
export class ChessBoardComponent implements AfterViewInit, OnChanges {
  protected readonly i18n = inject(I18nService);
  @Input({ required: true }) fen = '';
  @Input() turnColor: 'white' | 'black' = 'white';
  @Input() legalDests: Map<Key, Key[]> = new Map();
  @Input() orientation: 'white' | 'black' = 'white';
  @Input() arrowColor: 'green' | 'red' = 'green';
  @Input() bestMoveArrow: { from: Key; to: Key } | null = null;
  @Input() multiPvArrows: BoardArrow[] = [];
  @Input() studyShapes: BoardShape[] = [];
  @Input() drawableEnabled = false;
  @Input() puzzleHintSquare: Key | null = null;
  @Input() showCoordinates = true;
  @Input() boardTheme: 'brown' | 'green' | 'blue' | 'grey' = 'brown';
  @Input() pieceSet: 'cburnett' | 'merida' | 'alpha' | 'kosal' = 'cburnett';
  @Input() is3d = false;
  @Input() highlightLastMove = true;
  @Input() hidePieces = false;
  @Input() lastMove: [Key, Key] | null = null;
  /** When true pawns reaching the last rank become queens without asking. */
  @Input() autoPromoteToQueen = false;

  @Output() moved = new EventEmitter<BoardMove>();
  @Output() squareSelected = new EventEmitter<Key | null>();

  @ViewChild('boardHost', { static: true })
  private readonly boardHost!: ElementRef<HTMLDivElement>;

  readonly promotionChoices = PROMOTION_CHOICES;
  readonly pendingPromotion = signal<PendingPromotion | null>(null);

  private boardApi?: Api;
  private resizeObserver?: ResizeObserver;

  ngOnDestroy(): void {
    this.resizeObserver?.disconnect();
    this.boardApi?.destroy();
  }

  get origins() { return Array.from(this.legalDests.keys()); }
  destinations(from: string) { return [...new Set(this.legalDests.get(from as Key) ?? [])]; }

  accessibleMove(from: string, to: string) {
    if (!this.destinations(from).includes(to as Key)) return;
    this.onBoardMove(from as Key, to as Key, true);
  }

  private pieces = read('');
  pieceName(key: Key) {
    const role = this.pieces.get(key)?.role;
    if (!role) return '';
    const map: Record<string, TranslationKey> = {
      king: 'board.piece.k',
      queen: 'board.piece.q',
      rook: 'board.piece.r',
      knight: 'board.piece.n',
      bishop: 'board.piece.b',
      pawn: 'board.piece.p',
    };
    return this.i18n.t(map[role]);
  }

  ngAfterViewInit(): void {
    if (!this.hasBoardSize() && typeof ResizeObserver !== 'undefined') {
      // Wait for real layout dimensions (e.g. projected content inside dialogs) so Chessground
      // does not compute NaN arrow coordinates against a 0x0 element.
      this.resizeObserver = new ResizeObserver(() => {
        if (!this.hasBoardSize()) {
          return;
        }
        this.resizeObserver?.disconnect();
        this.resizeObserver = undefined;
        this.initBoard();
      });
      this.resizeObserver.observe(this.boardHost.nativeElement);
      return;
    }

    this.initBoard();
  }

  private hasBoardSize(): boolean {
    const rect = this.boardHost.nativeElement.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  }

  private initBoard(): void {
    this.boardApi = Chessground(this.boardHost.nativeElement, {
      ...this.boardConfig(),
      addPieceZIndex: this.is3d,
    });

    // Chessground caches the board rect and only refreshes it on scroll/resize. Content above the
    // board (puzzle messages, Woodpecker status) can shift it without either, so taps would hit the
    // wrong square: drop the cache right before chessground handles each press (capture phase).
    const clearBounds = () => this.boardApi?.state.dom.bounds.clear();
    for (const type of ['touchstart', 'mousedown']) {
      this.boardHost.nativeElement.addEventListener(type, clearBounds, { capture: true, passive: true });
    }
  }

  boardAriaLabel(): string {
    const orientationLabel = this.orientation === 'white'
      ? this.i18n.t('analysis.quick.whiteBottom')
      : this.i18n.t('analysis.quick.blackBottom');
    const turnLabel = this.turnColor === 'white'
      ? this.i18n.t('common.white')
      : this.i18n.t('common.black');
    const visibilityLabel = this.hidePieces ? this.i18n.t('board.hiddenPieces') : '';
    return this.i18n.t('board.ariaLabelFull', {
      orientation: orientationLabel,
      turn: turnLabel,
      visibility: visibilityLabel,
    });
  }

  positionDescription = '';

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['fen']) {
      this.pieces = read(this.fen);
      const white: string[] = [];
      const black: string[] = [];
      for (const [square, piece] of this.pieces) {
        const side = piece.color === 'white' ? white : black;
        side.push(`${this.pieceName(square)} ${square}`);
      }
      this.positionDescription = this.i18n.t('board.positionDesc', {
        whiteLabel: this.i18n.t('common.white'),
        white: white.join(', '),
        blackLabel: this.i18n.t('common.black'),
        black: black.join(', '),
      });
    }
    if (!this.boardApi) {
      return;
    }

    if (changes['fen'] || (changes['drawableEnabled'] && !this.drawableEnabled)) {
      this.boardApi.setShapes([]);
    }

    if (
      changes['fen'] ||
      changes['turnColor'] ||
      changes['legalDests'] ||
      changes['orientation'] ||
      changes['bestMoveArrow'] ||
      changes['multiPvArrows'] ||
      changes['studyShapes'] ||
      changes['drawableEnabled'] ||
      changes['puzzleHintSquare'] ||
      changes['showCoordinates'] ||
      changes['is3d'] ||
      changes['highlightLastMove'] ||
      changes['lastMove']
    ) {
      this.pendingPromotion.set(null);
      this.syncBoard();
    }
  }

  choosePromotion(piece: PromotionPiece): void {
    const pending = this.pendingPromotion();
    if (!pending) {
      return;
    }

    this.pendingPromotion.set(null);
    this.moved.emit({ from: pending.from, to: pending.to, promotion: piece });
  }

  /** Escape (and the Android back button, which dispatches it) closes the promotion picker. */
  @HostListener('document:keydown', ['$event'])
  onDocumentKeydown(event: KeyboardEvent): void {
    if (event.key === 'Escape' && this.pendingPromotion()) {
      event.preventDefault();
      this.cancelPromotion();
    }
  }

  cancelPromotion(): void {
    if (!this.pendingPromotion()) {
      return;
    }

    this.pendingPromotion.set(null);
    this.syncBoard();
  }

  private onBoardMove(from: Key, to: Key, fromForm = false): void {
    const piece = this.boardApi?.state.pieces.get(fromForm ? from : to);
    const reachesLastRank = to[1] === '8' || to[1] === '1';
    if (piece?.role !== 'pawn' || !reachesLastRank) {
      this.moved.emit({ from, to });
      return;
    }

    if (this.autoPromoteToQueen) {
      this.moved.emit({ from, to, promotion: 'q' });
      return;
    }

    this.pendingPromotion.set({ from, to, color: piece.color });
  }

  syncBoard(): void {
    this.boardApi?.set({ ...this.boardConfig(), addPieceZIndex: this.is3d });
  }

  private boardConfig() {
    return {
      fen: this.fen,
      orientation: this.orientation,
      turnColor: this.turnColor,
      lastMove: this.lastMove ?? undefined,
      coordinates: this.showCoordinates,
      highlight: {
        lastMove: this.highlightLastMove,
        check: true,
      },
      drawable: {
        enabled: this.drawableEnabled,
        visible: true,
        eraseOnClick: true,
        autoShapes: this.boardShapes(),
      },
      movable: {
        color: 'both' as const,
        free: false,
        dests: this.legalDests,
        events: {
          after: (from: Key, to: Key) => this.onBoardMove(from, to),
        },
      },
      events: {
        select: (key: Key) => this.squareSelected.emit(key ?? null),
      },
    };
  }

  private boardShapes() {
    const engineArrows = this.multiPvArrows.length
      ? [...this.multiPvArrows].reverse().map((arrow) => ({
          orig: arrow.from,
          dest: arrow.to,
          brush: arrow.brush ?? this.arrowColor,
          modifiers: arrow.lineWidth ? { lineWidth: arrow.lineWidth } : undefined,
        }))
      : this.bestMoveArrow
        ? [{ orig: this.bestMoveArrow.from, dest: this.bestMoveArrow.to, brush: this.arrowColor }]
        : [];

    const studyOverlay: DrawShape[] = this.studyShapes.map((shape) => ({
      orig: shape.orig,
      ...(shape.dest ? { dest: shape.dest } : {}),
      brush: shape.brush,
      ...(shape.lineWidth ? { modifiers: { lineWidth: shape.lineWidth } } : {}),
    }));

    // Without a brush chessground draws the label in the corner of the square, clear of the piece.
    const labels = this.studyShapes
      .filter((shape) => shape.label)
      .map((shape): DrawShape => ({ orig: shape.orig, label: { text: shape.label!, fill: '#1f2328' } }));

    return [
      ...studyOverlay,
      ...labels,
      ...(this.puzzleHintSquare ? [{ orig: this.puzzleHintSquare, brush: 'yellow' as const }] : []),
      ...engineArrows,
    ];
  }
}
