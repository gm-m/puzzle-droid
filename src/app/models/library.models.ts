export type LibraryMode = 'view' | 'puzzle';

export interface PositionBookmark {
  id: string;
  title: string;
  note: string;
  fen: string;
  createdAt: number;
  dueAt?: number;
  intervalDays?: number;
  srs?: { ease: number; streak: number };
}

export type PuzzlePlayerColor = 'auto' | 'white' | 'black';

export interface PgnLibraryPosition {
  id: string;
  ply: number;
  moveNumber: number;
  turn: 'white' | 'black';
  san: string;
  label: string;
  fen: string;
  comment?: string;
}

export interface PgnLibraryGame {
  id: string;
  headers?: Readonly<Record<string, string>>;
  event?: string;
  white?: string;
  black?: string;
  result?: string;
  initialFen: string;
  /** Mainline length estimated from the movetext (available without parsing the moves). */
  plyCount?: number;
  /** Full mainline in UCI; the history at position `p` is `uciMoves.slice(0, p.ply)`. */
  uciMoves: string[];
  positions: PgnLibraryPosition[];
}

export interface PuzzleBatchConfig {
  enabled: boolean;
  startIndex: number; // 0-based
  endIndex: number;   // 0-based
  loopBatch: boolean;
  shuffleOnMistakeOrBack: boolean;
}

export interface PgnLibraryItem {
  id: string;
  name: string;
  pgn: string;
  mode: LibraryMode;
  woodpeckerInitialTargetDays?: number;
  createdAt?: number;
  games: PgnLibraryGame[];
  event?: string;
  white?: string;
  black?: string;
  result?: string;
}

