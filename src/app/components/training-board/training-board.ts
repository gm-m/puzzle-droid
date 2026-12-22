import { ChangeDetectionStrategy, Component, computed, input, inject, output } from '@angular/core';
import { ChessBoardComponent, type BoardMove } from '../chess-board/chess-board';
import { SettingsService } from '../../services/settings.service';
import type { BoardShape } from '../../utils/pgn-annotations';
import { arrow, legalDestinations } from '../../utils/training-chess';
import type { Key } from 'chessground/types';

@Component({
  selector: 'app-training-board', imports: [ChessBoardComponent], changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [':host, app-chess-board {display:block; width:100%; aspect-ratio:1}'],
  template: `<app-chess-board #board [fen]="fen()" [turnColor]="turn()" [orientation]="orientation() ?? turn()"
    [legalDests]="destinations()" [puzzleHintSquare]="hintSquare()" [bestMoveArrow]="hint()" [lastMove]="lastMove()" [arrowColor]="arrowColor()"
    [studyShapes]="studyShapes()"
    [pieceSet]="settings().pieceSet" [boardTheme]="settings().boardTheme" [is3d]="settings().is3d"
    [showCoordinates]="settings().showCoordinates" [highlightLastMove]="settings().highlightLastMove"
    [drawableEnabled]="settings().manualDrawing"
    (moved)="moved.emit($event); board.syncBoard()"
    (squareSelected)="squareSelected.emit($event)"/>`
})
export class TrainingBoardComponent {
  readonly fen = input.required<string>();
  readonly enabled = input(false);
  readonly orientation = input<'white' | 'black'>();
  readonly hintSquare = input<Key | null>(null);
  readonly suggestion = input<string>();
  readonly arrowColor = input<'green' | 'red'>('green');
  readonly lastMove = input<[Key, Key] | null>(null);
  readonly studyShapes = input<BoardShape[]>([]);
  readonly moved = output<BoardMove>();
  readonly squareSelected = output<Key | null>();
  readonly settings = inject(SettingsService).settings;
  readonly turn = computed(() => this.fen().split(' ')[1] === 'w' ? 'white' : 'black');
  readonly hint = computed(() => arrow(this.suggestion()));
  readonly destinations = computed(() => this.enabled() ? legalDestinations(this.fen()) : new Map<Key, Key[]>());
}
