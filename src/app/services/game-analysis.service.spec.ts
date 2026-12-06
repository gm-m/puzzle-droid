import { TestBed } from '@angular/core/testing';
import { pgnParser } from '../utils/pgn-parser';
import { analyzePly, GameAnalysisService } from './game-analysis.service';
import type { EngineLine } from '../models/engine.models';

describe('game analysis', () => {
  const game = pgnParser.parsePgnGames('1. e4 e5 2. Nf3 *','test')[0];
  const line: EngineLine = {depth:12,multipv:1,score:{type:'cp',value:100},pv:['c7c5','g1f3']};
  it('classifies a loss from the mover’s perspective and round-trips the best line', () => {
    const ply = analyzePly(game,1,line,{type:'cp',value:700});
    expect(ply.classification).toBe('blunder');
    const puzzles = TestBed.inject(GameAnalysisService).extractPuzzlesPgn({
      gameKey:'g',depth:12,analyzedAt:1,whiteAccuracy:100,blackAccuracy:12,plies:[ply],
    },{color:'b',threshold:200},game);
    const imported = pgnParser.parsePgnGames(puzzles.join('\n\n'),'p')[0];
    expect(imported.initialFen).toBe(game.positions[1].fen);
    expect(imported.uciMoves).toEqual(line.pv);
    expect(imported.headers?.['Themes']).toBe('MyBlunder');
  });
  it('discounts evaluation swings in already decided positions', () => {
    const ply = analyzePly(game,0,{...line,pv:['d2d4'],score:{type:'cp',value:1200}},{type:'cp',value:900});
    expect(ply.classification).toBe('good');
  });
});
