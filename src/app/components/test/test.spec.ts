import { vi, type Mock } from 'vitest';
import { ActivatedRoute, convertToParamMap, type ParamMap, Router } from '@angular/router';
import { provideZonelessChangeDetection } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { BehaviorSubject } from 'rxjs';
import { Chess } from 'chess.js';
import { IDBFactory } from 'fake-indexeddb';

import { ChessWorkspaceComponent } from './test';
import type { LibraryGameSelection } from '../library-panel/library-panel';
import { SettingsService } from '../../services/settings.service';
import { SharedPgnService } from '../../services/shared-pgn.service';
import { StockfishService } from '../../services/stockfish.service';
import { WoodpeckerAnalyticsService } from '../../services/woodpecker-analytics.service';
import { LibraryStorageService } from '../../services/library-storage.service';
import { NormalPuzzleProgressService, NORMAL_PROGRESS_STORAGE_KEY } from '../../services/normal-puzzle-progress.service';
import { ShellLayoutService } from '../../services/shell-layout.service';

describe('ChessWorkspaceComponent', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  let component: ChessWorkspaceComponent;
  let fixture: ComponentFixture<ChessWorkspaceComponent>;
  let routerNavigateSpy: Mock<Router['navigate']>;
  let routerNavigateByUrlSpy: Mock<Router['navigateByUrl']>;
  let setEngineListener: Mock<StockfishService['setListener']>;
  let evaluateMovesSpy: Mock<StockfishService['evaluateMoves']>;
  let evaluatePositionSpy: Mock<StockfishService['evaluatePosition']>;
  let evaluatePositionMultiPvSpy: Mock<StockfishService['evaluatePositionMultiPv']>;
  let recordAttempt: Mock<WoodpeckerAnalyticsService['recordAttempt']>;
  let settingsValue: Record<string, unknown>;

  beforeEach(async () => {
    const routeParamMap$ = new BehaviorSubject<ParamMap>(convertToParamMap({ view: 'analysis' }));
    const routeQueryParamMap$ = new BehaviorSubject<ParamMap>(convertToParamMap({}));

    setEngineListener = vi.fn<StockfishService['setListener']>();
    evaluateMovesSpy = vi.fn<StockfishService['evaluateMoves']>().mockResolvedValue(null);
    evaluatePositionSpy = vi.fn<StockfishService['evaluatePosition']>().mockResolvedValue(null);
    evaluatePositionMultiPvSpy = vi.fn<StockfishService['evaluatePositionMultiPv']>().mockResolvedValue(null);
    const stockfishMock: Pick<StockfishService, 'setListener' | 'init' | 'analyze' | 'stop' | 'destroy' | 'evaluateMoves' | 'evaluatePosition' | 'evaluatePositionMultiPv'> = {
      setListener: setEngineListener,
      init: vi.fn().mockName('init'),
      analyze: vi.fn().mockName('analyze').mockReturnValue(true),
      stop: vi.fn().mockName('stop'),
      destroy: vi.fn().mockName('destroy'),
      evaluateMoves: evaluateMovesSpy,
      evaluatePosition: evaluatePositionSpy,
      evaluatePositionMultiPv: evaluatePositionMultiPvSpy,
    };

    settingsValue = {
      boardTheme: 'brown',
      pieceSet: 'cburnett',
      is3d: false,
      showCoordinates: true,
      highlightLastMove: true,
      darkMode: false,
      autoQueen: false,
      puzzleEngineCheck: false,
    };
    const settingsMock = {
      settings: () => settingsValue,
    };

    recordAttempt = vi.fn<WoodpeckerAnalyticsService['recordAttempt']>();
    const analyticsMock = {
      recordAttempt,
      getDashboardData: vi.fn().mockName('getDashboardData').mockReturnValue(null),
      getAvailablePgns: vi.fn().mockName('getAvailablePgns').mockReturnValue([]),
      getPuzzleStatuses: vi.fn().mockName('getPuzzleStatuses').mockReturnValue([]),
      exportBackupBundle: vi.fn().mockName('exportBackupBundle').mockResolvedValue('{}'),
      importBackupBundle: vi.fn().mockName('importBackupBundle').mockResolvedValue({ ok: true, message: 'ok' }),
    };

    routerNavigateSpy = vi.fn<Router['navigate']>().mockResolvedValue(true);
    routerNavigateByUrlSpy = vi.fn<Router['navigateByUrl']>().mockResolvedValue(true);

    await TestBed.configureTestingModule({
      imports: [ChessWorkspaceComponent],
      providers: [
        provideZonelessChangeDetection(),
        { provide: StockfishService, useValue: stockfishMock },
        { provide: SettingsService, useValue: settingsMock },
        { provide: WoodpeckerAnalyticsService, useValue: analyticsMock },
        {
          provide: Router,
          useValue: {
            navigate: routerNavigateSpy,
            navigateByUrl: routerNavigateByUrlSpy,
            url: '/library?libraryItem=pgn-1',
          } as Partial<Router>,
        },
        {
          provide: ActivatedRoute,
          useValue: {
            paramMap: routeParamMap$.asObservable(),
            queryParamMap: routeQueryParamMap$.asObservable(),
            snapshot: { queryParamMap: convertToParamMap({}) },
          } as Partial<ActivatedRoute>,
        },
      ],
    }).compileComponents();

    vi.spyOn(Storage.prototype, 'getItem').mockReturnValue(null);
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {});
    vi.spyOn(window, 'fetch').mockResolvedValue(new Response(null, { status: 404 }));
    vi.stubGlobal('indexedDB', new IDBFactory());

    fixture = TestBed.createComponent(ChessWorkspaceComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  describe('analysis study tools', () => {
    const fen = 'r4rk1/pp1bnppp/1qn1p3/3pP3/3P4/P2B1N2/1P3PPP/R2Q1RK1 w - - 0 15';
    const threat = { multipv: 1, depth: 10, score: { type: 'cp' as const, value: -100 }, pv: ['b6b2'] };
    let engine: { analyze: Mock; stop: Mock };

    beforeEach(() => {
      engine = TestBed.inject(StockfishService) as unknown as typeof engine;
      component.applyFen(fen);
      settingsValue['multiPvArrows'] = true;
      component.lines.set([{ multipv: 1, depth: 10, score: { type: 'cp', value: 30 }, pv: ['d1d2'] }]);
    });

    it('should show one tool at a time and hide engine arrows only while a tool is active', () => {
      component.toggleCoach();
      expect(component.studyBoardShapes()).toEqual([]);
      component.selectCoachTool('inactive');
      expect(component.studyBoardShapes().map((shape) => shape.orig)).toEqual(['d7']);
      expect(component.studyCoachAnalysis().summary).toContain('Alfiere d7');
      expect(component.multiPvArrows()).toEqual([]);

      component.selectCoachTool('kingZone');
      expect(component.studyCoachAnalysis().summary).toContain('Re nero');
      expect(component.studyCoachAnalysis().summary).not.toContain('Alfiere');

      component.toggleCoach();
      expect(component.studyBoardShapes()).toEqual([]);
      expect(component.coachTool()).toBeNull();
    });

    it('supports pawn structure, king target switching, and eval-guess anti-spoiler mode', async () => {
      component.toggleCoach();
      component.selectCoachTool('structure');
      expect(component.studyCoachAnalysis().summary.length).toBeGreaterThan(0);

      component.selectCoachTool('kingZone');
      expect(component.studyCoachAnalysis().summary).toContain('Re nero');
      component.coachKingTargetOverride.set('white');
      expect(component.studyCoachAnalysis().summary).toContain('Re bianco');

      evaluatePositionMultiPvSpy.mockResolvedValueOnce([
        { multipv: 1, depth: 14, score: { type: 'cp', value: 185 }, pv: ['d1d2'] },
        { multipv: 2, depth: 14, score: { type: 'cp', value: 15 }, pv: ['a1b1'] },
      ]);
      component.toggleEvalGuess(true);
      expect(component.isEvalGuessSpoilersHidden()).toBe(true);
      expect(component.multiPvArrows()).toEqual([]);
      await vi.waitFor(() => expect(component.evalGuessLines().length).toBe(2));
      expect(evaluatePositionMultiPvSpy).toHaveBeenCalled();

      component.onEvalGuessRevealedChange(true);
      expect(component.isEvalGuessSpoilersHidden()).toBe(false);
      expect(component.primaryScore()).toEqual({ type: 'cp', value: 185 });

      component.toggleEvalGuess(false);
      expect(component.evalGuessOpen()).toBe(false);

      component.applyPgn('1. e4 e5 2. Nf3 Nc6 3. Bb5 a6');
      component.startEvalGuessGameSession();
      expect(component.guessEvalGame()?.uciMoves.length).toBe(6);
      component.endGuessEval(2);
      expect(component.guessEvalGame()).toBeNull();
      expect(component.moveCursor()).toBe(2);
    });

    it('should pause a running analysis for the threat, resume it and refresh the threat after a move', async () => {
      evaluatePositionSpy.mockResolvedValue(threat);
      component.toggleCoach();
      component.isAnalyzing.set(true);
      engine.analyze.mockClear();
      component.selectCoachTool('threat');
      expect(engine.stop).toHaveBeenCalled();
      expect(engine.analyze).not.toHaveBeenCalled();
      await vi.waitFor(() => expect(engine.analyze).toHaveBeenCalledTimes(1));
      expect(component.studyThreatShapes()[0]).toMatchObject({ orig: 'b6', dest: 'b2' });

      component.onBoardMove({ from: 'd1', to: 'd2' });
      expect(component.studyThreatShapes()).toEqual([]);
      await vi.waitFor(() => expect(component.studyThreatStatus()).toBe('active'));
      expect(evaluatePositionSpy).toHaveBeenCalledTimes(2);
    });

    it('should not restart the engine when the threat is interrupted by leaving the analysis', async () => {
      let resolveThreat!: (line: null) => void;
      evaluatePositionSpy.mockReturnValue(new Promise((resolve) => { resolveThreat = resolve; }));
      component.toggleCoach();
      component.isAnalyzing.set(true);
      component.selectCoachTool('threat');
      engine.analyze.mockClear();
      (component as unknown as { applyViewState(view: string): void }).applyViewState('library');
      resolveThreat(null);
      await Promise.resolve();
      await Promise.resolve();
      expect(engine.analyze).not.toHaveBeenCalled();
      expect(component.studyThreatStatus()).toBe('idle');
    });
  });

  describe('PGN shared by another app', () => {
    const pgn = '[Event "Live Chess"]\n[Site "Chess.com"]\n[White "Anna"]\n[Black "Bruno"]\n[Result "1-0"]\n[CurrentPosition "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq -"]\n[TimeControl "600"]\n\n1. e4 {[%clk 0:09:58]} 1... e5 {[%clk 0:09:55.1]} 2. Nf3 {[%clk 0:09:50]} 1-0';
    const receive = async (text: string) => {
      await TestBed.inject(SharedPgnService).receive(text);
      TestBed.tick();
    };

    it('should open it from the first move and leave an active puzzle', async () => {
      component.onLibraryGameSelected({
        itemId: 'missing', gameId: 'g1', mode: 'puzzle', initialFen: '3k4/8/3K4/8/8/8/8/R7 w - - 0 1', fullUciHistory: ['a1a8'], positions: [],
      } as unknown as Parameters<typeof component.onLibraryGameSelected>[0]);
      expect(component.isPuzzleMode()).toBe(true);
      await receive(`Guarda la partita!\n${pgn}`);

      expect(routerNavigateSpy).toHaveBeenCalledWith(['/analysis']);
      expect(component.isPuzzleMode()).toBe(false);
      expect(component.moveHistory()).toEqual(['e2e4', 'e7e5', 'g1f3']);
      expect(component.moveCursor()).toBe(0);
      expect(component.toastMessage()).toContain('Anna – Bruno');
      expect(TestBed.inject(SharedPgnService).pending()).toBeNull();
    });

    it('should keep the current game when the shared text is only a link', async () => {
      component.applyPgn(pgn);
      await receive('https://www.chess.com/game/live/123');

      expect(component.moveHistory().length).toBe(3);
      expect(component.toastTone()).toBe('error');
    });

    it('should open the first of several games', async () => {
      await receive(`${pgn}\n\n${pgn.replace('Anna', 'Carla')}`);

      expect(component.toastMessage()).toContain('prima di 2');
      expect(component.moveHistory().length).toBe(3);
    });
  });

  it('should render a single analysis panel instance', () => {
    const panels = fixture.nativeElement.querySelectorAll('app-analysis-panel');

    expect(panels.length).toBe(1);
  });

  it('should show engine moves in SAN from the current position and play the selected variation', () => {
    component.applyFen('r3k2r/8/8/8/8/8/8/R3K2R b KQkq - 0 12');
    const emitEngineEvent = setEngineListener.mock.lastCall![0];
    const firstVariation = ['e8g8', 'e1c1', 'f8f1'];
    emitEngineEvent({
      type: 'line',
      lines: [
        { multipv: 1, depth: 14, score: { type: 'cp', value: -30 }, pv: firstVariation },
        { multipv: 2, depth: 14, score: { type: 'cp', value: 20 }, pv: ['e8c8', 'e1g1'] },
      ],
    });
    emitEngineEvent({ type: 'bestmove', bestMove: firstVariation[0] });
    fixture.detectChanges();

    const panel = fixture.nativeElement as HTMLElement;
    const buttons = Array.from(panel.querySelectorAll<HTMLButtonElement>('.line-button'));
    expect(buttons.map((button) => button.textContent.trim())).toEqual([
      'O-O', 'O-O-O', 'Rf1', 'O-O-O', 'O-O',
    ]);
    expect(panel.querySelector('.engine-overview span:nth-child(2) strong')?.textContent).toBe('O-O');

    buttons[2].click();

    expect(component.moveHistory()).toEqual(firstVariation);
    expect(component.moveHistorySan()).toEqual(['O-O', 'O-O-O', 'Rf1']);
  });

  it('should save a position bookmark with title, note and current fen', async () => {
    component.applyFen('4k3/8/8/8/8/8/8/4K3 w - - 0 1');

    component.savePositionBookmark({
      title: 'Finale semplice',
      note: 'Da rivedere',
    });

    const bookmarks = component.positionBookmarks();
    expect(bookmarks.length).toBe(1);
    expect(bookmarks[0].title).toBe('Finale semplice');
    expect(bookmarks[0].note).toBe('Da rivedere');
    expect(bookmarks[0].fen).toBe('4k3/8/8/8/8/8/8/4K3 w - - 0 1');
    expect(component.fenFeedback()).toBe('Posizione salvata nei segnalibri.');
    await vi.waitFor(async () => expect((await TestBed.inject(LibraryStorageService).records('bookmarks')).length).toBe(1));
  });

  it('should load a bookmark and switch to analysis view', () => {
    component.savePositionBookmark({
      title: 'Posizione test',
      note: 'Nota',
    });
    const bookmarkId = component.positionBookmarks()[0].id;

    component.activeView.set('library');
    component.loadPositionBookmark(bookmarkId);

    expect(component.currentFen()).toBe(component.positionBookmarks()[0].fen);
    expect(component.fenFeedback()).toContain('Segnalibro caricato: Posizione test');
    expect(routerNavigateSpy).toHaveBeenCalledWith(['/', 'analysis']);
  });

  it('should update an existing bookmark title and note', () => {
    component.savePositionBookmark({
      title: 'Vecchio titolo',
      note: 'Vecchia nota',
    });
    const bookmarkId = component.positionBookmarks()[0].id;

    component.updatePositionBookmark({
      id: bookmarkId,
      title: 'Nuovo titolo',
      note: 'Nuova nota',
    });

    const bookmark = component.positionBookmarks()[0];
    expect(bookmark.title).toBe('Nuovo titolo');
    expect(bookmark.note).toBe('Nuova nota');
    expect(component.fenFeedback()).toBe('Segnalibro aggiornato.');
  });

  it('should delete an existing bookmark', () => {
    component.savePositionBookmark({
      title: 'Da cancellare',
      note: 'Nota',
    });
    const bookmarkId = component.positionBookmarks()[0].id;

    component.deletePositionBookmark(bookmarkId);

    expect(component.positionBookmarks().length).toBe(0);
    expect(component.fenFeedback()).toBe('Segnalibro eliminato.');
  });

  it('should copy current fen to clipboard and show success toast', async () => {
    component.applyFen('4k3/8/8/8/8/8/8/4K3 w - - 0 1');
    const writeTextSpy = vi.fn<Clipboard['writeText']>().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { clipboard: { writeText: writeTextSpy } });

    await component.copyCurrentFen();

    expect(writeTextSpy).toHaveBeenCalledWith('4k3/8/8/8/8/8/8/4K3 w - - 0 1');
    expect(component.toastMessage()).toBe('FEN copiata negli appunti.');
    expect(component.toastTone()).toBe('success');
  });

  describe('puzzle player color', () => {
    const startFen = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
    const buildSelection = (overrides: Partial<LibraryGameSelection> = {}): LibraryGameSelection => ({
      itemId: 'pgn-1',
      gameId: 'pgn-1-g1',
      gameTitle: 'Partita 1',
      mode: 'puzzle',
      initialFen: startFen,
      fullUciHistory: ['e2e4', 'e7e5', 'g1f3', 'b8c6'],
      positions: [],
      autoPlayFirstMove: false,
      autoAdvanceOnSuccess: false,
      autoRotateBoardOnTurn: true,
      woodpeckerEnabled: false,
      blindfoldEnabled: false,
      blindfoldObservationSeconds: 2,
      blindfoldShowAfterAutoMove: false,
      ...overrides,
    });

    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    it('saves an interrupted normal puzzle and counts only unassisted solves across track changes', () => {
      vi.mocked(Storage.prototype.getItem).mockRestore();
      vi.mocked(Storage.prototype.setItem).mockRestore();
      localStorage.removeItem(NORMAL_PROGRESS_STORAGE_KEY);
      const progress = TestBed.inject(NormalPuzzleProgressService);
      const selection = buildSelection({ fullUciHistory: ['e2e4', 'e7e5', 'g1f3'] });
      const games = ['first', 'second', 'third'].map(id => ({
        id, initialFen: selection.initialFen, uciMoves: selection.fullUciHistory, positions: [],
      }));
      component.libraryItems.set([{ id: selection.itemId, name: 'Test', pgn: '', mode: 'puzzle', games }]);
      const play = (gameId: string, woodpeckerEnabled = false) =>
        component.onLibraryGameSelected({ ...selection, gameId, woodpeckerEnabled });
      const solve = () => {
        component.onBoardMove({ from: 'e2', to: 'e4' });
        vi.advanceTimersByTime(700);
        component.onBoardMove({ from: 'g1', to: 'f3' });
      };

      play('third');
      component.onBoardMove({ from: 'e2', to: 'e4' });
      vi.advanceTimersByTime(700);
      play('second', true);
      solve();
      expect(progress.get(selection.itemId)?.resumeGameId).toBe('third');
      expect(progress.get(selection.itemId)?.solved.size).toBe(0);

      play('third');
      expect(component.moveCursor()).toBe(0);
      component.onPuzzleHint();
      solve();
      expect(progress.get(selection.itemId)?.solved.size).toBe(0);

      play('third');
      solve();
      expect(progress.get(selection.itemId)?.resumeGameId).toBe('first');
      expect([...progress.get(selection.itemId)!.solved]).toEqual(['third']);
      expect(component.libraryWoodpeckerSessionInfoByItemId()[selection.itemId].solvedCount).toBe(1);
      expect(recordAttempt).toHaveBeenCalledTimes(1);
      localStorage.removeItem(NORMAL_PROGRESS_STORAGE_KEY);
    });

    it('should orient view mode by the starting turn and keep that orientation through moves', () => {
      component.onLibraryGameSelected(buildSelection({
        mode: 'view',
        initialFen: '4k3/8/8/8/8/8/8/4K3 b - - 0 1',
        fullUciHistory: ['e8d8'],
        autoPlayFirstMove: true,
      }));

      expect(component.moveCursor()).toBe(0);
      expect(component.boardOrientation()).toBe('black');

      component.nextMove();

      expect(component.turnColor()).toBe('white');
      expect(component.boardOrientation()).toBe('black');
    });

    it('should preserve the board orientation in view mode when automatic rotation is off', () => {
      component.rotateBoard();
      component.onLibraryGameSelected(buildSelection({ mode: 'view', autoRotateBoardOnTurn: false }));

      expect(component.turnColor()).toBe('white');
      expect(component.boardOrientation()).toBe('black');
    });

    it('should let the user play white by default', () => {
      component.onLibraryGameSelected(buildSelection());
      vi.advanceTimersByTime(1000);

      expect(component.moveCursor()).toBe(0);
      expect(component.turnColor()).toBe('white');
      expect(component.boardOrientation()).toBe('white');
      expect(component.puzzleMessage()).toBe('Puzzle avviato. Fai la prima mossa corretta.');
    });

    it('should record the full Woodpecker attempt across an automatic reply and time the retry separately', () => {
      const selection = buildSelection({ woodpeckerEnabled: true, fullUciHistory: ['e2e4', 'e7e5', 'g1f3'] });
      component.libraryItems.set([{
        id: selection.itemId,
        name: 'Woodpecker',
        pgn: '1. e4 e5 2. Nf3 *',
        mode: 'puzzle',
        games: [{
          id: selection.gameId,
          initialFen: selection.initialFen,
          uciMoves: selection.fullUciHistory,
          positions: [],
        }],
      }]);
      component.onLibraryGameSelected(selection);

      vi.advanceTimersByTime(8000);
      component.onBoardMove({ from: 'e2', to: 'e4' });
      vi.advanceTimersByTime(2700);
      component.onBoardMove({ from: 'd2', to: 'd4' });
      vi.advanceTimersByTime(3000);
      component.onBoardMove({ from: 'g1', to: 'f3' });

      expect(recordAttempt.mock.calls).toEqual([
        [expect.objectContaining({ correct: false, elapsedMs: 10700 })],
        [expect.objectContaining({ correct: true, elapsedMs: 3000 })],
      ]);
    });

    it('should hide navigation in a puzzle and cancel the pending move when closing it', () => {
      const shell = TestBed.inject(ShellLayoutService);
      component.activeView.set('library');
      component.onLibraryGameSelected(buildSelection({ autoPlayFirstMove: true }));
      component.activeView.set('analysis');
      fixture.detectChanges();

      expect(shell.tabBarVisible()).toBe(false);
      expect(component.isPuzzleAutoPlaying()).toBe(true);
      const closeButton: HTMLButtonElement = fixture.nativeElement.querySelector('[aria-label="Chiudi sessione puzzle"]');
      closeButton.click();
      vi.advanceTimersByTime(1000);
      fixture.detectChanges();

      expect(component.isPuzzleMode()).toBe(false);
      expect(component.isPuzzleAutoPlaying()).toBe(false);
      expect(component.moveCursor()).toBe(0);
      expect(shell.tabBarVisible()).toBe(true);
      expect(routerNavigateByUrlSpy).toHaveBeenCalledWith('/library', { replaceUrl: true });
    });

    it('should auto-play white moves when the user chooses black', () => {
      component.onLibraryPuzzlePlayerColorChanged({ gameId: 'pgn-1-g1', color: 'black' });
      component.onLibraryGameSelected(buildSelection());
      vi.advanceTimersByTime(1000);

      expect(component.moveCursor()).toBe(1);
      expect(component.turnColor()).toBe('black');
      expect(component.boardOrientation()).toBe('black');
      expect(component.puzzleMessage()).toBe('Giochi col Nero. Tocca a te.');

      component.onBoardMove({ from: 'e7', to: 'e5' });
      vi.advanceTimersByTime(1000);

      expect(component.moveCursor()).toBe(3);
      expect(component.turnColor()).toBe('black');
      expect(component.puzzleMessage()).toBe('Tocca a te.');
    });

    it('should restart the current puzzle with the new color when changed in game', () => {
      component.onLibraryGameSelected(buildSelection());
      component.onBoardMove({ from: 'e2', to: 'e4' });
      vi.advanceTimersByTime(1000);
      expect(component.moveCursor()).toBe(2);

      component.onPuzzlePlayerColorChanged('black');

      expect(component.currentPuzzlePlayerColor()).toBe('black');
      expect(component.moveCursor()).toBe(0);
      expect(component.boardOrientation()).toBe('black');

      vi.advanceTimersByTime(1000);

      expect(component.moveCursor()).toBe(1);
      expect(component.turnColor()).toBe('black');
      expect(component.puzzlePlayerColorByGameId()).toEqual({ 'pgn-1-g1': 'black' });
    });

    it('should ignore the auto first move option when the user chooses the side to move', () => {
      component.onLibraryPuzzlePlayerColorChanged({ gameId: 'pgn-1-g1', color: 'white' });
      component.onLibraryGameSelected(buildSelection({ autoPlayFirstMove: true, autoRotateBoardOnTurn: false }));
      vi.advanceTimersByTime(1000);

      expect(component.moveCursor()).toBe(0);
      expect(component.boardOrientation()).toBe('white');
    });
  });

  describe('puzzle move validation', () => {
    const buildSelection = (initialFen: string, fullUciHistory: string[]): LibraryGameSelection => ({
      itemId: 'pgn-1',
      gameId: 'pgn-1-g1',
      gameTitle: 'Partita 1',
      mode: 'puzzle',
      initialFen,
      fullUciHistory,
      positions: [],
      autoPlayFirstMove: false,
      autoAdvanceOnSuccess: false,
      autoRotateBoardOnTurn: false,
      woodpeckerEnabled: false,
      blindfoldEnabled: false,
      blindfoldObservationSeconds: 2,
      blindfoldShowAfterAutoMove: false,
    });

    it('should require the promotion piece of the solution', () => {
      component.onLibraryGameSelected(buildSelection('8/4P3/8/8/8/8/k7/4K3 w - - 0 1', ['e7e8n']));

      component.onBoardMove({ from: 'e7', to: 'e8', promotion: 'q' });
      expect(component.moveCursor()).toBe(0);
      expect(component.puzzleMessage()).toBe('Mossa sbagliata, riprova.');

      component.onBoardMove({ from: 'e7', to: 'e8', promotion: 'n' });
      expect(component.moveCursor()).toBe(1);
      expect(component.currentFen()).toContain('4N3');
      expect(component.puzzleMessage()).toBe('Puzzle risolto!');
    });

    it('should accept an alternative checkmate as the solution', () => {
      component.onLibraryGameSelected(buildSelection('6k1/5ppp/8/8/8/8/5PPP/R1R3K1 w - - 0 1', ['a1a8']));

      component.onBoardMove({ from: 'c1', to: 'c8' });

      expect(component.moveHistory()).toEqual(['c1c8']);
      expect(component.moveCursor()).toBe(1);
      expect(component.puzzleMessage()).toBe('Puzzle risolto!');
      expect(component.toastMessage()).toContain('mossa alternativa');
      expect(evaluateMovesSpy).not.toHaveBeenCalled();
    });

    it('should not ask the engine when the check is disabled', () => {
      component.onLibraryGameSelected(buildSelection(new Chess().fen(), ['e2e4', 'e7e5']));

      component.onBoardMove({ from: 'd2', to: 'd4' });

      expect(evaluateMovesSpy).not.toHaveBeenCalled();
      expect(component.puzzleMessage()).toBe('Mossa sbagliata, riprova.');
    });

    it('should not count an engine-equivalent alternative as a mistake', async () => {
      settingsValue['puzzleEngineCheck'] = true;
      evaluateMovesSpy.mockResolvedValue([
        { multipv: 1, depth: 12, score: { type: 'cp', value: 35 }, pv: ['e2e4', 'e7e5'] },
        { multipv: 2, depth: 12, score: { type: 'cp', value: 30 }, pv: ['d2d4', 'd7d5'] },
      ]);
      component.onLibraryGameSelected(buildSelection(new Chess().fen(), ['e2e4', 'e7e5']));

      component.onBoardMove({ from: 'd2', to: 'd4' });
      expect(component.isPuzzleAutoPlaying()).toBe(true);
      await new Promise((resolve) => setTimeout(resolve));

      expect(evaluateMovesSpy).toHaveBeenCalledWith(new Chess().fen(), ['e2e4', 'd2d4'], 12);
      expect(component.isPuzzleAutoPlaying()).toBe(false);
      expect(component.moveCursor()).toBe(0);
      expect(component.batchHasMistake()).toBe(false);
      expect(component.puzzleMessage()).toContain('Buona mossa');
    });

    it('should reject an alternative the engine considers clearly worse', async () => {
      settingsValue['puzzleEngineCheck'] = true;
      evaluateMovesSpy.mockResolvedValue([
        { multipv: 1, depth: 12, score: { type: 'cp', value: 35 }, pv: ['e2e4'] },
        { multipv: 2, depth: 12, score: { type: 'cp', value: -150 }, pv: ['f2f3'] },
      ]);
      component.onLibraryGameSelected(buildSelection(new Chess().fen(), ['e2e4', 'e7e5']));

      component.onBoardMove({ from: 'f2', to: 'f3' });
      await new Promise((resolve) => setTimeout(resolve));

      expect(component.moveCursor()).toBe(0);
      expect(component.batchHasMistake()).toBe(true);
      expect(component.puzzleMessage()).toBe('Mossa sbagliata, riprova.');
    });

    it('should keep study mode disabled by default and hide PGN comments in active puzzles', () => {
      const fen = '8/4k3/8/8/3KP3/8/8/8 w - - 0 1';
      component.onLibraryGameSelected({
        ...buildSelection(fen, ['d4e5', 'e7d7']),
        positions: [
          { id: 'p0', ply: 0, moveNumber: 1, turn: 'white', san: '', label: 'Inizio partita', fen, comment: 'Trova la casa chiave.' },
        ],
      });

      expect(component.isStudyMode()).toBe(false);
      expect(component.showCurrentPgnComment()).toBe(false);
    });

    it('should show leading comment, pause for reading on commented moves with [%cal], and resume on continue', () => {
      const fen0 = '8/4k3/8/8/3KP3/8/8/8 w - - 0 1';
      const fen1 = '8/4k3/8/4K3/4P3/8/8/8 b - - 1 1';
      component.onLibraryGameSelected({
        ...buildSelection(fen0, ['d4e5', 'e7d7']),
        studyModeEnabled: true,
        positions: [
          { id: 'p0', ply: 0, moveNumber: 1, turn: 'white', san: '', label: 'Inizio partita', fen: fen0, comment: 'Osserva opposizione.' },
          {
            id: 'p1',
            ply: 1,
            moveNumber: 1,
            turn: 'white',
            san: 'Ke5',
            label: '1. Ke5',
            fen: fen1,
            comment: 'Prende opposizione diretta. [%cal Ge5e7] [%csl Ge6]',
          },
        ],
      });

      expect(component.isStudyMode()).toBe(true);
      expect(component.showCurrentPgnComment()).toBe(true);
      expect(component.currentPgnCommentText()).toBe('Osserva opposizione.');
      expect(component.studyCommentStage()).toBe('context');

      component.onBoardMove({ from: 'd4', to: 'e5' });

      expect(component.moveCursor()).toBe(1);
      expect(component.studyAwaitingContinue()).toBe(true);
      expect(component.isPuzzleAutoPlaying()).toBe(false);
      expect(component.currentPgnCommentText()).toBe('Prende opposizione diretta.');
      expect(component.studyCommentStage()).toBe('explanation');
      expect(component.studyBoardShapes()).toEqual([
        { orig: 'e5', dest: 'e7', brush: 'green' },
        { orig: 'e6', brush: 'green' },
      ]);

      component.toggleStudyKingZone();
      expect(component.studyCoachAnalysis().summary).toContain('Re nero (e7)');

      component.continueStudyStep();
      expect(component.studyAwaitingContinue()).toBe(false);
      expect(component.isPuzzleAutoPlaying()).toBe(true);
    });

    it('should handle PGN variations, author mistake notes, preview stepping, and comment reference highlights in study mode', () => {
      const fen = '8/4k3/8/8/3KP3/8/8/8 w - - 0 1';
      const rawPgn = [
        '[Event "Study"]',
        '[SetUp "1"]',
        `[FEN "${fen}"]`,
        '',
        '{Osserva le case e5 e d5.}',
        '1. Ke5! {Prende opposizione diretta su e7. [%cal Ge5e7]}',
        '(1. Kd5? {Permette Kd7. [%csl Rd7]} 1... Kd7 2. e5 Ke7)',
        '1... Kd7 2. Kf6 Ke8 3. Ke6 1-0',
      ].join('\n');

      component.onLibraryGameSelected({
        ...buildSelection(fen, ['d4e5', 'e7d7', 'e5f6', 'd7e8', 'f6e6']),
        studyModeEnabled: true,
        rawPgn,
      });

      expect(component.studyCommentTokens().some((t) => t.kind === 'ref' && t.text === 'e5')).toBe(true);
      component.onStudyReferenceHover([{ orig: 'e5', brush: 'yellow' }]);
      expect(component.studyBoardShapes()).toContainEqual({ orig: 'e5', brush: 'yellow' });
      component.onStudyReferenceHover([]);

      component.onBoardMove({ from: 'd4', to: 'd5' });
      expect(component.studyAuthorMistake()?.san).toBe('Kd5');
      expect(component.studyAuthorMistake()?.nagSymbol).toBe('?');
      expect(component.studyAuthorMistake()?.commentText).toContain('Kd7');
      expect(component.puzzleMessage()).toContain('nota dell\'autore');

      // Preview the trap variation on the board without mutating puzzle cursor/FEN
      const trapNodeId = component.studyAuthorMistake()!.nodeId;
      component.openStudyVariation(trapNodeId);
      expect(component.studyVariationPreview()?.stepIndex).toBe(0);
      expect(component.boardDisplayFen()).not.toBe(fen);
      expect(component.currentFen()).toBe(fen);
      expect(component.moveCursor()).toBe(0);

      component.stepStudyVariation(1);
      expect(component.studyVariationPreview()?.stepIndex).toBe(1);
      component.closeStudyVariation();
      expect(component.studyVariationPreview()).toBeNull();
      expect(component.boardDisplayFen()).toBe(fen);

      // Play the correct move to verify NAG badge and variation chips
      component.onBoardMove({ from: 'd4', to: 'e5' });
      expect(component.studyCurrentNagSymbol()).toBe('!');
      expect(component.studyVariationChips().map((c) => c.label)).toEqual(['1. Kd5?']);
    });

    it('should provide progressive hints, null-move threat, and piece focus in study mode', async () => {
      const fen = '3k4/8/3K4/8/8/8/8/R7 w - - 0 1';
      component.onLibraryGameSelected({
        ...buildSelection(fen, ['a1a8']),
        studyModeEnabled: true,
      });

      // Progressive hints 1 -> 2 -> 3 -> 4
      component.onPuzzleHint();
      expect(component.studyProgressiveHint()?.level).toBe(1);
      expect(component.puzzleHintSquare()).toBeNull();

      component.onPuzzleHint();
      expect(component.studyProgressiveHint()?.level).toBe(2);
      expect(component.puzzleHintSquare()).toBeNull();

      component.onPuzzleHint();
      expect(component.studyProgressiveHint()?.level).toBe(3);
      expect(component.puzzleHintSquare()).toBe('a1');

      component.onPuzzleHint();
      expect(component.studyProgressiveHint()?.level).toBe(4);
      expect(component.studyBoardShapes()).toContainEqual({ orig: 'a1', dest: 'a8', brush: 'green', lineWidth: 10 });

      // Piece focus
      component.toggleStudyPieceFocus();
      component.onBoardSquareSelected('d6');
      expect(component.studyCoachAnalysis().summary).toContain('Re d6');

      // Null-move threat
      evaluatePositionSpy.mockResolvedValue({
        multipv: 1,
        depth: 10,
        score: { type: 'cp', value: 0 },
        pv: ['d8e8'],
      });
      await component.toggleStudyThreat();
      expect(evaluatePositionSpy).toHaveBeenCalledWith('3k4/8/3K4/8/8/8/8/R7 b - - 0 1', 10);
      expect(component.studyThreatStatus()).toBe('active');
      expect(component.studyThreatShapes()).toEqual([{ orig: 'd8', dest: 'e8', brush: 'red', lineWidth: 10 }]);
      expect(component.studyThreatSummary()).toContain('Ke8');
    });

    it('should disable visual coach and tag Woodpecker attempts when study mode is enabled on Woodpecker', () => {
      const fen = '3k4/8/3K4/8/8/8/8/R7 w - - 0 1';
      component.libraryItems.set([{
        id: 'wp-study',
        name: 'Woodpecker Study',
        pgn: '',
        mode: 'puzzle',
        games: [{ id: 'wp-study-g1', initialFen: fen, uciMoves: ['a1a8'], positions: [] }],
      }]);
      component.onLibraryGameSelected({
        ...buildSelection(fen, ['a1a8']),
        itemId: 'wp-study',
        gameId: 'wp-study-g1',
        woodpeckerEnabled: true,
        studyModeEnabled: true,
      });

      expect(component.isStudyCoachAllowed()).toBe(false);
      expect(component.studyCoachDisabledReason()).toContain('Woodpecker');
      expect(component.studyWoodpeckerStatsNote()).toContain('esclusi');

      component.onBoardMove({ from: 'a1', to: 'a8' });
      expect(recordAttempt).toHaveBeenCalledWith(expect.objectContaining({ correct: true, studyMode: true }));
    });
  });

  it('should reject PGN files whose content is already in the library', async () => {
    const pgn = `[Event "Duplicato ${Date.now()}"]\n\n1. e4 e5 2. Nf3 *`;
    const files = ['uno.pgn', 'due.pgn'].map((name) =>
      Object.assign(new File([pgn], name), { text: async () => pgn }),
    );
    const fileList: FileList = Object.assign(files, {
      item: (index: number) => files[index] ?? null,
    });

    await component.onLibraryFilesSelected(fileList);

    const results = component.libraryUploadResults();
    expect(results.map((result) => result.status)).toEqual(['success', 'error']);
    expect(results[1].message).toContain('Già presente in libreria come "uno.pgn"');
    expect(component.libraryItems().filter((item) => item.pgn === pgn).length).toBe(1);

    await TestBed.inject(LibraryStorageService).deleteItem(component.libraryItems()[0].id);
  });

  it('should close the library game picker with Escape', () => {
    component.isLibraryGamePickerOpen.set(true);

    component.onWindowKeyDown(new KeyboardEvent('keydown', { key: 'Escape' }));

    expect(component.isLibraryGamePickerOpen()).toBe(false);
  });

  it('should hide the tab bar while a library item detail is open', () => {
    const shell = TestBed.inject(ShellLayoutService);

    expect(shell.tabBarVisible()).toBe(true);

    component.libraryOpenedItemId.set('pgn-1');
    fixture.detectChanges();
    expect(shell.tabBarVisible()).toBe(false);

    component.libraryOpenedItemId.set(null);
    fixture.detectChanges();
    expect(shell.tabBarVisible()).toBe(true);
  });
});
