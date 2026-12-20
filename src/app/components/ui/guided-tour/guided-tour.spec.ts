import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { LibraryService } from '../../../services/library.service';
import { ONBOARDING_STORAGE_KEY, OnboardingService } from '../../../services/onboarding.service';
import { GuidedTourComponent, PUZZLE_TOUR_STEPS } from './guided-tour';

describe('GuidedTourComponent', () => {
  beforeEach(async () => {
    localStorage.removeItem(ONBOARDING_STORAGE_KEY);
    await TestBed.configureTestingModule({
      imports: [GuidedTourComponent],
      providers: [provideZonelessChangeDetection()],
    }).compileComponents();
    TestBed.inject(LibraryService).isLoading.set(false);
  });

  afterEach(() => {
    localStorage.removeItem(ONBOARDING_STORAGE_KEY);
  });

  it('steps through all puzzle tour highlights and persists completion', () => {
    const onboarding = TestBed.inject(OnboardingService);
    const fixture = TestBed.createComponent(GuidedTourComponent);
    fixture.detectChanges();

    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelector('.tour-card')).toBeNull();

    onboarding.activatePuzzleTour();
    fixture.detectChanges();

    expect(root.querySelector('.tour-card')).not.toBeNull();
    expect(root.textContent).toContain('Scacchiera interattiva');
    expect(root.textContent).toContain(`1/${PUZZLE_TOUR_STEPS.length}`);

    for (let index = 1; index < PUZZLE_TOUR_STEPS.length; index++) {
      root.querySelector<HTMLButtonElement>('.tour-nav .ui-btn.accent')?.click();
      fixture.detectChanges();
      expect(root.textContent).toContain(`${index + 1}/${PUZZLE_TOUR_STEPS.length}`);
    }

    // Complete tour on the final step
    root.querySelector<HTMLButtonElement>('.tour-nav .ui-btn.accent')?.click();
    fixture.detectChanges();

    expect(root.querySelector('.tour-card')).toBeNull();
    expect(onboarding.tourActive()).toBe(false);
    const stored = JSON.parse(localStorage.getItem(ONBOARDING_STORAGE_KEY) ?? '{}');
    expect(stored.tourCompletedAt).toBeTruthy();
    expect(stored.dismissedSections).toContain('puzzle');
  });

  it('cancels cleanly on Escape key without marking the tour completed', () => {
    const onboarding = TestBed.inject(OnboardingService);
    const fixture = TestBed.createComponent(GuidedTourComponent);
    onboarding.activatePuzzleTour();
    fixture.detectChanges();

    const card = (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>('.tour-card');
    expect(card).not.toBeNull();
    card?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    fixture.detectChanges();

    expect(onboarding.tourActive()).toBe(false);
    expect(onboarding.state()?.tourCompletedAt ?? null).toBeNull();
  });
});
