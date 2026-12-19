import { Chess } from 'chess.js';
import type { Key } from 'chessground/types';
import { parsePgnComment, type BoardShape } from './pgn-annotations';
import type { PgnMoveNode } from './pgn-tree-parser';

const NAG_SYMBOLS: Record<number, string> = {
  1: '!',
  2: '?',
  3: '!!',
  4: '??',
  5: '!?',
  6: '?!',
  10: '=',
  13: '∞',
  14: '⩲',
  15: '⩱',
  16: '±',
  17: '∓',
  18: '+-',
  19: '-+',
};

const MISTAKE_NAGS = new Set([2, 4, 6]);

export interface StudyAuthorMistake {
  nodeId: string;
  san: string;
  nagSymbol: string;
  commentText: string;
  shapes: BoardShape[];
  linePreview: string;
}

export interface StudyVariationChip {
  nodeId: string;
  label: string;
  preview: string;
  nagSymbol: string;
  hasComment: boolean;
}

export interface StudyVariationFrame {
  fen: string;
  san: string;
  moveLabel: string;
  lastMove: [Key, Key] | null;
  commentText: string;
  shapes: BoardShape[];
  nagSymbol: string;
}

export interface StudyVariationPreview {
  nodeId: string;
  title: string;
  frames: StudyVariationFrame[];
  stepIndex: number;
}

export type CommentToken =
  | { kind: 'text'; text: string }
  | { kind: 'ref'; text: string; shapes: BoardShape[] };

export function nagToSymbol(nag: number): string {
  return NAG_SYMBOLS[nag] ?? '';
}

export function formatNags(nags?: number[]): string {
  if (!nags || nags.length === 0) return '';
  return nags.map((n) => nagToSymbol(n)).filter(Boolean).join('');
}

export function isMistakeNag(nags?: number[]): boolean {
  return Boolean(nags?.some((n) => MISTAKE_NAGS.has(n)));
}

export function formatPlyPrefix(ply: number): string {
  const num = Math.ceil(ply / 2);
  return ply % 2 === 1 ? `${num}.` : `${num}…`;
}

export function formatVariationLinePreview(start: PgnMoveNode, maxMoves = 4): string {
  const parts: string[] = [`${formatPlyPrefix(start.ply)} ${start.san}${formatNags(start.nags)}`];
  let node = start.children[0];
  for (let steps = 1; node && steps < maxMoves; steps += 1) {
    const prefix = node.ply % 2 === 1 ? `${Math.ceil(node.ply / 2)}. ` : '';
    parts.push(`${prefix}${node.san}${formatNags(node.nags)}`);
    node = node.children[0];
  }
  if (node) parts.push('…');
  return parts.join(' ');
}

export function findAuthorMistakeVariation(parentNode: PgnMoveNode | undefined, playedUci: string): StudyAuthorMistake | null {
  if (!parentNode || parentNode.children.length <= 1) return null;
  const match = parentNode.children.slice(1).find((child) => child.uci === playedUci);
  if (!match) return null;

  const directParsed = parsePgnComment(match.comment);
  let commentText = directParsed.text;
  let shapes = directParsed.shapes;

  if (!commentText && match.children[0]?.comment) {
    const childParsed = parsePgnComment(match.children[0].comment);
    commentText = childParsed.text;
    if (shapes.length === 0) shapes = childParsed.shapes;
  }

  const nagSymbol = formatNags(match.nags);
  const linePreview = formatVariationLinePreview(match, 5);

  if (!commentText && !isMistakeNag(match.nags) && match.children.length === 0) {
    return null;
  }

  return {
    nodeId: match.id,
    san: match.san,
    nagSymbol,
    commentText,
    shapes,
    linePreview,
  };
}

export function collectStudyVariationChips(mainline: PgnMoveNode[], cursor: number): StudyVariationChip[] {
  if (cursor <= 0 || cursor >= mainline.length) return [];
  const parent = mainline[cursor - 1];
  const played = mainline[cursor];
  if (!parent || parent.children.length <= 1) return [];

  return parent.children
    .filter((child) => child.id !== played.id)
    .map((child) => {
      const nagSymbol = formatNags(child.nags);
      return {
        nodeId: child.id,
        label: `${formatPlyPrefix(child.ply)} ${child.san}${nagSymbol}`,
        preview: formatVariationLinePreview(child, 3),
        nagSymbol,
        hasComment: Boolean(parsePgnComment(child.comment).text || parsePgnComment(child.children[0]?.comment).text),
      };
    });
}

function findNodeById(root: PgnMoveNode, id: string): PgnMoveNode | null {
  if (root.id === id) return root;
  for (const child of root.children) {
    const found = findNodeById(child, id);
    if (found) return found;
  }
  return null;
}

