import { Chess } from 'chess.js';
import { pgnParser } from './pgn-parser';

export interface PgnMoveNode {
  id: string; ply: number; san: string; uci: string; fen: string;
  comment?: string; nags?: number[]; children: PgnMoveNode[];
}

const punctuation: Record<string,number> = {'!':1,'?':2,'!!':3,'??':4,'!?':5,'?!':6};

export function parsePgnTree(pgn: string): PgnMoveNode {
  const chess = new Chess(pgnParser.resolveInitialFen(pgnParser.parsePgnHeaders(pgn)['FEN']));
  const root: PgnMoveNode = {id:'0',ply:0,san:'',uci:'',fen:chess.fen(),children:[]};
  const text = pgn.replace(/^\s*\[[^\r\n]*\]\s*$/gm,'').replace(/^%[^\r\n]*/gm,'');
  const tokens = text.match(/\{[^}]*\}|;[^\r\n]*|[()]|\$\d+|[^\s(){};$]+/g) ?? [];
  const parents = new Map<PgnMoveNode,PgnMoveNode>();
  const resume: PgnMoveNode[] = [];
  let node = root;
  let nextId = 1;
  for (const token of tokens) {
    if (token === '(' || token === ')') {
      if (token === '(') {
        resume.push(node);
        node = parents.get(node) ?? root;
      } else {
        const previous = resume.pop();
        if (!previous) throw Error('Parentesi di variante inattesa.');
        node = previous;
      }
      chess.load(node.fen);
      continue;
    }
    if (token[0] === '{' || token[0] === ';') {
      const comment = token.slice(1, token[0] === '{' ? -1 : undefined).trim();
      node.comment = [node.comment, comment].filter(Boolean).join(' ');
      continue;
    }
    if (token[0] === '$') { (node.nags ??= []).push(Number(token.slice(1))); continue; }
    let san = token.replace(/^\d+\.+/, '').replace(/^\.+/,'');
    if (!san || /^(1-0|0-1|1\/2-1\/2|\*)$/.test(san)) continue;
    const suffix = san.match(/[!?]+$/)?.[0];
    san = san.replace(/[!?]+$/,'');
    if (san) {
      const move = chess.move(san);
      const parent = node;
      let child = parent.children.find(c => c.uci === move.lan);
      if (!child) {
        child = {id:String(nextId++),ply:parent.ply+1,san:move.san,uci:move.lan,fen:chess.fen(),children:[]};
        parent.children.push(child); parents.set(child,parent);
      }
      node = child;
    }
    if (suffix && punctuation[suffix]) (node.nags ??= []).push(punctuation[suffix]);
  }
  if (resume.length) throw Error('Variante PGN non chiusa.');
  return root;
}

export const normalizedFen = (fen: string) => fen.split(/\s+/).slice(0,4).join(' ');

export function treePositions(root: PgnMoveNode): PgnMoveNode[] {
  const all: PgnMoveNode[] = [], stack = [root];
  while (stack.length) {
    const node = stack.pop()!;
    if (node.children.length) { all.push(node); stack.push(...[...node.children].reverse()); }
  }
  return all;
}
