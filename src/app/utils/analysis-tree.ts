import { Chess } from 'chess.js';
import { STARTING_FEN } from './pgn-parser';
import { parsePgnTree, type PgnMoveNode } from './pgn-tree-parser';

export interface AnalysisVariationChoice {
  id: string;
  ply: number;
  label: string;
  preview: string;
  isMainline: boolean;
}

let dynamicNodeCounter = 1;

function nextNodeId(): string {
  return `v-${dynamicNodeCounter++}`;
}

export function createAnalysisTree(initialFen: string, uciHistory: string[] = []): PgnMoveNode {
  const chess = new Chess();
  try {
    if (initialFen && initialFen !== STARTING_FEN) chess.load(initialFen);
  } catch {
    chess.reset();
  }
  const root: PgnMoveNode = { id: '0', ply: 0, san: '', uci: '', fen: chess.fen(), children: [] };
  let current = root;
  for (const uci of uciHistory) {
    const from = uci.slice(0, 2);
    const to = uci.slice(2, 4);
    const promotion = uci.length > 4 ? uci[4] : undefined;
    try {
      const move = chess.move({ from, to, promotion });
      if (!move) break;
      const child: PgnMoveNode = {
        id: nextNodeId(),
        ply: current.ply + 1,
        san: move.san,
        uci: move.lan,
        fen: chess.fen(),
        children: [],
      };
      current.children.push(child);
      current = child;
    } catch {
      break;
    }
  }
  return root;
}

export function parseAnalysisTree(pgn: string): PgnMoveNode | null {
  try {
    return parsePgnTree(pgn);
  } catch {
    return null;
  }
}

export function pathToNode(root: PgnMoveNode, targetId: string): PgnMoveNode[] {
  if (root.id === targetId) return [root];
  for (const child of root.children) {
    const sub = pathToNode(child, targetId);
    if (sub.length > 0) return [root, ...sub];
  }
  return [];
}

export function isNodeOnMainline(root: PgnMoveNode, targetId: string): boolean {
  let cursor: PgnMoveNode | undefined = root;
  while (cursor) {
    if (cursor.id === targetId) return true;
    cursor = cursor.children[0];
  }
  return false;
}

export function activeLineForNode(root: PgnMoveNode, targetId: string): PgnMoveNode[] {
  const prefix = pathToNode(root, targetId);
  const line = prefix.length > 0 ? [...prefix] : [root];
  let tail = line[line.length - 1];
  while (tail.children.length > 0) {
    tail = tail.children[0];
    line.push(tail);
  }
  return line;
}

export function appendOrSelectMove(
  root: PgnMoveNode,
  parentId: string,
  move: { san: string; uci: string; fen: string },
): PgnMoveNode {
  const path = pathToNode(root, parentId);
  const parent = path[path.length - 1] ?? root;
  const existing = parent.children.find((child) => child.uci === move.uci);
  if (existing) return existing;
  const created: PgnMoveNode = {
    id: nextNodeId(),
    ply: parent.ply + 1,
    san: move.san,
    uci: move.uci,
    fen: move.fen,
    children: [],
  };
  parent.children.push(created);
  return created;
}

function formatPlyPrefix(ply: number): string {
  const num = Math.ceil(ply / 2);
  return ply % 2 === 1 ? `${num}.` : `${num}…`;
}

function variationPreview(start: PgnMoveNode): string {
  const parts: string[] = [`${formatPlyPrefix(start.ply)} ${start.san}`];
  let node = start.children[0];
  for (let steps = 0; node && steps < 2; steps++) {
    parts.push(node.ply % 2 === 1 ? `${Math.ceil(node.ply / 2)}. ${node.san}` : node.san);
    node = node.children[0];
  }
  if (node) parts.push('…');
  return parts.join(' ');
}

export function variationsAlongLine(activeLine: PgnMoveNode[]): Record<number, AnalysisVariationChoice[]> {
  const result: Record<number, AnalysisVariationChoice[]> = {};
  for (let i = 1; i < activeLine.length; i++) {
    const parent = activeLine[i - 1];
    const activeChild = activeLine[i];
    if (parent.children.length <= 1) continue;
    const alternatives = parent.children
      .filter((child) => child.id !== activeChild.id)
      .map((child) => ({
        id: child.id,
        ply: child.ply,
        label: `${formatPlyPrefix(child.ply)} ${child.san}`,
        preview: variationPreview(child),
        isMainline: child === parent.children[0],
      }));
    if (alternatives.length > 0) {
      result[i - 1] = alternatives;
    }
  }
  return result;
}

function serializeLine(node: PgnMoveNode, forceBlackNumber: boolean): string {
  const tokens: string[] = [];
  let cursor: PgnMoveNode | undefined = node;
  let needNumber = forceBlackNumber;

  while (cursor && cursor.children.length > 0) {
    const children: PgnMoveNode[] = cursor.children;
    const main = children[0];
    const sidelines = children.slice(1);
    const moveNum = Math.ceil(main.ply / 2);
    if (main.ply % 2 === 1) {
      tokens.push(`${moveNum}. ${main.san}`);
    } else if (needNumber) {
      tokens.push(`${moveNum}... ${main.san}`);
    } else {
      tokens.push(main.san);
    }
    needNumber = false;

    if (main.comment) {
      tokens.push(`{${main.comment}}`);
      needNumber = true;
    }

    for (const side of sidelines) {
      const sideNum = Math.ceil(side.ply / 2);
      const sideHead = side.ply % 2 === 1 ? `${sideNum}. ${side.san}` : `${sideNum}... ${side.san}`;
      const sideComment = side.comment ? ` {${side.comment}}` : '';
      const sideTail = serializeLine(side, side.ply % 2 === 0);
      tokens.push(`(${[sideHead + sideComment, sideTail].filter(Boolean).join(' ')})`);
      needNumber = true;
    }

    cursor = main;
  }

  return tokens.join(' ');
}

export function treeToPgn(root: PgnMoveNode, initialFen: string): string {
  const headers: string[] = [];
  if (initialFen && initialFen !== STARTING_FEN) {
    headers.push('[SetUp "1"]', `[FEN "${initialFen}"]`);
  }
  const leadingComment = root.comment ? `{${root.comment}} ` : '';
  const body = (leadingComment + serializeLine(root, false)).trim();
  return headers.length > 0 ? `${headers.join('\n')}\n\n${body || '*'}` : body;
}
