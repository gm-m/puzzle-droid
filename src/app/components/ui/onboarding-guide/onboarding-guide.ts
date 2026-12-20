import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { Router } from '@angular/router';
import { I18nService, type TranslationKey } from '../../../i18n/i18n.service';
import {
  OnboardingService,
  type OnboardingGoal,
  type OnboardingMilestone,
  type OnboardingSection,
} from '../../../services/onboarding.service';
import { AppBottomSheetComponent } from '../app-bottom-sheet/app-bottom-sheet';
import { AppIconComponent, type AppIconName } from '../app-icon/app-icon';

export interface OnboardingStep {
  id: string;
  icon: AppIconName;
  titleKey: TranslationKey;
  descKey: TranslationKey;
}

export type OnboardingAction =
  | 'start-sample'
  | 'start-tour'
  | 'import-file'
  | 'import-paste'
  | 'open-latest-collection'
  | 'open-analysis';

interface OnboardingGoalDefinition {
  id: OnboardingGoal;
  icon: AppIconName;
  titleKey: TranslationKey;
  descKey: TranslationKey;
  action?: OnboardingAction;
}

interface OnboardingChecklistItem {
  milestone: OnboardingMilestone;
  titleKey: TranslationKey;
  descKey: TranslationKey;
  action?: OnboardingAction;
  actionKey?: TranslationKey;
  secondaryAction?: OnboardingAction;
  secondaryActionKey?: TranslationKey;
}

interface SectionGuideDefinition {
  icon: AppIconName;
  titleKey: TranslationKey;
  descKey: TranslationKey;
  showTourButton?: boolean;
}

export const ONBOARDING_STEPS: readonly OnboardingStep[] = [
  {
    id: 'library',
    icon: 'books',
    titleKey: 'onboarding.step.library.title',
    descKey: 'onboarding.step.library.desc',
  },
  {
    id: 'analysis',
    icon: 'board',
    titleKey: 'onboarding.step.analysis.title',
    descKey: 'onboarding.step.analysis.desc',
  },
  {
    id: 'training',
    icon: 'bolt',
    titleKey: 'onboarding.step.training.title',
    descKey: 'onboarding.step.training.desc',
  },
  {
    id: 'woodpecker',
    icon: 'chart',
    titleKey: 'onboarding.step.woodpecker.title',
    descKey: 'onboarding.step.woodpecker.desc',
  },
];

const SECTION_GUIDES: Record<OnboardingSection, SectionGuideDefinition> = {
  library: {
    icon: 'books',
    titleKey: 'onboarding.section.library.title',
    descKey: 'onboarding.section.library.desc',
    showTourButton: true,
  },
  'library-detail': {
    icon: 'list',
    titleKey: 'onboarding.section.libraryDetail.title',
    descKey: 'onboarding.section.libraryDetail.desc',
  },
  puzzle: {
    icon: 'hint',
    titleKey: 'onboarding.section.puzzle.title',
    descKey: 'onboarding.section.puzzle.desc',
    showTourButton: true,
  },
  analysis: {
    icon: 'board',
    titleKey: 'onboarding.section.analysis.title',
    descKey: 'onboarding.section.analysis.desc',
  },
  rush: {
    icon: 'bolt',
    titleKey: 'onboarding.section.rush.title',
    descKey: 'onboarding.section.rush.desc',
  },
  woodpecker: {
    icon: 'chart',
    titleKey: 'onboarding.section.woodpecker.title',
    descKey: 'onboarding.section.woodpecker.desc',
  },
};

const ONBOARDING_GOALS: readonly OnboardingGoalDefinition[] = [
  {
    id: 'sample',
    icon: 'play',
    titleKey: 'onboarding.goal.sample.title',
    descKey: 'onboarding.goal.sample.desc',
    action: 'start-sample',
  },
  {
    id: 'import',
    icon: 'books',
    titleKey: 'onboarding.goal.import.title',
    descKey: 'onboarding.goal.import.desc',
  },
  {
    id: 'analysis',
    icon: 'board',
    titleKey: 'onboarding.goal.analysis.title',
    descKey: 'onboarding.goal.analysis.desc',
    action: 'open-analysis',
  },
];

