import { vi } from 'vitest';
import { Location } from '@angular/common';
import { provideZonelessChangeDetection } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { App } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';

import { LibraryPanelComponent } from './library-panel';
import { NativeShellService } from '../../services/native-shell.service';
import { pgnParser } from '../../utils/pgn-parser';

vi.mock('@capacitor/app', () => ({ App: { addListener: vi.fn(), minimizeApp: vi.fn() } }));

describe('LibraryPanelComponent', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  let component: LibraryPanelComponent;
  let fixture: ComponentFixture<LibraryPanelComponent>;

  beforeEach(async () => {
    localStorage.removeItem('puzzle-droid-library-puzzle-options-v1');
    await TestBed.configureTestingModule({
      imports: [LibraryPanelComponent],
      providers: [provideZonelessChangeDetection()],
    }).compileComponents();

    fixture = TestBed.createComponent(LibraryPanelComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('positionBookmarks', [
      {
        id: 'bookmark-1',
        title: 'Posizione uno',
        note: 'Nota iniziale',
        fen: '4k3/8/8/8/8/8/8/4K3 w - - 0 1',
        createdAt: 1700000000000,
      },
    ]);
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('should switch to bookmarks tab', async () => {
    const compiled = fixture.nativeElement as HTMLElement;
    const bookmarkTab = Array.from(compiled.querySelectorAll<HTMLButtonElement>('.library-tab')).find(
      (button) => button.textContent?.trim() === 'Segnalibri',
    );

    bookmarkTab?.click();
    await fixture.whenStable();

    const activeTab = compiled.querySelector<HTMLButtonElement>('.library-tab[aria-pressed="true"]');

    expect(component.activeTab).toBe('bookmarks');
    expect(activeTab?.textContent?.trim()).toBe('Segnalibri');
  });

  it('should emit bookmark selection when opening a bookmark', () => {
    vi.spyOn(component.positionBookmarkSelected, 'emit').mockImplementation(() => {});

    component.onOpenBookmark('bookmark-1');

    expect(component.positionBookmarkSelected.emit).toHaveBeenCalledWith('bookmark-1');
  });

  it('should emit bookmark update and leave edit mode', () => {
    vi.spyOn(component.positionBookmarkUpdated, 'emit').mockImplementation(() => {});
    const titleInput = document.createElement('input');
    const noteInput = document.createElement('textarea');
    titleInput.value = 'Titolo aggiornato';
    noteInput.value = 'Nota aggiornata';

    component.startBookmarkEdit('bookmark-1');
    component.saveBookmarkEdit('bookmark-1', titleInput, noteInput);

    expect(component.positionBookmarkUpdated.emit).toHaveBeenCalledWith({
      id: 'bookmark-1',
      title: 'Titolo aggiornato',
      note: 'Nota aggiornata',
    });
    expect(component.editingBookmarkId).toBeNull();
  });

  it('should emit bookmark deletion after confirmation and clear edit mode', () => {
    vi.spyOn(component.positionBookmarkDeleted, 'emit').mockImplementation(() => {});
    component.startBookmarkEdit('bookmark-1');

    component.deleteBookmark('bookmark-1');
    expect(component.positionBookmarkDeleted.emit).not.toHaveBeenCalled();

    component.confirmBookmarkDelete();

    expect(component.positionBookmarkDeleted.emit).toHaveBeenCalledWith('bookmark-1');
    expect(component.editingBookmarkId).toBeNull();
    expect(component.bookmarkPendingDeleteId).toBeNull();
  });

  it('should filter bookmarks by title, note or fen and sort them', () => {
    fixture.componentRef.setInput('positionBookmarks', [
      ...component.positionBookmarks,
      {
        id: 'bookmark-2',
        title: 'Altra posizione',
        note: 'Seconda nota',
        fen: '8/8/8/8/8/8/8/K6k w - - 0 1',
        createdAt: 1600000000000,
      },
    ]);

    component.bookmarkSearch = 'altra';
    component.bookmarkSort = 'title';

    const filtered = component.filteredBookmarks();
    expect(filtered.length).toBe(1);
    expect(filtered[0].id).toBe('bookmark-2');
  });

  it('should make resume the only primary card action when a session is available', () => {
    fixture.componentRef.setInput('items', [
      {
        id: 'pgn-1',
        name: 'Allenamento.pgn',
        pgn: '',
        mode: 'puzzle',
        games: Array.from({ length: 5 }, (_, i) => ({ id: String(i), initialFen: '', uciMoves: [], positions: [] })),
      },
    ]);
    fixture.componentRef.setInput('woodpeckerSessionInfoByItemId', {
      'pgn-1': { hasSession: true, resumePuzzleIndex: 4 },
    });
    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;
    const resumeAction = compiled.querySelector<HTMLButtonElement>('.hero-resume');
    const openAction = compiled.querySelector<HTMLButtonElement>('.file-open');
    const moreAction = compiled.querySelector<HTMLButtonElement>('.file-more');

    expect(resumeAction?.textContent).toContain('Riprendi dal puzzle 5');
    expect(openAction).not.toBeNull();
    expect(moreAction).not.toBeNull();
  });

  it('should summarize collections with aggregated metadata', () => {
    const games = [
      { id: 'g1', initialFen: '', uciMoves: [], positions: [], plyCount: 20, event: 'Linares' },
      { id: 'g2', initialFen: '', uciMoves: [], positions: [], plyCount: 40, event: 'Wijk' },
    ];
    const item = { id: 'pgn-multi', name: 'Multi.pgn', pgn: '', mode: 'puzzle' as const, games, event: 'Linares' };
    fixture.componentRef.setInput('woodpeckerSessionInfoByItemId', { 'pgn-multi': { hasSession: true, resumePuzzleIndex: 1, solvedCount: 1 } });

    expect(component.cardSummary(item)).toEqual([
      { label: 'Modalità', value: 'Puzzle' },
      { label: 'Eventi', value: '2 eventi' },
      { label: 'Mosse medie', value: '15' },
      { label: 'Progresso', value: '1 / 2' },
    ]);
  });

  it('should search and sort collections', () => {
    const make = (id: string, name: string, gameCount: number) => ({
      id,
      name,
      pgn: '',
      mode: 'view' as const,
      games: Array.from({ length: gameCount }, (_, index) => ({ id: `${id}-${index}`, initialFen: '', uciMoves: [], positions: [] })),
    });
    fixture.componentRef.setInput('items', [make('a', 'Zeta.pgn', 1), make('b', 'Alfa.pgn', 3), make('c', 'Beta finali.pgn', 2)]);

    expect(component.displayedItems().map((item) => item.id)).toEqual(['a', 'b', 'c']);

    component.onCollectionSortChange({ target: { value: 'name' } } as unknown as Event);
    expect(component.displayedItems().map((item) => item.id)).toEqual(['b', 'c', 'a']);

    component.onCollectionSortChange({ target: { value: 'size' } } as unknown as Event);
    expect(component.displayedItems().map((item) => item.id)).toEqual(['b', 'c', 'a']);

    component.onCollectionSearchInput({ target: { value: 'FINALI' } } as unknown as Event);
    expect(component.displayedItems().map((item) => item.id)).toEqual(['c']);
  });

  it('should expose per-puzzle Woodpecker status badges', () => {
    fixture.componentRef.setInput('woodpeckerSessionInfoByItemId', {
      'pgn-1': { hasSession: true, resumePuzzleIndex: 2, puzzleStatuses: ['solved', 'failed', 'unseen'] },
    });

    expect(component.hasPuzzleStatuses('pgn-1')).toBe(true);
    expect(component.hasPuzzleStatuses('pgn-2')).toBe(false);
    expect(component.puzzleStatusBadge('pgn-1', 0, 'g0')).toEqual({ label: 'Risolto', tone: 'success' });
    expect(component.puzzleStatusBadge('pgn-1', 1, 'g1')).toEqual({ label: 'Sbagliato', tone: 'danger' });
    expect(component.puzzleStatusBadge('pgn-1', 5, 'g5')).toBeNull();
  });

  it('should confirm before deleting a Woodpecker session', () => {
    const item = { id: 'pgn-1', name: 'Allenamento.pgn', pgn: '', mode: 'puzzle' as const, games: [] };
    vi.spyOn(component.woodpeckerSessionDeleteRequested, 'emit').mockImplementation(() => {});

    component.onDeleteWoodpeckerSession(item);
    expect(component.woodpeckerSessionDeleteRequested.emit).not.toHaveBeenCalled();

    component.confirmWoodpeckerSessionDelete();
    expect(component.woodpeckerSessionDeleteRequested.emit).toHaveBeenCalledWith('pgn-1');
    expect(component.woodpeckerSessionPendingDelete).toBeNull();
  });

  it('should make open the primary card action when no session can be resumed', () => {
    fixture.componentRef.setInput('items', [
      {
        id: 'pgn-1',
        name: 'Allenamento.PGN',
        pgn: '',
        mode: 'view',
        games: [],
      },
    ]);
    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;
    const primaryAction = compiled.querySelector<HTMLButtonElement>('.file-open');

    expect(primaryAction?.querySelector('strong')?.textContent).toBe('Allenamento');
    expect(compiled.querySelector('.hero-resume')).toBeNull();
  });

  it('should expose and emit the per-game puzzle player color', () => {
    vi.spyOn(component.puzzlePlayerColorChanged, 'emit').mockImplementation(() => {});
    fixture.componentRef.setInput('puzzlePlayerColorByGameId', { 'game-2': 'black' });
    const select = document.createElement('select');
    select.innerHTML = '<option value="white">Bianco</option>';
    select.value = 'white';

    component.onPuzzlePlayerColorChange('game-1', { target: select } as unknown as Event);

    expect(component.puzzlePlayerColor('game-1')).toBe('auto');
    expect(component.puzzlePlayerColor('game-2')).toBe('black');
    expect(component.puzzlePlayerColorChanged.emit).toHaveBeenCalledWith({ gameId: 'game-1', color: 'white' });
  });

  it('should apply advanced filters without requiring a general search query', () => {
    const item = {
      id: 'pgn-1',
      name: 'Allenamento.pgn',
      pgn: '',
      mode: 'view' as const,
      games: pgnParser.parsePgnGames('[White "Carlsen"]\n\n1. e4 *\n\n[White "Kasparov"]\n\n1. d4 *', 'pgn-1'),
    };
    component.toggleMetadataValue(item.id, 'White', 'Carlsen');

    expect(component.itemGameFilter(item.id)).toBe('');
    expect(component.filteredGameEntries(item).map((entry) => entry.game.white)).toEqual(['Carlsen']);
  });

  describe('game list', () => {
    function pickerFor(tag: string): HTMLElement {
      const root = fixture.nativeElement as HTMLElement;
      return Array.from(root.querySelectorAll<HTMLElement>('app-searchable-metadata-filter'))
        .find(picker => picker.querySelector('span')?.textContent?.trim() === tag)!;
    }

    function openPicker(tag: string): HTMLElement {
      const picker = pickerFor(tag);
      const trigger = picker.querySelector<HTMLButtonElement>('.trigger')!;
      if (trigger.getAttribute('aria-expanded') === 'false') {
        trigger.click();
        fixture.detectChanges();
      }
      return picker;
    }

    function toggleChoice(tag: string, value: string): void {
      const picker = openPicker(tag);
      const label = Array.from(picker.querySelectorAll('label')).find(label => label.textContent?.trim() === value)!;
      label.querySelector('input')!.click();
      fixture.detectChanges();
    }

    it('uses the original names of populated PGN tags from the entire opened collection', () => {
      const collection = (id: string, pgn: string) => ({
        id, name: id, pgn, mode: 'view' as const, games: pgnParser.parsePgnGames(pgn, id),
      });
      const puzzles = collection('puzzles', '[My_Motif "Decoy"]\n[White "  "]\n\n1. e4 *');
      const mixed = collection('mixed', '[Event "Finale"]\n\n1. e4 *\n\n[Black "Verdi"]\n\n1. d4 *');
      const untagged = collection('untagged', '1. e4 *');
      fixture.componentRef.setInput('items', [puzzles, mixed, untagged]);
      fixture.componentRef.setInput('openedItemId', puzzles.id);
      component.openSheet('filters');
      fixture.detectChanges();
      const root = fixture.nativeElement as HTMLElement;
      const tags = () => Array.from(root.querySelectorAll('app-searchable-metadata-filter > span, .sheet-fields legend'),
        label => label.textContent?.trim());

      expect(tags()).toEqual(['My_Motif']);

      fixture.componentRef.setInput('openedItemId', mixed.id);
      fixture.detectChanges();
      expect(tags()).toEqual(['Black', 'Event']);
      toggleChoice('Black', 'Verdi');
      expect(root.querySelectorAll('.game-row')).toHaveLength(1);
      expect(tags()).toEqual(['Black', 'Event']);
      fixture.componentRef.setInput('openedItemId', untagged.id);
      fixture.detectChanges();
      expect(tags()).toEqual([]);
      expect(root.querySelector('.sheet-fields')?.textContent).toContain('Nessun tag PGN');
    });

    it('closes the advanced filters before navigating back on Android', () => {
      vi.spyOn(Capacitor, 'isNativePlatform').mockReturnValue(true);
      const addListener = vi.mocked(App.addListener);
      addListener.mockResolvedValue({ remove: async () => {} });
      const back = vi.spyOn(TestBed.inject(Location), 'back');
      TestBed.runInInjectionContext(() => TestBed.inject(NativeShellService).init());
      const [, onBack] = addListener.mock.lastCall!;

      const id = 'advanced-filters-back';
      const pgn = '[Event "Finale"]\n\n1. e4 *';
      fixture.componentRef.setInput('items', [{ id, name: id, mode: 'view', pgn, games: pgnParser.parsePgnGames(pgn, id) }]);
      fixture.componentRef.setInput('openedItemId', id);
      fixture.detectChanges();
      const root = fixture.nativeElement as HTMLElement;
      const filter = root.querySelector<HTMLButtonElement>('.filter-btn')!;
      filter.click();
      fixture.detectChanges();
      expect(root.querySelector('.sheet-backdrop')).not.toBeNull();

      onBack({ canGoBack: true });
      fixture.detectChanges();
      expect(root.querySelector('.sheet-backdrop')).toBeNull();
      expect(root.contains(filter)).toBe(true);
      expect(back).not.toHaveBeenCalled();

      onBack({ canGoBack: true });
      expect(back).toHaveBeenCalledTimes(1);
    });

    it('combines metadata from across the collection with result and player filters', () => {
      const games = pgnParser.parsePgnGames([
        '[White "Rossi"]\n[Difficulty "12"]\n[Result "*"]\n\n1. e4 *',
        '[White "Rossi"]\n[Difficulty "2"]\n[Motif "1.1.2 Decoy"]\n[Result "*"]\n\n1. d4 *',
        '[White "Verdi"]\n[Difficulty "2"]\n[Result "1-0"]\n\n1. c4 1-0',
      ].join('\n\n'), 'decoy');
      const item = { id: 'decoy', name: 'Motivi.pgn', pgn: '', mode: 'puzzle', games };
      fixture.componentRef.setInput('items', [item]);
      fixture.componentRef.setInput('openedItemId', item.id);
      fixture.detectChanges();
      const root = fixture.nativeElement as HTMLElement;
      const open = root.querySelector<HTMLButtonElement>('.filter-btn')!;
      const badge = () => open.querySelector('.filter-count')?.textContent?.trim();
      expect(badge()).toBeUndefined();
      open.click();
      fixture.detectChanges();
      expect(Array.from(openPicker('Difficulty').querySelectorAll('label'), label => label.textContent?.trim())).toEqual(['2', '12']);
      toggleChoice('Difficulty', '2');
      expect(badge()).toBe('1');
      expect(open.getAttribute('aria-label')).toContain('1 filtro attivo');
      expect(root.querySelectorAll('.game-row')).toHaveLength(2);
      expect(open.classList.contains('active')).toBe(true);
      toggleChoice('Difficulty', '12');
      expect(root.querySelectorAll('.game-row')).toHaveLength(3);
      expect(badge()).toBe('1');
      toggleChoice('Difficulty', '12');
      toggleChoice('Motif', '1.1.2 Decoy');
      expect(root.querySelector('.game-n')?.textContent?.trim()).toBe('2');
      root.querySelector<HTMLButtonElement>('.sheet-apply')!.click();
      fixture.detectChanges();
      expect(badge()).toBe('2');
      expect(open.getAttribute('aria-label')).toContain('2 filtri attivi');
      open.click();
      fixture.detectChanges();
      expect(openPicker('Motif').querySelector('input:checked')).not.toBeNull();
      const win = Array.from(root.querySelectorAll<HTMLButtonElement>('.chip-row button'))
        .find(button => button.textContent?.trim() === '1-0')!;
      win.click();
      fixture.detectChanges();
      expect(root.querySelectorAll('.game-row')).toHaveLength(0);
      toggleChoice('Motif', '1.1.2 Decoy');
      expect(root.querySelector('.game-n')?.textContent?.trim()).toBe('3');
      toggleChoice('White', 'Rossi');
      expect(root.querySelectorAll('.game-row')).toHaveLength(0);
      const unfinished = Array.from(root.querySelectorAll<HTMLButtonElement>('.chip-row button'))
        .find(button => button.textContent?.trim() === '*')!;
      unfinished.click();
      fixture.detectChanges();
      expect(win.getAttribute('aria-pressed')).toBe('true');
      expect(unfinished.getAttribute('aria-pressed')).toBe('true');
      expect(badge()).toBe('3');
      expect(root.querySelector('.game-n')?.textContent?.trim()).toBe('2');
    });

    it('browses long lists and keeps selections across searches until cleared', () => {
      const pgn = Array.from({ length: 120 }, (_, i) => '[Motif "Tactic ' + i + '"]\n\n1. e4 *').join('\n\n');
      const item = { id: 'large', name: 'Puzzle', pgn, mode: 'puzzle' as const, games: pgnParser.parsePgnGames(pgn, 'large') };
      fixture.componentRef.setInput('items', [item]);
      fixture.componentRef.setInput('openedItemId', item.id);
      component.openSheet('filters');
      fixture.detectChanges();
      const picker = (fixture.nativeElement as HTMLElement).querySelector('app-searchable-metadata-filter')!;
      const click = (label: string) => {
        Array.from(picker.querySelectorAll('button')).find(button => button.textContent?.trim() === label)!.click();
        fixture.detectChanges();
      };
      const search = (value: string) => {
        const input = picker.querySelector<HTMLInputElement>('input[type="search"]')!;
        input.value = value;
        input.dispatchEvent(new Event('input'));
        fixture.detectChanges();
      };
      click('Tutti');
      click('Mostra altri valori');
      expect(picker.textContent).toContain('Tactic 119');
      search('TIC 11');
      expect(picker.textContent).toContain('Tactic 119');
      expect(picker.textContent).not.toContain('Tactic 23');
      expect(component.filteredGameEntries(item)).toHaveLength(120);
      toggleChoice('Motif', 'Tactic 11');
      expect(component.filteredGameEntries(item).map(entry => entry.index)).toEqual([11]);
      search('tactic 23');
      toggleChoice('Motif', 'Tactic 23');
      expect(component.filteredGameEntries(item).map(entry => entry.index)).toEqual([11, 23]);
      search('inesistente');
      expect(picker.querySelector('[role=status]')?.textContent).toContain('Nessun valore');
      expect(component.filteredGameEntries(item)).toHaveLength(2);
      click('Tutti');
      expect(component.filteredGameEntries(item)).toHaveLength(120);
      expect((fixture.nativeElement as HTMLElement).querySelector('.filter-count')).toBeNull();
    });

    it('clears advanced filters from the sheet or empty list while preserving search and other collections', () => {
      const pgn = '[White "Rossi"]\n[Difficulty "2"]\n\n1. e4 *\n\n[White "Verdi"]\n[Difficulty "12"]\n\n1. d4 *';
      const item = { id: 'a', name: 'Puzzle', pgn, mode: 'puzzle' as const, games: pgnParser.parsePgnGames(pgn, 'a') };
      fixture.componentRef.setInput('items', [item, { ...item, id: 'b' }]);
      fixture.componentRef.setInput('openedItemId', item.id);
      component.toggleMetadataValue('b', 'Difficulty', '2');
      component.applyItemGameFilter(item.id, 'rossi');
      component.openSheet('filters');
      fixture.detectChanges();
      const root = fixture.nativeElement as HTMLElement;
      const resetFrom = (container: string) => {
        const buttons = root.querySelectorAll<HTMLButtonElement>(container + ' button');
        Array.from(buttons).find(button => button.textContent?.trim() === 'Azzera filtri avanzati')!.click();
        fixture.detectChanges();
        expect(root.querySelector('.filter-count')).toBeNull();
        expect(root.querySelectorAll('.game-row')).toHaveLength(1);
        expect(root.querySelector<HTMLInputElement>('.games-toolbar input')!.value).toBe('rossi');
        expect(component.metadataFilters('b')).toEqual([['Difficulty', ['2']]]);
      };
      toggleChoice('White', 'Rossi');
      toggleChoice('Difficulty', '12');
      expect(root.querySelectorAll('.game-row')).toHaveLength(0);
      resetFrom('[role="dialog"]');
      expect(root.querySelector('.sheet-fields input:checked')).toBeNull();
      toggleChoice('Difficulty', '12');
      root.querySelector<HTMLButtonElement>('.sheet-apply')!.click();
      fixture.detectChanges();
      resetFrom('.game-filter-empty');
    });

    const makeItem = (gameCount: number) => ({
      id: 'pgn-big',
      name: 'Grande.pgn',
      pgn: '',
      mode: 'view' as const,
      games: Array.from({ length: gameCount }, (_, index) => ({
        id: `big-${index + 1}`,
        initialFen: '',
        uciMoves: [],
        positions: [],
        plyCount: 10,
        white: index % 2 === 0 ? 'Carlsen' : 'Caruana',
      })),
    });

    it('should render large collections incrementally', () => {
      const item = makeItem(250);

      expect(component.filteredGameEntries(item).length).toBe(250);
      expect(component.visibleGameEntries(item).length).toBe(100);
      expect(component.hiddenGameEntriesCount(item)).toBe(150);

      component.showMoreGameEntries(item.id);
      expect(component.visibleGameEntries(item).length).toBe(200);
    });

    it('should memoize filtered entries until filters change', () => {
      const item = makeItem(10);
      const first = component.filteredGameEntries(item);

      expect(component.filteredGameEntries(item)).toBe(first);

      component.applyItemGameFilter(item.id, 'caruana');
      expect(component.filteredGameEntries(item).length).toBe(5);
    });

    it('should debounce the free-text search', () => {
      vi.useFakeTimers();
      try {
        const item = makeItem(10);
        const input = document.createElement('input');
        input.value = 'carlsen';

        component.onItemGameFilterInput(item.id, { target: input } as unknown as Event);
        expect(component.filteredGameEntries(item).length).toBe(10);

        vi.advanceTimersByTime(200);
        expect(component.filteredGameEntries(item).length).toBe(5);
      } finally {
        vi.useRealTimers();
      }
    });

    it('opens secondary game actions from the overflow sheet instead of rendering chips inline', () => {
      const pgn = '[Event "Finale 1"]\n[FEN "6k1/1p3ppp/8/8/8/8/5PPP/R5K1 w - - 0 1"]\n\n1. Ra6 bxa6 *\n\n[Event "Normale"]\n\n1. e4 e5 *';
      const item = { id: 'view-pgn', name: 'Studio.pgn', pgn, mode: 'view' as const, games: pgnParser.parsePgnGames(pgn, 'view-pgn') };
      const gameSelected = vi.spyOn(component.gameSelected, 'emit').mockImplementation(() => {});
      const reviewRequested = vi.spyOn(component.reviewRequested, 'emit').mockImplementation(() => {});
      const playPosition = vi.spyOn(component.playPosition, 'emit').mockImplementation(() => {});

      fixture.componentRef.setInput('items', [item]);
      fixture.componentRef.setInput('openedItemId', item.id);
      fixture.detectChanges();

      const root = fixture.nativeElement as HTMLElement;
      expect(root.querySelector('.game-quick-actions')).toBeNull();
      const moreButtons = root.querySelectorAll<HTMLButtonElement>('.game-more');
      expect(moreButtons).toHaveLength(2);

      const clickSheetAction = (title: string) => {
        const btn = Array.from(root.querySelectorAll<HTMLButtonElement>('.sheet-action'))
          .find(button => button.querySelector('strong')?.textContent?.trim() === title);
        expect(btn).toBeTruthy();
        btn!.click();
        fixture.detectChanges();
      };

      moreButtons[0].click();
      fixture.detectChanges();
      expect(root.querySelector('[role="dialog"] h2')?.textContent?.trim()).toBe('Partita 1');
      expect(Array.from(root.querySelectorAll('.sheet-action strong'), el => el.textContent?.trim())).toEqual([
        'Apri partita',
        'Indovina la mossa',
        'Stima la partita',
        'Analizza partita',
        'Palestra finali',
      ]);

      clickSheetAction('Indovina la mossa');
      expect(gameSelected).toHaveBeenLastCalledWith(expect.objectContaining({ itemId: 'view-pgn', guessGame: item.games[0] }));
      expect(root.querySelector('[role="dialog"]')).toBeNull();

      moreButtons[0].click();
      fixture.detectChanges();
      clickSheetAction('Stima la partita');
      expect(gameSelected).toHaveBeenLastCalledWith(expect.objectContaining({ itemId: 'view-pgn', guessEvalGame: item.games[0] }));

      moreButtons[0].click();
      fixture.detectChanges();
      clickSheetAction('Analizza partita');
      expect(reviewRequested).toHaveBeenCalledWith({ id: 'view-pgn', index: 0 });

      moreButtons[0].click();
      fixture.detectChanges();
      clickSheetAction('Palestra finali');
      expect(playPosition).toHaveBeenCalledWith({
        fen: item.games[0].initialFen,
        result: item.games[0].result,
        title: 'Partita 1',
      });

      const puzzleColorChanged = vi.spyOn(component.puzzlePlayerColorChanged, 'emit').mockImplementation(() => {});
      fixture.componentRef.setInput('items', [{ ...item, mode: 'puzzle' }]);
      fixture.detectChanges();
      expect(root.querySelector('.play-as')).toBeNull();
      const puzzleMoreButtons = root.querySelectorAll<HTMLButtonElement>('.game-more');
      expect(puzzleMoreButtons).toHaveLength(2);
      puzzleMoreButtons[0].click();
      fixture.detectChanges();
      expect(Array.from(root.querySelectorAll('.sheet-action strong'), el => el.textContent?.trim())).toEqual([
        'Apri puzzle',
        'Palestra finali',
      ]);
      const blackButton = Array.from(root.querySelectorAll<HTMLButtonElement>('.sheet-play-as .ui-seg button'))
        .find(button => button.textContent?.trim() === 'Nero');
      expect(blackButton).toBeTruthy();
      blackButton!.click();
      expect(puzzleColorChanged).toHaveBeenCalledWith({ gameId: item.games[0].id, color: 'black' });

      component.closeSheet();
      fixture.detectChanges();
      puzzleMoreButtons[1].click();
      fixture.detectChanges();
      expect(Array.from(root.querySelectorAll('.sheet-action strong'), el => el.textContent?.trim())).toEqual([
        'Apri puzzle',
      ]);
    });
  });

  describe('puzzle options', () => {
    const makeItem = (gameCount: number) => ({
      id: 'pgn-puzzle',
      name: 'Puzzle.pgn',
      pgn: '',
      mode: 'puzzle' as const,
      games: Array.from({ length: gameCount }, (_, index) => ({
        id: `game-${index + 1}`,
        initialFen: '',
        uciMoves: [],
        positions: [],
      })),
    });
    const checkboxEvent = (checked: boolean) => {
      const input = document.createElement('input');
      input.type = 'checkbox';
      input.checked = checked;
      return { target: input } as unknown as Event;
    };
    const numberEvent = (value: string) => {
      const input = document.createElement('input');
      input.value = value;
      return { target: input } as unknown as Event;
    };

    it('should persist options across component instances', () => {
      component.selectPuzzleTrack('pgn-puzzle', true);
      component.onPuzzleAutoAdvanceChange('pgn-puzzle', checkboxEvent(false));

      const other = TestBed.createComponent(LibraryPanelComponent).componentInstance;

      expect(other.isPuzzleWoodpecker('pgn-puzzle')).toBe(true);
      expect(other.isPuzzleAutoAdvance('pgn-puzzle')).toBe(false);
      expect(other.isPuzzleAutoRotate('pgn-puzzle')).toBe(true);
    });

    it('should let the user turn off automatic rotation in view mode', () => {
      const item = { ...makeItem(1), mode: 'view' as const };
      fixture.componentRef.setInput('items', [item]);
      fixture.componentRef.setInput('openedItemId', item.id);
      fixture.detectChanges();

      const detail = (fixture.nativeElement as HTMLElement).querySelector('.detail-settings');
      const rotationLabel = Array.from(detail?.querySelectorAll('label') ?? []).find((label) =>
        label.textContent?.includes('Ruota la scacchiera'),
      );
      const rotationSwitch = rotationLabel?.querySelector('input');
      expect(rotationSwitch?.checked).toBe(true);

      rotationSwitch?.click();
      const selectionSpy = vi.spyOn(component.gameSelected, 'emit');
      component.onStartItem(item);

      expect(selectionSpy).toHaveBeenCalledWith(expect.objectContaining({
        mode: 'view',
        autoRotateBoardOnTurn: false,
      }));
    });

    it('should keep the batch range within bounds and ordered', () => {
      const item = makeItem(20);

      expect(component.puzzleBatchRange(item)).toEqual({ from: 1, to: 10 });

      component.onPuzzleBatchRangeFromChange(item, numberEvent('50'));
      expect(component.puzzleBatchRange(item)).toEqual({ from: 20, to: 20 });

      component.onPuzzleBatchRangeFromChange(item, numberEvent('5'));
      component.onPuzzleBatchRangeToChange(item, numberEvent('3'));
      expect(component.puzzleBatchRange(item)).toEqual({ from: 5, to: 5 });

      component.onPuzzleBatchRangeToChange(item, numberEvent('12'));
      expect(component.puzzleBatchRange(item)).toEqual({ from: 5, to: 12 });
    });

    it('should include the batch config when resuming a session', () => {
      const item = makeItem(20);
      fixture.componentRef.setInput('woodpeckerSessionInfoByItemId', { [item.id]: { hasSession: true, resumePuzzleIndex: 6 } });
      component.onPuzzleBatchEnabledChange(item.id, checkboxEvent(true));
      component.onPuzzleBatchRangeFromChange(item, numberEvent('5'));
      vi.spyOn(component.resumeRequested, 'emit').mockImplementation(() => {});

      component.onResumeItem(item);

      expect(component.resumeRequested.emit).toHaveBeenCalledWith(
        expect.objectContaining({
          puzzleIndex: 6,
          batchConfig: expect.objectContaining({ enabled: true, startIndex: 4, endIndex: 9 }),
        }),
      );
    });

    it('should ask for confirmation before removing an item', () => {
      const item = makeItem(1);
      vi.spyOn(component.itemRemoved, 'emit').mockImplementation(() => {});

      component.onRemoveItem(item);
      expect(component.itemRemoved.emit).not.toHaveBeenCalled();
      expect(component.itemPendingRemoval).toBe(item);

      component.confirmItemRemoval();
      expect(component.itemRemoved.emit).toHaveBeenCalledWith(item.id);
      expect(component.itemPendingRemoval).toBeNull();
    });
  });
});
