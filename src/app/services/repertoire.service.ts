import { Injectable, inject, signal } from '@angular/core';
import type { RepertoireNodeProgress } from '../models/repertoire.models';
import type { PgnLibraryItem } from '../models/library.models';
import { normalizedFen, parsePgnTree, treePositions, type PgnMoveNode } from '../utils/pgn-tree-parser';
import { pgnParser } from '../utils/pgn-parser';
import { LibraryStorageService } from './library-storage.service';

export interface Chapter { title: string; root: PgnMoveNode; positions: PgnMoveNode[] }
export type DrillMode = 'learn' | 'review';

@Injectable()
export class RepertoireService {
  private db = inject(LibraryStorageService);
  private itemId = '';
  private readonly alternatives = new Map<string, Map<string, PgnMoveNode>>();
  readonly progress = signal(new Map<string,RepertoireNodeProgress>());
  async load(item: PgnLibraryItem): Promise<Chapter[]> {
    this.itemId = item.id;
    const rows = await this.db.records<RepertoireNodeProgress>('repertoire-progress');
    this.progress.set(new Map(rows.filter(r => r.nodeKey.startsWith(item.id + ':')).map(r => [r.nodeKey,r])));
    this.alternatives.clear();
    return pgnParser.splitPgnIntoGames(item.pgn).map((text,index) => {
      const root = parsePgnTree(text);
      const positions = treePositions(root);
      for (const node of positions) {
        const key = normalizedFen(node.fen);
        const moves = this.alternatives.get(key) ?? new Map<string,PgnMoveNode>();
        for (const child of node.children) if (!moves.has(child.uci)) moves.set(child.uci,child);
        this.alternatives.set(key,moves);
      }
      return {title:item.games[index]?.event || 'Capitolo ' + (index+1), root, positions};
    });
  }
  continuation(node: PgnMoveNode, uci: string) {
    return node.children.find(child => child.uci === uci) ?? this.alternatives.get(normalizedFen(node.fen))?.get(uci);
  }
  key(node: PgnMoveNode) { return this.itemId + ':' + normalizedFen(node.fen); }
  stats(node: PgnMoveNode) { return this.progress().get(this.key(node)); }
  eligible(node: PgnMoveNode, mode: DrillMode, color: string) {
    if (!node.children.length || node.fen.split(' ')[1] !== color) return false;
    const stats = this.stats(node);
    return mode === 'learn' ? !stats : !!stats && stats.dueAt <= Date.now();
  }
  candidates(chapter: Chapter, mode: DrillMode, color: string) {
    return chapter.positions.filter(n => this.eligible(n,mode,color)).sort((a,b) => {
      const x = this.stats(a), y = this.stats(b);
      return (x?.dueAt ?? 0)-(y?.dueAt ?? 0) || (y?.wrongCount ?? 0)-(x?.wrongCount ?? 0);
    });
  }
  reply(node: PgnMoveNode, mode: DrillMode, color: string) {
    // Look through every variation for due positions so a main line cannot starve a sideline.
    const rank = (child: PgnMoveNode) => {
      let priority = -Infinity;
      for (const p of treePositions(child)) if (this.eligible(p,mode,color)) {
        const stats = this.stats(p);
        priority = Math.max(priority, stats ? Date.now()-stats.dueAt + stats.wrongCount*86400000 : 1);
      }
      return priority;
    };
    return node.children.map(child => ({child,rank:rank(child)})).sort((a,b) => b.rank-a.rank)[0]?.child;
  }
  async record(node: PgnMoveNode, correct: boolean) {
    const old = this.stats(node), now = Date.now();
    const correctStreak = correct ? (old?.correctStreak ?? 0)+1 : 0;
    const ease = Math.max(1.3, (old?.ease ?? 2.5)+(correct ? 0.1 : -0.2));
    const intervalDays = correctStreak <= 1 ? 1 : correctStreak === 2 ? 6 : Math.round((old?.intervalDays ?? 1)*ease);
    const row: RepertoireNodeProgress = {nodeKey:this.key(node),ease,intervalDays,correctStreak,
      wrongCount:(old?.wrongCount ?? 0)+(correct ? 0 : 1),attempts:(old?.attempts ?? 0)+1,
      dueAt:now+(correct ? intervalDays*86400000 : 900000),lastReviewedAt:now};
    await this.db.saveRecords('repertoire-progress',[row]);
    this.progress.update(rows => new Map(rows).set(row.nodeKey,row));
  }
}