const ONBOARDING_CHECKLISTS: Record<OnboardingGoal, readonly OnboardingChecklistItem[]> = {
  sample: [
    {
      milestone: 'starter-launched',
      titleKey: 'onboarding.checklist.sample.start.title',
      descKey: 'onboarding.checklist.sample.start.desc',
      action: 'start-sample',
      actionKey: 'onboarding.action.startSample',
    },
    {
      milestone: 'first-puzzle-solved',
      titleKey: 'onboarding.checklist.sample.solve.title',
      descKey: 'onboarding.checklist.sample.solve.desc',
    },
  ],
  import: [
    {
      milestone: 'pgn-imported',
      titleKey: 'onboarding.checklist.import.imported.title',
      descKey: 'onboarding.checklist.import.imported.desc',
      action: 'import-file',
      actionKey: 'onboarding.action.importFile',
      secondaryAction: 'import-paste',
      secondaryActionKey: 'onboarding.action.importPaste',
    },
    {
      milestone: 'collection-opened',
      titleKey: 'onboarding.checklist.import.open.title',
      descKey: 'onboarding.checklist.import.open.desc',
      action: 'open-latest-collection',
      actionKey: 'onboarding.action.openCollection',
    },
  ],
  analysis: [
    {
      milestone: 'analysis-visited',
      titleKey: 'onboarding.checklist.analysis.open.title',
      descKey: 'onboarding.checklist.analysis.open.desc',
      action: 'open-analysis',
      actionKey: 'onboarding.action.openAnalysis',
    },
  ],
};

@Component({
  selector: 'app-onboarding-guide',
  standalone: true,
  imports: [AppIconComponent, AppBottomSheetComponent],
  templateUrl: './onboarding-guide.html',
  styleUrl: './onboarding-guide.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OnboardingGuideComponent {
  protected readonly onboarding = inject(OnboardingService);
  protected readonly i18n = inject(I18nService);
  private readonly router = inject(Router, { optional: true });
  private readonly welcomeDialogRef = viewChild<ElementRef<HTMLElement>>('welcomeDialog');

  readonly mode = input<'inline' | 'sheet' | 'welcome' | 'section'>('inline');
  readonly section = input<OnboardingSection>('library');
  readonly actionRequested = output<OnboardingAction>();

  protected readonly welcomeStep = signal<1 | 2>(1);
  protected readonly steps = ONBOARDING_STEPS;
  protected readonly goals = ONBOARDING_GOALS;
  protected readonly sectionGuide = computed(() => SECTION_GUIDES[this.section()]);
  protected readonly showSection = computed(
    () => this.mode() === 'section' && this.onboarding.canShowSectionGuide(this.section()),
  );
  protected readonly selectedGoal = computed(() => {
    const goal = this.onboarding.selectedGoal();
    return this.goals.find((entry) => entry.id === goal) ?? null;
  });
  protected readonly checklistItems = computed(() => {
    const goal = this.selectedGoal();
    return goal ? ONBOARDING_CHECKLISTS[goal.id] : [];
  });
  protected readonly completedChecklistCount = computed(() =>
    this.checklistItems().filter((item) => this.onboarding.hasMilestone(item.milestone)).length,
  );
  protected readonly firstIncompleteMilestone = computed(() =>
    this.checklistItems().find((item) => !this.onboarding.hasMilestone(item.milestone))?.milestone ?? null,
  );
  protected readonly showLibraryChecklist = computed(() => {
    if (this.section() !== 'library') {
      return false;
    }
    const items = this.checklistItems();
    return items.length > 0 && this.completedChecklistCount() < items.length;
  });

  constructor() {
    effect(() => {
      if (this.mode() === 'welcome' && this.onboarding.showWelcomeModal()) {
        this.welcomeStep.set(1);
        setTimeout(() => this.welcomeDialogRef()?.nativeElement.focus());
      }
    });
  }

  protected chooseGoal(goal: OnboardingGoalDefinition): void {
    this.onboarding.selectGoal(goal.id);
    if (goal.action) {
      this.actionRequested.emit(goal.action);
    }
  }

  protected chooseWelcomeGoal(goal: OnboardingGoalDefinition): void {
    this.onboarding.selectGoal(goal.id);
    this.onboarding.completeWelcome();
    if (goal.id === 'sample') {
      this.onboarding.startSamplePuzzle();
      return;
    }
    if (goal.id === 'analysis') {
      void this.router?.navigate(['/analysis']);
      return;
    }
    void this.router?.navigate(['/library']);
  }

  protected startGuidedTour(): void {
    if (this.mode() === 'section' && this.section() === 'puzzle') {
      this.onboarding.activatePuzzleTour();
      return;
    }
    this.onboarding.startPuzzleTour();
  }

  protected finishWelcome(): void {
    this.onboarding.completeWelcome();
  }

  protected onWelcomeKeydown(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      event.preventDefault();
      this.finishWelcome();
    }
  }

  protected dismissSection(): void {
    this.onboarding.dismissSection(this.section());
  }

  protected requestAction(action: OnboardingAction): void {
    this.actionRequested.emit(action);
  }

  protected changeGoal(): void {
    this.onboarding.resetGoal();
  }

  protected isComplete(milestone: OnboardingMilestone): boolean {
    return this.onboarding.hasMilestone(milestone);
  }

  protected skip(): void {
    this.onboarding.dismiss();
  }

  protected replayWelcome(): void {
    this.onboarding.openWelcomeModal();
  }

  protected restoreSectionGuides(): void {
    this.onboarding.resetSectionGuides();
    this.onboarding.closeSheet();
  }
}
