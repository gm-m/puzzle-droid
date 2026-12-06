import { Injectable, inject } from '@angular/core';
import { Chess } from 'chess.js';
import type { EngineScore } from '../models/engine.models';
import { StockfishService } from './stockfish.service';

export interface Mistake { fen: string; move: string }
export interface MoveRefutation {
  fenAfterMistake: string; playedSan: string; score: EngineScore | null;
  pvUci: string[]; pvSan: string[]; frames: string[];
}

@Injectable({ providedIn: 'root' })
export class RefutationService {
  private readonly engine = inject(StockfishService);
  async explain({fen, move}: Mistake): Promise<MoveRefutation> {
    const chess = new Chess(fen);
    const playedSan = chess.move(move).san;
    const fenAfterMistake = chess.fen();
    this.engine.init();
    const line = await this.engine.evaluatePosition(fenAfterMistake, 12);
    const pvUci = line?.pv.slice(0, 4) ?? [];
    const frames = [fenAfterMistake];
    const pvSan = pvUci.map(uci => {
      const san = chess.move(uci).san;
      frames.push(chess.fen());
      return san;
    });
    return { fenAfterMistake, playedSan, score: line?.score ?? null, pvSan, pvUci, frames };
  }
}
