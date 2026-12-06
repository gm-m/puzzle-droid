import { Injectable, inject } from '@angular/core';
import { Chess } from 'chess.js';
import type { EngineLine, EngineScore } from '../models/engine.models';
import type { AnalyzedPly, GameAnalysisRecord } from '../models/game-analysis.models';
import type { PgnLibraryGame } from '../models/library.models';
import { asCentipawns } from '../utils/training-chess';
import { LibraryStorageService } from './library-storage.service';
import { StockfishService } from './stockfish.service';

export const winProbability = (score: EngineScore) => 1 / (1 + Math.exp(-0.00368208 * asCentipawns(score)));

export function analyzePly(game: PgnLibraryGame, index: number, before: EngineLine, after: EngineScore): AnalyzedPly {
  const pos = game.positions[index], sign = pos.fen.split(' ')[1] === 'w' ? 1 : -1;
  const loss = Math.max(0, sign * (winProbability(before.score) - winProbability(after)));
  // Scale a probability loss to equivalent centipawns around an equal position.
  const cpLoss = Math.round(Math.log((1 + Math.min(loss, 0.999)) / (1 - Math.min(loss, 0.999))) * 2 / 0.00368208);
  const bestUci = before.pv[0], playedUci = game.uciMoves[index];
  const exact = bestUci === playedUci;
  return { ply:index+1, fenBefore:pos.fen, playedUci, playedSan:game.positions[index+1].san, bestUci,
    bestSan:new Chess(pos.fen).move(bestUci).san, evalBefore:before.score, evalAfter:after, cpLoss:exact ? 0 : cpLoss,
    classification:exact ? 'best' : cpLoss >= 200 ? 'blunder' : cpLoss >= 100 ? 'mistake' : cpLoss >= 50 ? 'inaccuracy' : 'good',
    bestPvUci:before.pv.slice(0,6), accuracy:exact ? 100 : Math.round(100*Math.exp(-4*loss)) };
}

@Injectable({providedIn:'root'})
export class GameAnalysisService {
  private readonly engine = inject(StockfishService);
  private readonly db = inject(LibraryStorageService);
  cached(key: string) { return this.db.record<GameAnalysisRecord>('game-analyses', key); }

  async analyze(gameKey: string, game: PgnLibraryGame, depth: number, onPly: (ply: AnalyzedPly) => void, signal: AbortSignal) {
    const plies: AnalyzedPly[] = [];
    let prior: EngineLine | undefined;
    this.engine.init();
    const complete = await this.engine.analyzeSequence(game.positions.map(p => p.fen), { depth, multiPv:1 }, (lines,index) => {
      const current = lines[0];
      if (index && prior) {
        const board = new Chess(game.positions[index].fen);
        const terminal: EngineScore | null = board.isCheckmate() ? {type:'mate',value:board.turn() === 'w' ? -1 : 1}
          : board.isDraw() ? {type:'cp',value:0} : null;
        const score = terminal ?? current?.score;
        if (score) {
          const ply = analyzePly(game,index-1,prior,score);
          plies.push(ply); onPly(ply);
        }
      }
      prior = current;
    }, signal);
    if (!complete || signal.aborted || plies.length !== game.uciMoves.length) return null;
    const accuracy = (color:string) => {
      const moves = plies.filter(p => p.fenBefore.split(' ')[1] === color);
      return moves.length ? Math.round(moves.reduce((sum,p) => sum+p.accuracy,0)/moves.length) : 100;
    };
    const record: GameAnalysisRecord = {gameKey,depth,analyzedAt:Date.now(),whiteAccuracy:accuracy('w'),blackAccuracy:accuracy('b'),plies};
    await this.db.saveRecords('game-analyses',[record]);
    return record;
  }

  extractPuzzlesPgn(record: GameAnalysisRecord, options: { color: string; threshold: number }, game: PgnLibraryGame): string[] {
    return record.plies.filter(p => p.cpLoss >= options.threshold && (options.color === 'both' || p.fenBefore.split(' ')[1] === options.color))
      .map(p => {
        const chess = new Chess(p.fenBefore);
        chess.header('Event','Blunder Review','Themes','MyBlunder','White',game.white || '?','Black',game.black || '?',
          'SetUp','1','FEN',p.fenBefore);
        for (const move of p.bestPvUci.slice(0,6)) chess.move(move);
        return chess.pgn();
      });
  }
}
