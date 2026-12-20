import { provideZonelessChangeDetection } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import type { Key } from 'chessground/types';

import { ChessBoardComponent, type BoardMove } from './chess-board';

describe('ChessBoardComponent', () => {
  let fixture: ComponentFixture<ChessBoardComponent>;
  let component: ChessBoardComponent;
  let moves: BoardMove[];

  const playOnBoard = (from: Key, to: Key) => {
    const api = (component as unknown as { boardApi: { move(from: Key, to: Key): void } }).boardApi;
    api.move(from, to);
    (component as unknown as { onBoardMove(from: Key, to: Key): void }).onBoardMove(from, to);
    fixture.detectChanges();
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ChessBoardComponent],
      providers: [provideZonelessChangeDetection()],
    }).compileComponents();

    fixture = TestBed.createComponent(ChessBoardComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('fen', '8/4P3/8/8/8/8/k7/4K3 w - - 0 1');
    moves = [];
    component.moved.subscribe((move) => moves.push(move));
    fixture.detectChanges();
  });

  it('describes the position without revealing hidden pieces during memory training', () => {
    const description = fixture.nativeElement.querySelector('#board-position-description');
    expect(description.textContent).toContain('Bianco. Pedone e7, Re e1. Nero. Re a2.');
    fixture.componentRef.setInput('hidePieces', true);
    fixture.detectChanges();
    expect(description.textContent.trim()).toBe('');
  });

  it('should emit plain moves directly', () => {
    playOnBoard('e1', 'd1');

    expect(moves).toEqual([{ from: 'e1', to: 'd1' }]);
  });

  it('should ask for the promotion piece and emit the chosen one', () => {
    playOnBoard('e7', 'e8');

    expect(moves).toEqual([]);
    const choices = fixture.nativeElement.querySelectorAll('.promotion-choice') as NodeListOf<HTMLButtonElement>;
    expect(Array.from(choices).map((choice) => choice.getAttribute('aria-label'))).toEqual(['Donna', 'Torre', 'Alfiere', 'Cavallo']);

    choices[3].click();
    fixture.detectChanges();

    expect(moves).toEqual([{ from: 'e7', to: 'e8', promotion: 'n' }]);
    expect(fixture.nativeElement.querySelector('.promotion-overlay')).toBeNull();
  });

  it('should drop the move when the promotion is cancelled', () => {
    playOnBoard('e7', 'e8');
    (fixture.nativeElement.querySelector('.promotion-backdrop') as HTMLButtonElement).click();
    fixture.detectChanges();

    expect(moves).toEqual([]);
    expect(fixture.nativeElement.querySelector('.promotion-overlay')).toBeNull();
  });

  it('should promote to a queen without asking when auto-promotion is on', () => {
    fixture.componentRef.setInput('autoPromoteToQueen', true);
    fixture.detectChanges();

    playOnBoard('e7', 'e8');

    expect(moves).toEqual([{ from: 'e7', to: 'e8', promotion: 'q' }]);
  });

  it('should render multi-PV arrows with PV1 on top and fall back to bestMoveArrow when empty', () => {
    const api = (component as unknown as {
      boardApi: { state: { drawable: { autoShapes: Array<{ orig: Key; dest?: Key; brush?: string }> } } };
    }).boardApi;

    fixture.componentRef.setInput('bestMoveArrow', { from: 'e1', to: 'd1' });
    fixture.detectChanges();
    expect(api.state.drawable.autoShapes).toEqual([{ orig: 'e1', dest: 'd1', brush: 'green' }]);

    fixture.componentRef.setInput('multiPvArrows', [
      { from: 'e7', to: 'e8', brush: 'green', lineWidth: 11 },
      { from: 'e1', to: 'f2', brush: 'blue', lineWidth: 8 },
    ]);
    fixture.detectChanges();
    expect(api.state.drawable.autoShapes.map((shape) => [shape.orig, shape.dest, shape.brush])).toEqual([
      ['e1', 'f2', 'blue'],
      ['e7', 'e8', 'green'],
    ]);
  });

  it('should toggle manual drawing and clear drawn shapes when disabled or when FEN changes', () => {
    const api = (component as unknown as {
      boardApi: {
        state: { drawable: { enabled: boolean; shapes: Array<{ orig: Key; dest?: Key; brush?: string }> } };
        setShapes(shapes: Array<{ orig: Key; dest?: Key; brush?: string }>): void;
      };
    }).boardApi;

    fixture.componentRef.setInput('drawableEnabled', true);
    fixture.detectChanges();
    expect(api.state.drawable.enabled).toBe(true);

    api.setShapes([{ orig: 'e1', dest: 'e2', brush: 'red' }]);
    expect(api.state.drawable.shapes.length).toBe(1);

    fixture.componentRef.setInput('fen', '8/4P3/8/8/8/8/k7/3K4 w - - 0 1');
    fixture.detectChanges();
    expect(api.state.drawable.shapes).toEqual([]);

    api.setShapes([{ orig: 'd1', dest: 'e2', brush: 'blue' }]);
    fixture.componentRef.setInput('drawableEnabled', false);
    fixture.detectChanges();
    expect(api.state.drawable.enabled).toBe(false);
    expect(api.state.drawable.shapes).toEqual([]);
  });

  it('should emit squareSelected when chessground selects a square', async () => {
    const selected: Array<Key | null> = [];
    component.squareSelected.subscribe((sq) => selected.push(sq));
    const api = (component as unknown as {
      boardApi: { selectSquare(key: Key | null, force?: boolean): void };
    }).boardApi;

    api.selectSquare('e1', true);
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(selected).toEqual(['e1']);
  });

  it('defers Chessground initialization until the board host has non-zero bounds when ResizeObserver is available', () => {
    const originalResizeObserver = globalThis.ResizeObserver;
    let resizeCallback: (() => void) | undefined;
    const disconnect = vi.fn();
    const observe = vi.fn();

    class MockResizeObserver {
      constructor(callback: ResizeObserverCallback) {
        resizeCallback = () => callback([], this as unknown as ResizeObserver);
      }
      observe = observe;
      disconnect = disconnect;
      unobserve = vi.fn();
    }

    const originalGetBoundingClientRect = Element.prototype.getBoundingClientRect;
    vi.stubGlobal('ResizeObserver', MockResizeObserver);
    try {
      const deferredFixture = TestBed.createComponent(ChessBoardComponent);
      const host = deferredFixture.nativeElement.querySelector('.board') as HTMLDivElement;
      let size = 0;
      vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
        if (this === host || this.tagName === 'CG-BOARD') {
          return {
            x: 0,
            y: 0,
            top: 0,
            left: 0,
            right: size,
            bottom: size,
            width: size,
            height: size,
            toJSON: () => ({}),
          } as DOMRect;
        }
        return originalGetBoundingClientRect.call(this);
      });

      deferredFixture.componentRef.setInput('fen', '8/4P3/8/8/8/8/k7/4K3 w - - 0 1');
      deferredFixture.componentRef.setInput('bestMoveArrow', { from: 'e1', to: 'd1' });
      deferredFixture.componentRef.setInput('arrowColor', 'red');
      deferredFixture.detectChanges();

      expect(observe).toHaveBeenCalledWith(host);
      expect(host.querySelector('.cg-shapes')).toBeNull();

      // Still zero-sized: stays deferred.
      resizeCallback?.();
      expect(host.querySelector('.cg-shapes')).toBeNull();
      expect(disconnect).not.toHaveBeenCalled();

      // Once laid out, initializes with valid numeric arrow coordinates.
      size = 400;
      resizeCallback?.();
      expect(disconnect).toHaveBeenCalledTimes(1);
      const line = host.querySelector('.cg-shapes line');
      expect(line).not.toBeNull();
      for (const attr of ['x1', 'y1', 'x2', 'y2']) {
        expect(Number.isFinite(Number(line?.getAttribute(attr)))).toBe(true);
      }
      deferredFixture.destroy();
    } finally {
      vi.restoreAllMocks();
      vi.stubGlobal('ResizeObserver', originalResizeObserver);
    }
  });
});
