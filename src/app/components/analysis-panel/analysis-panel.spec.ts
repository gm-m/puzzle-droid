import { vi } from 'vitest';
import { provideZonelessChangeDetection } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { AnalysisPanelComponent } from './analysis-panel';

describe('AnalysisPanelComponent', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  let component: AnalysisPanelComponent;
  let fixture: ComponentFixture<AnalysisPanelComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [AnalysisPanelComponent],
      providers: [provideZonelessChangeDetection()],
    }).compileComponents();

    fixture = TestBed.createComponent(AnalysisPanelComponent);
    component = fixture.componentInstance;
    component.libraryGameTitle = 'Partita di test';
    component.showLibraryGamePicker = true;
    fixture.detectChanges();
  });

  it('should render separate engine and move regions', () => {
    const compiled = fixture.nativeElement as HTMLElement;

    expect(compiled.querySelector('.analysis-engine-region')).not.toBeNull();
    expect(compiled.querySelector('.analysis-moves-region')).not.toBeNull();
  });

  it('should request the library game picker from its visible action', () => {
    vi.spyOn(component.openLibraryGamePickerRequested, 'emit').mockImplementation(() => {});
    const compiled = fixture.nativeElement as HTMLElement;

    compiled.querySelector<HTMLButtonElement>('.library-game-picker-trigger')?.click();

    expect(component.openLibraryGamePickerRequested.emit).toHaveBeenCalled();
  });

  it('should focus the bookmark form and restore focus when the dialog closes', async () => {
    const compiled = fixture.nativeElement as HTMLElement;
    const trigger = compiled.querySelector<HTMLButtonElement>('.position-action-button')!;

    trigger.focus();
    trigger.click();
    await fixture.whenStable();
    await nextTask();

    const titleInput = compiled.querySelector<HTMLInputElement>('.bookmark-form input');
    expect(document.activeElement).toBe(titleInput);

    compiled.querySelector<HTMLButtonElement>('app-dialog header button')?.click();
    await fixture.whenStable();
    await nextTask();

    expect(document.activeElement).toBe(trigger);
  });

  it('should offer the puzzle player color in the quick menu only in puzzle mode', async () => {
    vi.spyOn(component.puzzlePlayerColorChanged, 'emit').mockImplementation(() => {});
    const compiled = fixture.nativeElement as HTMLElement;

    compiled.querySelector<HTMLButtonElement>('.quick-menu-trigger')?.click();
    await fixture.whenStable();
    expect(compiled.querySelector('.quick-menu .puzzle-player-color')).toBeNull();

    fixture.componentRef.setInput('showPuzzlePlayerColor', true);
    await fixture.whenStable();

    const select = compiled.querySelector<HTMLSelectElement>('.quick-menu .puzzle-player-color select');
    expect(select?.value).toBe('auto');
    select!.value = 'black';
    select!.dispatchEvent(new Event('change'));
    await fixture.whenStable();

    expect(component.puzzlePlayerColorChanged.emit).toHaveBeenCalledWith('black');
    expect(compiled.querySelector('.quick-menu')).toBeNull();
  });

  it('should offer evaluation estimation only from the quick menu', async () => {
    vi.spyOn(component.evalGuessToggled, 'emit').mockImplementation(() => {});
    const compiled = fixture.nativeElement as HTMLElement;

    expect(compiled.querySelector('.eval-guess-trigger')).toBeNull();

    compiled.querySelector<HTMLButtonElement>('.quick-menu-trigger')?.click();
    await fixture.whenStable();

    const estimateAction = compiled.querySelector<HTMLButtonElement>('.eval-guess-quick-action');
    expect(estimateAction).not.toBeNull();
    estimateAction?.click();

    expect(component.evalGuessToggled.emit).toHaveBeenCalledWith(true);
  });

  it('should keep the engine state visually compact while preserving accessible text', () => {
    const compiled = fixture.nativeElement as HTMLElement;
    const state = compiled.querySelector<HTMLElement>('.engine-state')!;

    expect(state.querySelector('.engine-spinner')).toBeNull();
    expect(state.querySelector('.sr-only')?.textContent?.trim()).toBe('Pronto');
    expect(state.classList.contains('analyzing')).toBe(false);

    fixture.componentRef.setInput('isAnalyzing', true);
    fixture.detectChanges();

    expect(state.classList.contains('analyzing')).toBe(true);
    expect(state.querySelector('.sr-only')?.textContent?.trim()).toBe('Analisi in corso');
    expect(state.querySelector('.engine-spinner')).toBeNull();
  });

  it('should make collapsed engine lines horizontally scrollable', () => {
    fixture.componentRef.setInput('lines', [
      {
        line: { multipv: 1, depth: 12, score: { type: 'cp', value: 35 }, pv: ['e2e4'] },
        sanMoves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6', 'Ba4', 'Nf6'],
      },
    ]);
    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;
    const moves = compiled.querySelector<HTMLElement>('.line-moves')!;
    expect(getComputedStyle(moves).overflowX).toBe('auto');
  });

  it('should group copy and export actions compactly in the quick menu', async () => {
    const compiled = fixture.nativeElement as HTMLElement;

    compiled.querySelector<HTMLButtonElement>('.quick-menu-trigger')?.click();
    await fixture.whenStable();

    const labels = Array.from(compiled.querySelectorAll('.quick-copy-grid .quick-action')).map((el) => el.textContent?.trim());
    expect(labels).toEqual(['FEN', 'PGN', '.pgn']);
  });

  it('should keep focus in the engine settings and restore it when the sheet closes', async () => {
    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('.engine-settings')).toBeNull();

    const trigger = compiled.querySelector<HTMLButtonElement>('.engine-cog')!;
    trigger.focus();
    trigger.click();
    await fixture.whenStable();
    await nextTask();

    const sheet = compiled.querySelector<HTMLElement>('app-bottom-sheet .sheet');
    expect(sheet?.querySelector('.engine-settings')).not.toBeNull();
    expect(document.activeElement).toBe(sheet!);

    const analyze = sheet?.querySelector<HTMLButtonElement>('.engine-actions button:last-child');
    sheet?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true, cancelable: true }));
    expect(document.activeElement).toBe(analyze);

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    await fixture.whenStable();
    await nextTask();

    expect(compiled.querySelector('.engine-settings')).toBeNull();
    expect(document.activeElement).toBe(trigger);

    trigger.click();
    await fixture.whenStable();
    await nextTask();
    compiled.querySelector<HTMLButtonElement>('app-bottom-sheet .sheet-close')?.click();
    await fixture.whenStable();
    await nextTask();

    expect(compiled.querySelector('.engine-settings')).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it('should keep keyboard focus inside the bookmark dialog', async () => {
    const compiled = fixture.nativeElement as HTMLElement;

    compiled.querySelector<HTMLButtonElement>('.position-action-button')?.click();
    await fixture.whenStable();
    await nextTask();

    const dialog = compiled.querySelector<HTMLElement>('app-dialog .dialog');
    const focusable = dialog?.querySelectorAll<HTMLElement>('button, input, textarea');
    const first = focusable?.item(0);
    const last = focusable?.item((focusable?.length ?? 1) - 1);
    last?.focus();
    last?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }));

    expect(first).toBeDefined();
    expect(document.activeElement).toBe(first!);
  });
});

function nextTask(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve));
}
