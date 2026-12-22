import { Injectable } from '@angular/core';
import type { EngineLine, StockfishEvent } from '../models/engine.models';

const STOCKFISH_WORKER_PATH = 'stockfish/stockfish-17.1-lite-single-03e3232.js';

interface AnalyzeOptions {
  depth: number;
  multiPv: number;
  skillLevel: number;
}

interface PendingAnalyze {
  fen: string;
  depth: number;
  multiPv: number;
  skillLevel: number;
  elo?: number;
  searchMoves?: string[];
  moveTimeMs?: number;
  priority?: number;
  onBestMove?: (uci: string) => void;
  /** Set for one-shot probes: their result goes here instead of the listener. */
  resolve?: (lines: EngineLine[] | null) => void;
}

@Injectable({
  providedIn: 'root',
})
export class StockfishService {
  private engine?: Worker;
  private priority = 0;
  private batchOwner?: AbortSignal;
  private draining = false;
  private onBestMove?: (uci: string) => void;
  private listener?: (event: StockfishEvent) => void;
  private readonly lines = new Map<number, EngineLine>();
  private whitePerspectiveFactor = 1;
  private pendingAnalyze: PendingAnalyze | null = null;
  private isSearchRunning = false;
  private activeProbe: ((lines: EngineLine[] | null) => void) | null = null;

  setListener(listener: (event: StockfishEvent) => void): void {
    this.listener = listener;
  }

  init(): void {
    if (this.engine) {
      return;
    }

    try {
      this.engine = new Worker(this.resolveWorkerUrl());
    } catch {
      this.listener?.({ type: 'error', message: 'Engine non disponibile' });
      return;
    }

    this.engine.onmessage = (event) => {
      const rawMessage = typeof event.data === 'string' ? event.data : String(event.data ?? '');
      this.handleEngineMessage(rawMessage);
    };

    this.engine.onerror = () => {
      this.destroy();
      this.listener?.({ type: 'error', message: 'Engine non disponibile' });
    };
    this.engine.postMessage('uci');
    this.engine.postMessage('isready');
  }

  analyze(fen: string, options: AnalyzeOptions): boolean {
    if (!this.engine) {
      this.listener?.({ type: 'error', message: 'Engine non disponibile' });
      return false;
    }

    const depth = this.clamp(options.depth, 1, 30);
    const multiPv = this.clamp(options.multiPv, 1, 5);
    const skillLevel = this.clamp(options.skillLevel, 0, 20);
    this.schedule({ fen, depth, multiPv, skillLevel, priority: 3 });
    this.listener?.({ type: 'line', lines: [] });
    return true;
  }

  /**
   * Scores the given UCI moves from `fen` (white's perspective, like the listener lines) without
   * notifying the listener. Resolves `null` if the engine is missing or the search is superseded.
   */
  evaluateMoves(fen: string, moves: string[], depth: number): Promise<EngineLine[] | null> {
    if (!this.engine || moves.length === 0) {
      return Promise.resolve(null);
    }

    return this.probe({ fen, searchMoves: moves, depth, skillLevel: 20, multiPv: moves.length });
  }

  evaluatePosition(fen: string, depth: number): Promise<EngineLine | null> {
    return this.probe({ fen, depth, skillLevel: 20, multiPv: 1 }).then(lines => lines?.[0] ?? null);
  }

  evaluatePositionMultiPv(fen: string, depth: number, multiPv = 2): Promise<EngineLine[] | null> {
    return this.probe({ fen, depth, skillLevel: 20, multiPv: this.clamp(multiPv, 1, 5) });
  }

  async findBestMove(fen: string, options: { skillLevel: number; elo?: number; depth?: number; moveTimeMs?: number }): Promise<string | null> {
    let move: string | null = null;
    await this.probe({ fen, depth: options.depth ?? 30, multiPv: 1, skillLevel: options.skillLevel, elo: options.elo,
      moveTimeMs: options.moveTimeMs, onBestMove: uci => { move = /^[a-h][1-8][a-h][1-8][qrbn]?$/.test(uci) ? uci : null; } });
    return move;
  }

  async analyzeSequence(fens: string[], options: { depth: number; multiPv: number },
    onProgress: (lines: EngineLine[], index: number) => void, signal: AbortSignal): Promise<boolean> {
    this.batchOwner = signal;
    const abort = () => { if (this.priority === 1 && this.batchOwner === signal) this.stop(); };
    signal.addEventListener('abort', abort);
    try {
      for (const [index, fen] of fens.entries()) {
        if (signal.aborted || this.batchOwner !== signal) return false;
        const lines = await this.probe({ fen, ...options, skillLevel: 20, priority: 1 });
        if (!lines || signal.aborted) return false;
        onProgress(lines, index);
      }
      return true;
    } finally { signal.removeEventListener('abort', abort); }
  }

  private probe(job: PendingAnalyze): Promise<EngineLine[] | null> {
    if (!this.engine || this.priority > (job.priority ?? 2)) return Promise.resolve(null);
    return new Promise(resolve => this.schedule({ ...job, priority: job.priority ?? 2, resolve }));
  }

  private schedule(job: PendingAnalyze): void {
    this.cancelProbes();
    this.draining ||= this.isSearchRunning;
    this.isSearchRunning = false;
    this.pendingAnalyze = job;
    this.priority = job.priority ?? 2;
    this.lines.clear();
    this.engine!.postMessage('stop');
    this.engine!.postMessage('isready');
  }