export function buildVariationPreview(root: PgnMoveNode, startNodeId: string, maxPlies = 10): StudyVariationPreview | null {
  const start = findNodeById(root, startNodeId);
  if (!start || start.ply === 0) return null;

  const frames: StudyVariationFrame[] = [];
  let node: PgnMoveNode | undefined = start;
  while (node && frames.length < maxPlies) {
    const parsed = parsePgnComment(node.comment);
    const nagSymbol = formatNags(node.nags);
    const lastMove: [Key, Key] | null =
      node.uci.length >= 4 ? [node.uci.slice(0, 2) as Key, node.uci.slice(2, 4) as Key] : null;
    frames.push({
      fen: node.fen,
      san: node.san,
      moveLabel: `${formatPlyPrefix(node.ply)} ${node.san}${nagSymbol}`,
      lastMove,
      commentText: parsed.text,
      shapes: parsed.shapes,
      nagSymbol,
    });
    node = node.children[0];
  }

  return {
    nodeId: start.id,
    title: formatVariationLinePreview(start, 4),
    frames,
    stepIndex: 0,
  };
}

// Matches:
// 1. Square paths like a6-c6-c8-a8 (2+ squares joined by - or –)
// 2. Castling (O-O-O, O-O) with optional check/mate/NAG
// 3. Piece SAN moves (Kd5?, Qb7#, Raxd1+, Nf3!)
// 4. Pawn captures / promotions / checks (fxg6, a8=Q, e2+, exd5)
// 5. Standalone squares (e5, c2, h8)
const REFERENCE_RE =
  /(?<![A-Za-z0-9])(?:([a-h][1-8](?:[-–][a-h][1-8])+)|(O-O-O|O-O)(?:[+#])?(?:[!?]{1,2})?|([KQRBN][a-h]?[1-8]?x?[a-h][1-8](?:=[QRBN])?[+#]?[!?]{0,2})|([a-h]x[a-h][1-8](?:=[QRBN])?[+#]?[!?]{0,2}|[a-h][1-8]=[QRBN][+#]?[!?]{0,2}|[a-h][1-8][+#][!?]{0,2})|([a-h][1-8]))(?![A-Za-z0-9=])/g;

function flipFenTurn(fen: string): string | null {
  const parts = fen.trim().split(/\s+/);
  if (parts.length < 4) return null;
  parts[1] = parts[1] === 'w' ? 'b' : 'w';
  parts[3] = '-';
  return parts.join(' ');
}

function resolveSanToShapes(rawSan: string, fen: string): BoardShape[] {
  const cleanSan = rawSan.replace(/[!?]+$/, '');
  const tryFens = [fen];
  const flipped = flipFenTurn(fen);
  if (flipped) tryFens.push(flipped);

  for (const candidateFen of tryFens) {
    try {
      const probe = new Chess(candidateFen);
      const played = probe.move(cleanSan);
      if (played) {
        return [{ orig: played.from as Key, dest: played.to as Key, brush: 'blue' }];
      }
    } catch {
      // Try next candidate or fallback to destination square.
    }
  }

  const destMatch = cleanSan.match(/([a-h][1-8])(?:=[QRBN])?[+#]?$/);
  if (destMatch) {
    return [{ orig: destMatch[1] as Key, brush: 'blue' }];
  }
  return [];
}

function resolvePathToShapes(rawPath: string): BoardShape[] {
  const squares = rawPath.split(/[-–]/).filter((sq): sq is Key => /^[a-h][1-8]$/.test(sq));
  const shapes: BoardShape[] = [];
  for (let i = 0; i < squares.length; i += 1) {
    shapes.push({ orig: squares[i], brush: 'yellow' });
    if (i < squares.length - 1) {
      shapes.push({ orig: squares[i], dest: squares[i + 1], brush: 'yellow' });
    }
  }
  return shapes;
}

export function tokenizeCommentReferences(text: string, fen: string): CommentToken[] {
  if (!text) return [];
  const tokens: CommentToken[] = [];
  let lastIndex = 0;
  REFERENCE_RE.lastIndex = 0;

  let match: RegExpExecArray | null;
  while ((match = REFERENCE_RE.exec(text)) !== null) {
    const start = match.index;
    const raw = match[0];
    if (start > lastIndex) {
      tokens.push({ kind: 'text', text: text.slice(lastIndex, start) });
    }

    let shapes: BoardShape[] = [];
    if (match[1]) {
      shapes = resolvePathToShapes(match[1]);
    } else if (match[2] || match[3] || match[4]) {
      shapes = resolveSanToShapes(raw, fen);
    } else if (match[5]) {
      shapes = [{ orig: match[5] as Key, brush: 'yellow' }];
    }

    if (shapes.length > 0) {
      tokens.push({ kind: 'ref', text: raw, shapes });
    } else {
      tokens.push({ kind: 'text', text: raw });
    }
    lastIndex = start + raw.length;
  }

  if (lastIndex < text.length) {
    tokens.push({ kind: 'text', text: text.slice(lastIndex) });
  }

  return tokens;
}
