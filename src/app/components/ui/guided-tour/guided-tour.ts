import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  HostListener,
  OnDestroy,
  computed,
  effect,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { I18nService, type TranslationKey } from '../../../i18n/i18n.service';
import { OnboardingService } from '../../../services/onboarding.service';
import { AppIconComponent, type AppIconName } from '../app-icon/app-icon';

export interface GuidedTourStep {
  id: string;
  selector: string;
  icon: AppIconName;
  titleKey: TranslationKey;
  descKey: TranslationKey;
  actionKey: TranslationKey;
}

export interface SpotlightRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

export const PUZZLE_TOUR_STEPS: readonly GuidedTourStep[] = [
  {
    id: 'board',
    selector: '[data-tour="puzzle-board"]',
    icon: 'board',
    titleKey: 'onboarding.tour.step.board.title',
    descKey: 'onboarding.tour.step.board.desc',
    actionKey: 'onboarding.tour.step.board.action',
  },
  {
    id: 'turn',
    selector: '[data-tour="puzzle-turn"]',
    icon: 'stopwatch',
    titleKey: 'onboarding.tour.step.turn.title',
    descKey: 'onboarding.tour.step.turn.desc',
    actionKey: 'onboarding.tour.step.turn.action',
  },
  {
    id: 'assist',
    selector: '[data-tour="puzzle-assist"]',
    icon: 'hint',
    titleKey: 'onboarding.tour.step.assist.title',
    descKey: 'onboarding.tour.step.assist.desc',
    actionKey: 'onboarding.tour.step.assist.action',
  },
  {
    id: 'study',
    selector: '[data-tour="puzzle-study"]',
    icon: 'books',
    titleKey: 'onboarding.tour.step.study.title',
    descKey: 'onboarding.tour.step.study.desc',
    actionKey: 'onboarding.tour.step.study.action',
  },
  {
    id: 'nav',
    selector: '[data-tour="puzzle-nav"]',
    icon: 'bookmark',
    titleKey: 'onboarding.tour.step.nav.title',
    descKey: 'onboarding.tour.step.nav.desc',
    actionKey: 'onboarding.tour.step.nav.action',
  },
];

const SPOTLIGHT_PADDING = 6;
const CARD_GAP = 14;
const ESTIMATED_CARD_HEIGHT = 250;

@Component({
  selector: 'app-guided-tour',
  standalone: true,
  imports: [AppIconComponent],
  templateUrl: './guided-tour.html',
  styleUrl: './guided-tour.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GuidedTourComponent implements OnDestroy {
  protected readonly onboarding = inject(OnboardingService);
  protected readonly i18n = inject(I18nService);
  private readonly dialogRef = viewChild<ElementRef<HTMLElement>>('tourCard');

  protected readonly steps = PUZZLE_TOUR_STEPS;
  protected readonly targetRect = signal<SpotlightRect | null>(null);
  protected readonly cardPlacement = signal<'below' | 'above' | 'docked'>('docked');
  protected readonly cardTop = signal<number | null>(null);

  protected readonly stepIndex = computed(() => {
    const raw = this.onboarding.tourStepIndex();
    return Math.min(Math.max(0, raw), this.steps.length - 1);
  });

  protected readonly currentStep = computed(() => this.steps[this.stepIndex()]);
  protected readonly isFirstStep = computed(() => this.stepIndex() === 0);
  protected readonly isLastStep = computed(() => this.stepIndex() === this.steps.length - 1);

  private rafId: number | null = null;
  private settleTimer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    effect(() => {
      const active = this.onboarding.tourActive();
      const step = this.currentStep();
      if (!active) {
        this.clearScheduledMeasurement();
        this.targetRect.set(null);
        return;
      }
      this.measureTarget(step, true);
      setTimeout(() => this.dialogRef()?.nativeElement.focus());
    });
  }

  ngOnDestroy(): void {
    this.clearScheduledMeasurement();
  }

  @HostListener('window:resize')
  @HostListener('window:scroll')
  onViewportChanged(): void {
    if (!this.onboarding.tourActive()) {
      return;
    }
    this.measureTarget(this.currentStep(), false);
  }

  protected onKeydown(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      event.preventDefault();
      this.skip();
      return;
    }
    if (event.key === 'ArrowRight') {
      event.preventDefault();
      this.next();
      return;
    }
    if (event.key === 'ArrowLeft' && !this.isFirstStep()) {
      event.preventDefault();
      this.previous();
    }
  }

  protected previous(): void {
    if (!this.isFirstStep()) {
      this.onboarding.setTourStep(this.stepIndex() - 1);
    }
  }

  protected next(): void {
    if (this.isLastStep()) {
      this.onboarding.completeTour();
      return;
    }
    this.onboarding.setTourStep(this.stepIndex() + 1);
  }

  protected goToStep(index: number): void {
    this.onboarding.setTourStep(index);
  }

  protected skip(): void {
    this.onboarding.cancelTour();
  }

  private clearScheduledMeasurement(): void {
    if (this.rafId !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.settleTimer !== null) {
      clearTimeout(this.settleTimer);
      this.settleTimer = null;
    }
  }

  private measureTarget(step: GuidedTourStep, scrollIntoView: boolean): void {
    this.clearScheduledMeasurement();
    if (typeof document === 'undefined' || typeof window === 'undefined') {
      this.targetRect.set(null);
      this.cardPlacement.set('docked');
      this.cardTop.set(null);
      return;
    }

    const compute = (shouldScroll: boolean) => {
      const target = document.querySelector<HTMLElement>(step.selector);
      if (!target) {
        this.targetRect.set(null);
        this.cardPlacement.set('docked');
        this.cardTop.set(null);
        return;
      }

      if (shouldScroll && typeof target.scrollIntoView === 'function') {
        target.scrollIntoView({ behavior: 'auto', block: 'center', inline: 'nearest' });
      }

      const rect = target.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) {
        this.targetRect.set(null);
        this.cardPlacement.set('docked');
        this.cardTop.set(null);
        return;
      }

      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const top = Math.max(4, rect.top - SPOTLIGHT_PADDING);
      const left = Math.max(4, rect.left - SPOTLIGHT_PADDING);
      const right = Math.min(vw - 4, rect.right + SPOTLIGHT_PADDING);
      const bottom = Math.min(vh - 4, rect.bottom + SPOTLIGHT_PADDING);
      const spotlight: SpotlightRect = {
        top,
        left,
        width: Math.max(0, right - left),
        height: Math.max(0, bottom - top),
      };
      this.targetRect.set(spotlight);

      const spaceBelow = vh - (spotlight.top + spotlight.height);
      const spaceAbove = spotlight.top;
      if (spaceBelow >= ESTIMATED_CARD_HEIGHT + CARD_GAP) {
        this.cardPlacement.set('below');
        this.cardTop.set(spotlight.top + spotlight.height + CARD_GAP);
      } else if (spaceAbove >= ESTIMATED_CARD_HEIGHT + CARD_GAP) {
        this.cardPlacement.set('above');
        this.cardTop.set(Math.max(12, spotlight.top - ESTIMATED_CARD_HEIGHT - CARD_GAP));
      } else {
        this.cardPlacement.set('docked');
        this.cardTop.set(null);
      }
    };

    if (typeof requestAnimationFrame === 'function') {
      this.rafId = requestAnimationFrame(() => {
        this.rafId = null;
        compute(scrollIntoView);
        this.settleTimer = setTimeout(() => {
          this.settleTimer = null;
          compute(false);
        }, 180);
      });
    } else {
      compute(scrollIntoView);
    }
  }
}