  stop(): void {
    this.priority = 0;
    this.draining ||= this.isSearchRunning;
    this.cancelProbes();
    this.pendingAnalyze = null;
    this.isSearchRunning = false;
    this.engine?.postMessage('stop');
    this.lines.clear();
    this.listener?.({ type: 'line', lines: [] });
  }

  destroy(): void {
    this.priority = 0;
    this.draining = false;
    this.cancelProbes();
    this.pendingAnalyze = null;
    this.isSearchRunning = false;
    this.engine?.postMessage('stop');
    this.engine?.terminate();
    this.engine = undefined;
    this.listener = undefined;
    this.lines.clear();
  }

  private handleEngineMessage(message: string): void {
    if (message.startsWith('readyok')) {
      if (!this.draining) this.startPendingAnalyze();
      return;
    }

    if (message.startsWith('bestmove')) {
      if (this.draining) {
        this.draining = false;
        this.startPendingAnalyze();
        return;
      }
      if (!this.isSearchRunning) {
        return;
      }

      this.isSearchRunning = false;
      this.priority = 0;
      if (this.activeProbe) {
        this.onBestMove?.(message.split(' ')[1]);
        const resolve = this.activeProbe;
        this.activeProbe = null;
        resolve(this.sortedLines());
        return;
      }

      const bestMove = message.split(' ')[1] ?? '-';
      this.listener?.({ type: 'bestmove', bestMove });
      return;
    }

    if (!message.startsWith('info')) {
      return;
    }

    if (!this.isSearchRunning) {
      return;
    }

    const line = this.parseLine(message);
    if (!line) {
      return;
    }

    this.lines.set(line.multipv, line);
    if (!this.activeProbe) {
      this.listener?.({ type: 'line', lines: this.sortedLines() });
    }
  }

  private sortedLines(): EngineLine[] {
    return [...this.lines.values()].sort((a, b) => a.multipv - b.multipv);
  }

  private cancelProbes(): void {
    this.pendingAnalyze?.resolve?.(null);
    this.activeProbe?.(null);
    this.activeProbe = null;
  }

  private startPendingAnalyze(): void {
    if (!this.engine || !this.pendingAnalyze) {
      return;
    }

    const { fen, depth, multiPv, skillLevel, elo, searchMoves, resolve, moveTimeMs, onBestMove } = this.pendingAnalyze;
    this.pendingAnalyze = null;
    this.whitePerspectiveFactor = this.getWhitePerspectiveFactor(fen);
    this.activeProbe = resolve ?? null;
    this.onBestMove = onBestMove;
    this.isSearchRunning = true;

    // LimitStrength overrides Skill Level. Stockfish UCI_Elo supports 1320–3190.
    const legacyElo = moveTimeMs && skillLevel === 8 ? 1500 : moveTimeMs && skillLevel === 15 ? 2000 : null;
    const resolvedElo = elo !== undefined ? (elo >= 1320 ? this.clamp(elo, 1320, 3190) : null) : legacyElo;
    this.engine.postMessage('setoption name UCI_LimitStrength value ' + (resolvedElo !== null));
    if (resolvedElo !== null) this.engine.postMessage('setoption name UCI_Elo value ' + resolvedElo);
    this.engine.postMessage(`setoption name MultiPV value ${this.clamp(multiPv, 1, 5)}`);
    this.engine.postMessage(`setoption name Skill Level value ${this.clamp(skillLevel, 0, 20)}`);
    this.engine.postMessage(`position fen ${fen}`);
    this.engine.postMessage(`go depth ${this.clamp(depth, 1, 30)}${moveTimeMs ? ` movetime ${this.clamp(moveTimeMs, 1, 60000)}` : ''}${searchMoves?.length ? ` searchmoves ${searchMoves.join(' ')}` : ''}`);
  }

  private parseLine(message: string): EngineLine | null {
    const depthMatch = message.match(/\bdepth (\d+)/);
    const multipvMatch = message.match(/\bmultipv (\d+)/);
    const cpMatch = message.match(/\bscore cp (-?\d+)/);
    const mateMatch = message.match(/\bscore mate (-?\d+)/);
    const pvMatch = message.match(/\spv (.+)$/);

    if (!depthMatch || !pvMatch || (!cpMatch && !mateMatch)) {
      return null;
    }

    const depth = Number(depthMatch[1]);
    const multipv = Number(multipvMatch?.[1] ?? 1);
    const pv = pvMatch[1].trim().split(/\s+/);

    if (cpMatch) {
      return {
        multipv,
        depth,
        score: {
          type: 'cp',
          value: Number(cpMatch[1]) * this.whitePerspectiveFactor,
        },
        pv,
      };
    }

    return {
      multipv,
      depth,
      score: {
        type: 'mate',
        value: Number(mateMatch![1]) * this.whitePerspectiveFactor,
      },
      pv,
    };
  }

  private getWhitePerspectiveFactor(fen: string): number {
    const sideToMove = fen.trim().split(/\s+/)[1];
    return sideToMove === 'b' ? -1 : 1;
  }

  private clamp(value: number, min: number, max: number): number {
    return Math.max(min, Math.min(max, Math.trunc(value)));
  }

  private resolveWorkerUrl(): string {
    if (typeof document === 'undefined') {
      return STOCKFISH_WORKER_PATH;
    }

    return new URL(STOCKFISH_WORKER_PATH, document.baseURI).toString();
  }
}
