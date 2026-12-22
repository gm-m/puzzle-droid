import { provideZonelessChangeDetection } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';
import type { PgnLibraryGame } from '../../models/library.models';
import { StockfishService } from '../../services/stockfish.service';
import { SoundService } from '../../services/sound.service';
import { GuessTheEvalComponent } from './guess-the-eval';

const SAMPLE_GAME: PgnLibraryGame = {
  id: 'g-eval-1',
  white: 'Carlsen',
  black: 'Caruana',
  initialFen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
  uciMoves: ['e2e4', 'e7e5', 'g1f3', 'b8c6'],
  positions: [
    {
      id: 'p0',
      ply: 0,
      moveNumber: 1,
      turn: 'white',
      san: '',
      label: 'Start',
      fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
    },
    {
      id: 'p1',
      ply: 1,
      moveNumber: 1,
      turn: 'black',
      san: 'e4',
      label: '1. e4',
      fen: 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1',
    },
    {
      id: 'p2',
      ply: 2,
      moveNumber: 2,
      turn: 'white',
      san: 'e5',
      label: '1... e5',
      fen: 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2',
    },
    {
      id: 'p3',
      ply: 3,
      moveNumber: 2,
      turn: 'black',
      san: 'Nf3',
      label: '2. Nf3',
      fen: 'rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq - 1 2',
    },
    {
      id: 'p4',
      ply: 4,
      moveNumber: 3,
      turn: 'white',
      san: 'Nc6',
      label: '2... Nc6',
      fen: 'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3',
    },
  ],
};

describe('GuessTheEvalComponent', () => {
  it('runs a multi-position session, reveals scores, and produces summary stats', async () => {
    const evaluatePositionMultiPv = vi.fn().mockResolvedValue([
      { multipv: 1, depth: 14, score: { type: 'cp', value: 25 }, pv: ['g1f3', 'b8c6'] },
      { multipv: 2, depth: 14, score: { type: 'cp', value: 15 }, pv: ['f1c4'] },
    ]);

    await TestBed.configureTestingModule({
      imports: [GuessTheEvalComponent],
      providers: [
        provideZonelessChangeDetection(),
        { provide: StockfishService, useValue: { evaluatePositionMultiPv } },
        { provide: SoundService, useValue: { play: vi.fn() } },
      ],
    }).compileComponents();

    const fixture: ComponentFixture<GuessTheEvalComponent> = TestBed.createComponent(GuessTheEvalComponent);
    fixture.componentRef.setInput('game', SAMPLE_GAME);
    fixture.detectChanges();

    const comp = fixture.componentInstance;
    comp.startMove = 1;
    comp.preset = 6;
    comp.start();

    expect(comp.setup()).toBe(false);
    expect(comp.totalPositions()).toBe(4);
    await vi.waitFor(() => expect(comp.currentLines().length).toBe(2));

    // Step 1: submit equal band -> exact
    comp.selectedBand.set('equal');
    comp.submitGuess();
    expect(comp.revealedRecord()?.result.tier).toBe('exact');
    expect(comp.records().length).toBe(1);

    // Advance through remaining positions
    for (let i = 1; i < 4; i += 1) {
      comp.nextPosition();
      await vi.waitFor(() => expect(comp.currentLines().length).toBe(2));
      comp.selectedBand.set('white-winning');
      comp.submitGuess();
    }

    comp.nextPosition();
    expect(comp.finished()).toBe(true);
    expect(comp.summary().count).toBe(4);
    expect(comp.summary().insights).toContain('overestimateWhite');
    expect(comp.summary().biggestMisses.length).toBe(3);
  });
});
