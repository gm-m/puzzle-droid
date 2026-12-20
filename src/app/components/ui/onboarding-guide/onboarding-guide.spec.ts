import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { LibraryService } from '../../../services/library.service';
import {
  LEGACY_ONBOARDING_STORAGE_KEY,
  ONBOARDING_STORAGE_KEY,
  OnboardingService,
} from '../../../services/onboarding.service';
import { ONBOARDING_STEPS, OnboardingGuideComponent, type OnboardingAction } from './onboarding-guide';

function clearOnboardingStorage(): void {
  localStorage.clear();
}

describe('OnboardingGuideComponent', () => {
  beforeEach(async () => {
    clearOnboardingStorage();
    await TestBed.configureTestingModule({
      imports: [OnboardingGuideComponent],
      providers: [provideZonelessChangeDetection()],
    }).compileComponents();
    TestBed.inject(LibraryService).isLoading.set(false);
  });

  afterEach(() => {
    clearOnboardingStorage();
  });

  it('shows the central welcome modal on first launch and hides section guides until completed', () => {
    const onboarding = TestBed.inject(OnboardingService);
    const welcomeFixture = TestBed.createComponent(OnboardingGuideComponent);
    welcomeFixture.componentRef.setInput('mode', 'welcome');
    welcomeFixture.detectChanges();

    const sectionFixture = TestBed.createComponent(OnboardingGuideComponent);
    sectionFixture.componentRef.setInput('mode', 'section');
    sectionFixture.componentRef.setInput('section', 'library');
    sectionFixture.detectChanges();

    const welcomeRoot = welcomeFixture.nativeElement as HTMLElement;
    const sectionRoot = sectionFixture.nativeElement as HTMLElement;
    expect(welcomeRoot.querySelector('.welcome-modal')).not.toBeNull();
    expect(welcomeRoot.textContent).toContain('Benvenuto in Puzzle Droid');
    expect(sectionRoot.querySelector('.onboarding-section-card')).toBeNull();

    // Advance to step 2 and finish welcome
    welcomeRoot.querySelector<HTMLButtonElement>('.welcome-secondary')?.click();
    welcomeFixture.detectChanges();
    expect(welcomeRoot.textContent).toContain('Da dove vuoi iniziare?');
    expect(welcomeRoot.querySelectorAll('.onboarding-goal').length).toBe(3);

    welcomeRoot.querySelector<HTMLButtonElement>('.welcome-finish')?.click();
    welcomeFixture.detectChanges();
    sectionFixture.detectChanges();

    expect(welcomeRoot.querySelector('.welcome-modal')).toBeNull();
    expect(sectionRoot.querySelector('.onboarding-section-card')).not.toBeNull();
    expect(sectionRoot.textContent).toContain('La tua libreria scacchistica');
    expect(onboarding.state()?.welcomeCompletedAt).toBeTruthy();
  });

  it('shows and dismisses contextual onboarding independently per section', () => {
    const onboarding = TestBed.inject(OnboardingService);
    onboarding.completeWelcome();

    const puzzleFixture = TestBed.createComponent(OnboardingGuideComponent);
    puzzleFixture.componentRef.setInput('mode', 'section');
    puzzleFixture.componentRef.setInput('section', 'puzzle');
    puzzleFixture.detectChanges();

    const rushFixture = TestBed.createComponent(OnboardingGuideComponent);
    rushFixture.componentRef.setInput('mode', 'section');
    rushFixture.componentRef.setInput('section', 'rush');
    rushFixture.detectChanges();

    const puzzleRoot = puzzleFixture.nativeElement as HTMLElement;
    const rushRoot = rushFixture.nativeElement as HTMLElement;
    expect(puzzleRoot.textContent).toContain('Come funzionano i puzzle');
    expect(rushRoot.textContent).toContain('Sfida Puzzle Rush');

    puzzleRoot.querySelector<HTMLButtonElement>('.onboarding-close')?.click();
    puzzleFixture.detectChanges();
    rushFixture.detectChanges();

    expect(puzzleRoot.querySelector('.onboarding-section-card')).toBeNull();
    expect(rushRoot.querySelector('.onboarding-section-card')).not.toBeNull();

    const stored = JSON.parse(localStorage.getItem(ONBOARDING_STORAGE_KEY) ?? '{}');
    expect(stored.dismissedSections).toEqual(['puzzle']);
  });

  it('launches the puzzle guided tour from the puzzle section guide', () => {
    const onboarding = TestBed.inject(OnboardingService);
    onboarding.completeWelcome();

    const fixture = TestBed.createComponent(OnboardingGuideComponent);
    fixture.componentRef.setInput('mode', 'section');
    fixture.componentRef.setInput('section', 'puzzle');
    fixture.detectChanges();

    const root = fixture.nativeElement as HTMLElement;
    root.querySelector<HTMLButtonElement>('.onboarding-inline-action')?.click();
    fixture.detectChanges();

    expect(onboarding.tourActive()).toBe(true);
    expect(root.querySelector('.onboarding-section-card')).toBeNull();
  });

  it('shows action-oriented starting points in inline mode after welcome is complete', () => {
    TestBed.inject(OnboardingService).completeWelcome();
    const fixture = TestBed.createComponent(OnboardingGuideComponent);
    fixture.componentRef.setInput('mode', 'inline');
    fixture.detectChanges();

    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelector('.onboarding-card')).not.toBeNull();
    expect(root.querySelectorAll('.onboarding-goal').length).toBe(3);
    expect(root.textContent).toContain('Cosa vuoi fare prima?');
  });

  it('selects a goal, emits its action and persists a resumable checklist', () => {
    TestBed.inject(OnboardingService).completeWelcome();
    const fixture = TestBed.createComponent(OnboardingGuideComponent);
    fixture.componentRef.setInput('mode', 'inline');
    let action: OnboardingAction | null = null;
    fixture.componentInstance.actionRequested.subscribe((value) => action = value);
    fixture.detectChanges();

    const root = fixture.nativeElement as HTMLElement;
    root.querySelectorAll<HTMLButtonElement>('.onboarding-goal')[0].click();
    fixture.detectChanges();

    expect(action).toBe('start-sample');
    expect(TestBed.inject(OnboardingService).selectedGoal()).toBe('sample');
    expect(root.querySelectorAll('.onboarding-checklist-item').length).toBe(2);
    expect(root.textContent).toContain('Avvia i finali guidati');

    const stored = JSON.parse(localStorage.getItem(ONBOARDING_STORAGE_KEY) ?? '{}');
    expect(stored.version).toBe(2);
    expect(stored.selectedGoal).toBe('sample');
    expect(Array.isArray(stored.completedSteps)).toBe(true);
  });

  it('hides the inline guide when the selected activation path is completed', () => {
    const onboarding = TestBed.inject(OnboardingService);
    onboarding.completeWelcome();
    const fixture = TestBed.createComponent(OnboardingGuideComponent);
    fixture.componentRef.setInput('mode', 'inline');
    fixture.detectChanges();

    onboarding.selectGoal('analysis');
    onboarding.completeMilestone('analysis-visited');
    fixture.detectChanges();

    expect((fixture.nativeElement as HTMLElement).querySelector('.onboarding-card')).toBeNull();
    const stored = JSON.parse(localStorage.getItem(ONBOARDING_STORAGE_KEY) ?? '{}');
    expect(stored.completedAt).toBeTruthy();
    expect(stored.completedSteps).toContain('analysis-visited');
  });

  it('allows skipping the guide and persists the dismissal without losing progress', () => {
    const onboarding = TestBed.inject(OnboardingService);
    onboarding.completeWelcome();
    const fixture = TestBed.createComponent(OnboardingGuideComponent);
    fixture.componentRef.setInput('mode', 'inline');
    fixture.detectChanges();

    onboarding.selectGoal('import');
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    const buttons = root.querySelectorAll<HTMLButtonElement>('.onboarding-foot .onboarding-text-btn');
    buttons[buttons.length - 1]?.click();
    fixture.detectChanges();

    expect(root.querySelector('.onboarding-card')).toBeNull();
    const stored = JSON.parse(localStorage.getItem(ONBOARDING_STORAGE_KEY) ?? '{}');
    expect(stored.dismissedAt).toBeTruthy();
    expect(stored.selectedGoal).toBe('import');
  });

  it('stays hidden for users with pre-existing library data', () => {
    TestBed.inject(LibraryService).items.set([{
      id: 'existing',
      name: 'Existing.pgn',
      pgn: '1. e4 e5',
      mode: 'view',
      createdAt: Date.now() - 10_000,
      games: [],
    }]);

    const welcomeFixture = TestBed.createComponent(OnboardingGuideComponent);
    welcomeFixture.componentRef.setInput('mode', 'welcome');
    welcomeFixture.detectChanges();

    const sectionFixture = TestBed.createComponent(OnboardingGuideComponent);
    sectionFixture.componentRef.setInput('mode', 'section');
    sectionFixture.componentRef.setInput('section', 'library');
    sectionFixture.detectChanges();

    expect((welcomeFixture.nativeElement as HTMLElement).querySelector('.welcome-modal')).toBeNull();
    expect((sectionFixture.nativeElement as HTMLElement).querySelector('.onboarding-section-card')).toBeNull();
  });

  it('migrates the legacy completion state and can reopen the reference guide in sheet mode', () => {
    localStorage.setItem(LEGACY_ONBOARDING_STORAGE_KEY, 'completed');
    const onboarding = TestBed.inject(OnboardingService);

    const welcomeFixture = TestBed.createComponent(OnboardingGuideComponent);
    welcomeFixture.componentRef.setInput('mode', 'welcome');
    welcomeFixture.detectChanges();
    expect((welcomeFixture.nativeElement as HTMLElement).querySelector('.welcome-modal')).toBeNull();

    const sheetFixture = TestBed.createComponent(OnboardingGuideComponent);
    sheetFixture.componentRef.setInput('mode', 'sheet');
    sheetFixture.detectChanges();
    expect((sheetFixture.nativeElement as HTMLElement).querySelector('.onboarding-sheet-list')).toBeNull();

    onboarding.openGuide();
    sheetFixture.detectChanges();
    const items = (sheetFixture.nativeElement as HTMLElement).querySelectorAll('.onboarding-sheet-item');
    expect(items.length).toBe(ONBOARDING_STEPS.length);

    onboarding.closeSheet();
    sheetFixture.detectChanges();
    expect((sheetFixture.nativeElement as HTMLElement).querySelector('.onboarding-sheet-list')).toBeNull();
  });

  it('resumes an in-progress checklist inside the library section guide even when data created by onboarding exists', () => {
    localStorage.setItem(ONBOARDING_STORAGE_KEY, JSON.stringify({
      version: 2,
      selectedGoal: 'import',
      completedSteps: ['pgn-imported'],
      seenHints: [],
      dismissedSections: [],
      welcomeCompletedAt: new Date().toISOString(),
      tourCompletedAt: null,
      completedAt: null,
      dismissedAt: null,
      preexistingActivity: false,
    }));
    TestBed.inject(LibraryService).items.set([{
      id: 'imported-during-onboarding',
      name: 'Imported.pgn',
      pgn: '1. e4 e5',
      mode: 'view',
      createdAt: Date.now() - 10_000,
      games: [],
    }]);

    const fixture = TestBed.createComponent(OnboardingGuideComponent);
    fixture.componentRef.setInput('mode', 'section');
    fixture.componentRef.setInput('section', 'library');
    fixture.detectChanges();

    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelector('.onboarding-section-card')).not.toBeNull();
    expect(root.querySelectorAll('.onboarding-checklist-item').length).toBe(2);
    expect(root.textContent).toContain('Apri la raccolta importata');
  });

  it('keeps contextual hints available across sessions once onboarding has started', () => {
    localStorage.setItem(ONBOARDING_STORAGE_KEY, JSON.stringify({
      version: 2,
      selectedGoal: 'sample',
      completedSteps: ['starter-launched', 'first-puzzle-solved'],
      seenHints: [],
      dismissedSections: [],
      welcomeCompletedAt: new Date().toISOString(),
      tourCompletedAt: null,
      completedAt: new Date().toISOString(),
      dismissedAt: null,
      preexistingActivity: false,
    }));
    localStorage.setItem('puzzle-droid-woodpecker-sessions-v1', JSON.stringify({ session: { cycle: 1 } }));

    const onboarding = TestBed.inject(OnboardingService);
    expect(onboarding.canShowHint('first-puzzle-next')).toBe(true);

    localStorage.removeItem('puzzle-droid-woodpecker-sessions-v1');
  });

  it('suppresses guide and hints when data existed before onboarding first ran', () => {
    localStorage.setItem(ONBOARDING_STORAGE_KEY, JSON.stringify({
      version: 2,
      selectedGoal: null,
      completedSteps: [],
      seenHints: [],
      dismissedSections: [],
      welcomeCompletedAt: null,
      tourCompletedAt: null,
      completedAt: null,
      dismissedAt: null,
      preexistingActivity: true,
    }));

    const onboarding = TestBed.inject(OnboardingService);
    const fixture = TestBed.createComponent(OnboardingGuideComponent);
    fixture.componentRef.setInput('mode', 'section');
    fixture.componentRef.setInput('section', 'analysis');
    fixture.detectChanges();

    expect((fixture.nativeElement as HTMLElement).querySelector('.onboarding-section-card')).toBeNull();
    expect(onboarding.canShowHint('first-puzzle-next')).toBe(false);
  });

  it('tracks contextual hints as seen only once', () => {
    const onboarding = TestBed.inject(OnboardingService);
    onboarding.completeMilestone('first-puzzle-solved');

    expect(onboarding.canShowHint('first-puzzle-next')).toBe(true);
    onboarding.markHintSeen('first-puzzle-next');
    expect(onboarding.canShowHint('first-puzzle-next')).toBe(false);

    const stored = JSON.parse(localStorage.getItem(ONBOARDING_STORAGE_KEY) ?? '{}');
    expect(stored.seenHints).toContain('first-puzzle-next');
  });
});
