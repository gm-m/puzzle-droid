import { vi, type Mock } from 'vitest';
import { StockfishService } from './stockfish.service';

describe('StockfishService', () => {
  const blackToMoveFen = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';
  let service: StockfishService;
  let posted: string[];
  let listener: Mock;
  const receive = (message: string) =>
    (service as unknown as { handleEngineMessage(message: string): void }).handleEngineMessage(message);

  beforeEach(() => {
    service = new StockfishService();
    posted = [];
    listener = vi.fn().mockName('listener');
    service.setListener(listener);
    (service as unknown as { engine: Pick<Worker, 'postMessage'> }).engine = {
      postMessage: (message: string) => posted.push(message),
    };
  });

  it('should score only the requested moves without notifying the listener', async () => {
    const result = service.evaluateMoves(blackToMoveFen, ['e7e5', 'c7c5'], 12);
    receive('readyok');

    expect(posted).toContain('setoption name MultiPV value 2');
    expect(posted).toContain('go depth 12 searchmoves e7e5 c7c5');

    receive('info depth 12 multipv 1 score cp 20 pv c7c5 g1f3');
    receive('info depth 12 multipv 2 score mate 3 pv e7e5 d1h5');
    receive('bestmove c7c5');

    const lines = await result;
    expect(listener).not.toHaveBeenCalled();
    expect(lines?.map((line) => line.pv[0])).toEqual(['c7c5', 'e7e5']);
    expect(lines?.map((line) => line.score)).toEqual([
      { type: 'cp', value: -20 },
      { type: 'mate', value: -3 },
    ]);
  });

  it('should resolve a probe with null when a regular analysis supersedes it', async () => {
    const result = service.evaluateMoves(blackToMoveFen, ['e7e5'], 12);
    service.analyze(blackToMoveFen, { depth: 10, multiPv: 1, skillLevel: 20 });

    expect(await result).toBeNull();
  });

  it('drains a stopped batch before starting an interactive search', async () => {
    const progress = vi.fn();
    const batch = service.analyzeSequence([blackToMoveFen,blackToMoveFen], {depth:12,multiPv:1},progress,new AbortController().signal);
    receive('readyok');
    service.analyze(blackToMoveFen,{depth:16,multiPv:1,skillLevel:20});
    receive('readyok');
    expect(posted).not.toContain('go depth 16');
    receive('bestmove e7e5');
    expect(posted).toContain('go depth 16');
    expect(await batch).toBe(false);
    expect(progress).not.toHaveBeenCalled();
    expect(await service.evaluateMoves(blackToMoveFen,['e7e5'],10)).toBeNull();
  });

  it('uses the strength-limited bestmove even when it differs from the principal variation', async () => {
    const best = service.findBestMove(blackToMoveFen,{skillLevel:8,moveTimeMs:350});
    receive('readyok');
    expect(posted).toContain('setoption name UCI_Elo value 1500');
    receive('info depth 10 score cp 35 pv c7c5');
    receive('bestmove e7e5');
    expect(await best).toBe('e7e5');
  });

  it('applies explicit UCI_Elo for ratings >= 1320 and disables UCI_LimitStrength below 1320', async () => {
    const strong = service.findBestMove(blackToMoveFen, { skillLevel: 20, elo: 2450, moveTimeMs: 800 });
    receive('readyok');
    expect(posted).toContain('setoption name UCI_LimitStrength value true');
    expect(posted).toContain('setoption name UCI_Elo value 2450');
    receive('bestmove c7c5');
    expect(await strong).toBe('c7c5');

    posted.length = 0;
    const beginner = service.findBestMove(blackToMoveFen, { skillLevel: 0, elo: 800, depth: 2, moveTimeMs: 80 });
    receive('readyok');
    expect(posted).toContain('setoption name UCI_LimitStrength value false');
    expect(posted).toContain('setoption name Skill Level value 0');
    expect(posted).toContain('go depth 2 movetime 80');
    receive('bestmove e7e5');
    expect(await beginner).toBe('e7e5');
  });

  it('aborts a pending batch without starting another position', async () => {
    const controller = new AbortController();
    const progress = vi.fn();
    const batch = service.analyzeSequence([blackToMoveFen,blackToMoveFen],{depth:12,multiPv:1},progress,controller.signal);
    controller.abort(); receive('readyok');
    expect(await batch).toBe(false);
    expect(posted.some(message => message.startsWith('go '))).toBe(false);
  });

  it('should resolve a running probe with null when stopped', async () => {
    const result = service.evaluateMoves(blackToMoveFen, ['e7e5'], 12);
    receive('readyok');
    service.stop();

    expect(await result).toBeNull();
  });
});
