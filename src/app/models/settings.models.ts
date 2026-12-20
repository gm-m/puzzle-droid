export type AppLanguage = 'it' | 'en';

export interface AppSettings {
  language: AppLanguage;
  boardTheme: 'brown' | 'green' | 'blue' | 'grey';
  pieceSet: 'cburnett' | 'merida' | 'alpha' | 'kosal';
  is3d: boolean;
  darkMode: boolean;
  showCoordinates: boolean;
  highlightLastMove: boolean;
  /** Promote straight to a queen in analysis; puzzles always ask, so underpromotions stay solvable. */
  autoQueen: boolean;
  /** In puzzles, ask Stockfish whether a move different from the solution is just as good. */
  puzzleEngineCheck: boolean;
  /** Play synthesized board and training sound effects. */
  soundEnabled: boolean;
  /** Show color-coded Multi-PV candidate arrows during engine analysis. */
  multiPvArrows: boolean;
  /** Allow manual arrow and circle drawing on the chessboard. */
  manualDrawing: boolean;
}

export const DEFAULT_SETTINGS: AppSettings = {
  language: 'it',
  boardTheme: 'brown',
  pieceSet: 'cburnett',
  is3d: false,
  darkMode: false,
  showCoordinates: true,
  highlightLastMove: true,
  autoQueen: false,
  puzzleEngineCheck: false,
  soundEnabled: true,
  multiPvArrows: true,
  manualDrawing: true,
};
