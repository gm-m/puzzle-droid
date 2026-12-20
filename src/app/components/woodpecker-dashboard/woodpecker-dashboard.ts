import { CommonModule } from '@angular/common';
import { Component, computed, inject, OnDestroy, OnInit, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import type {
  HardSetPuzzleSummary,
  ImprovementPoint,
  WoodpeckerCycleSnapshot,
  WoodpeckerDashboardData,
  WoodpeckerPuzzleCycleStatus,
  WoodpeckerPuzzleStatusSummary,
} from '../../models/woodpecker.models';
import { WoodpeckerAnalyticsService } from '../../services/woodpecker-analytics.service';
import { AppIconComponent } from '../ui/app-icon/app-icon';
import { StatusBadgeComponent, type StatusBadgeTone } from '../ui/status-badge/status-badge';
import { EmptyStateComponent } from '../ui/empty-state/empty-state';
import { OnboardingGuideComponent } from '../ui/onboarding-guide/onboarding-guide';
import { Subscription } from 'rxjs';

import { LibraryService } from '../../services/library.service';
import { I18nService, type TranslationKey } from '../../i18n/i18n.service';
import { tacticalThemes } from '../../utils/tactical-themes';

@Component({
  selector: 'app-woodpecker-dashboard',
  standalone: true,
  imports: [CommonModule, RouterLink, AppIconComponent, StatusBadgeComponent, EmptyStateComponent, OnboardingGuideComponent],
  templateUrl: './woodpecker-dashboard.html',
  styleUrl: './woodpecker-dashboard.scss',
})
export class WoodpeckerDashboardComponent implements OnInit, OnDestroy {
  protected readonly i18n = inject(I18nService);
  readonly data = signal<WoodpeckerDashboardData | null>(null);
  readonly availablePgns = signal<Array<{ pgnId: string; pgnName: string }>>([]);
  private readonly library = inject(LibraryService);
  readonly themes = computed(() => {
    const id = this.data()?.pgnId;
    const item = this.library.all().find(i => i.id === id);
    const counts = new Map<string, {hits:number; total:number}>();
    if (item) for (const p of this.analytics.themeResults(item.id)) {
      for (const theme of tacticalThemes(item.games[p.puzzleIndex])) {
        const count = counts.get(theme) ?? {hits:0,total:0};
        count.hits += p.correctAttempts;
        count.total += p.correctAttempts + p.wrongAttempts + p.skippedAttempts;
        counts.set(theme,count);
      }
    }
    return [...counts].map(([label,c]) => ({label, accuracy:Math.round(100*c.hits/c.total)})).sort((a,b) => a.accuracy-b.accuracy);
  });
  readonly tabs: ReadonlyArray<{ id: 'overview' | 'review' | 'cycles'; labelKey: TranslationKey }> = [
    { id: 'overview', labelKey: 'wp.tab.overview' },
    { id: 'review', labelKey: 'wp.tab.review' },
    { id: 'cycles', labelKey: 'wp.tab.cycles' },
  ];
  readonly activeTab = signal<'overview' | 'review' | 'cycles'>('overview');
  readonly trendScope = signal<'pgn' | 'global'>('pgn');
  readonly statuses: ReadonlyArray<{ id: 'unseen' | 'solved' | 'slow' | 'failed'; labelKey: TranslationKey }> = [
    { id: 'unseen', labelKey: 'wp.status.unseen' },
    { id: 'solved', labelKey: 'wp.status.solved' },
    { id: 'slow', labelKey: 'wp.status.slow' },
    { id: 'failed', labelKey: 'wp.status.failed' },
  ];
  readonly trend = computed(() => {
    const vm = this.data();
    const points = this.trendScope() === 'pgn' ? vm?.pgnImprovement : vm?.globalImprovement;
    const byDay = new Map(points?.map((point) => [point.label, point]));
    const today = new Date();

    return Array.from({ length: 14 }, (_, index): ImprovementPoint => {
      const day = new Date(today);
      day.setUTCDate(today.getUTCDate() - (13 - index));
      const label = day.toISOString().slice(0, 10);
      return byDay.get(label) ?? { label, attempts: 0, accuracy: 0 };
    });
  });

  private routeSub: Subscription | null = null;

  constructor(
    private readonly route: ActivatedRoute,
    private readonly router: Router,
    private readonly analytics: WoodpeckerAnalyticsService,
  ) {}

  ngOnInit(): void {
    void this.library.load().then(() => {
      const id = this.route.snapshot.paramMap.get('pgnId');
      if (id) this.data.set(this.analytics.getDashboardData(id));
    });
    this.availablePgns.set(this.analytics.getAvailablePgns());
    this.routeSub = this.route.paramMap.subscribe((params) => {
      this.availablePgns.set(this.analytics.getAvailablePgns());
      this.activeTab.set('overview');
      this.trendScope.set('pgn');
      const pgnId = params.get('pgnId');
      if (!pgnId) {
        const latest = this.analytics.getLatestPgnId();
        if (latest) {
          void this.router.navigate(['/woodpecker-dashboard', latest], { replaceUrl: true });
          return;
        }

        this.data.set(null);
        return;
      }

      this.data.set(this.analytics.getDashboardData(pgnId));
    });
  }

  ngOnDestroy(): void {
    this.routeSub?.unsubscribe();
    this.routeSub = null;
  }

  onPgnSwitch(event: Event): void {
    const pgnId = (event.target as HTMLSelectElement).value;
    if (pgnId && pgnId !== this.data()?.pgnId) {
      void this.router.navigate(['/woodpecker-dashboard', pgnId]);
    }
  }

  riskClass(risk: 'basso' | 'medio' | 'alto'): string {
    return `risk-${risk}`;
  }

  onTabKeydown(event: KeyboardEvent, index: number, tabList: HTMLElement): void {
    const last = this.tabs.length - 1;
    let next: number;
    switch (event.key) {
      case 'ArrowLeft':
        next = index === 0 ? last : index - 1;
        break;
      case 'ArrowRight':
        next = index === last ? 0 : index + 1;
        break;
      case 'Home':
        next = 0;
        break;
      case 'End':
        next = last;
        break;
      default:
        return;
    }

    event.preventDefault();
    this.activeTab.set(this.tabs[next].id);
    tabList.querySelectorAll<HTMLButtonElement>('button')[next]?.focus();
  }

  riskLabel(risk: 'basso' | 'medio' | 'alto'): string {
    switch (risk) {
      case 'alto':
        return this.i18n.t('wp.risk.high');
      case 'medio':
        return this.i18n.t('wp.risk.medium');
      default:
        return this.i18n.t('wp.risk.low');
    }
  }

  statusLabel(status: WoodpeckerPuzzleCycleStatus): string {
    switch (status) {
      case 'solved':
        return this.i18n.t('wp.status.solved');
      case 'slow':
        return this.i18n.t('wp.status.slow');
      case 'failed':
        return this.i18n.t('library.status.failed');
      default:
        return this.i18n.t('wp.status.todo');
    }
  }

  statusTone(status: WoodpeckerPuzzleCycleStatus): StatusBadgeTone {
    switch (status) {
      case 'solved':
        return 'success';
      case 'slow':
        return 'warning';
      case 'failed':
        return 'danger';
      default:
        return 'neutral';
    }
  }

  deltaClass(value: number, reverse = false): string {
    if (value === 0) {
      return 'delta-neutral';
    }

    const positive = reverse ? value < 0 : value > 0;
    return positive ? 'delta-positive' : 'delta-negative';
  }

  formatDeltaPercent(value: number): string {
    return `${value > 0 ? '+' : ''}${value}%`;
  }

  formatDeltaSeconds(deltaMs: number): string {
    const seconds = deltaMs / 1000;
    return `${seconds > 0 ? '+' : ''}${seconds.toFixed(1)}s`;
  }

  private formatLocaleDate(value: number, options: Intl.DateTimeFormatOptions): string {
    return new Intl.DateTimeFormat(this.i18n.locale(), options).format(new Date(value));
  }

  formatDuration(durationMs: number): string {
    const tenths = Math.round(durationMs / 100);
    const hours = Math.floor(tenths / 36_000);
    const minutes = Math.floor(tenths / 600) % 60;
    const seconds = this.i18n.formatNumber((tenths % 600) / 10, { maximumFractionDigits: 1 });

    if (hours > 0) {
      return `${hours}h ${minutes}m ${seconds}s`;
    }

    return minutes > 0 ? `${minutes}m ${seconds}s` : `${seconds}s`;
  }

  formatDueDate(value: number): string {
    if (!value) {
      return '-';
    }

    return this.formatLocaleDate(value, {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
  }

  resumeWoodpecker(vm: WoodpeckerDashboardData): void {
    if (!vm.hasResumeSession || vm.resumePuzzleIndex === null) {
      return;
    }

    void this.router.navigate(['/analysis'], {
      queryParams: {
        resumeWoodpecker: 1,
        pgnId: vm.pgnId,
        puzzleIndex: vm.resumePuzzleIndex,
      },
    });
  }

  openFailedPuzzle(vm: WoodpeckerDashboardData, puzzleIndex: number): void {
    void this.router.navigate(['/analysis'], {
      queryParams: {
        resumeWoodpecker: 1,
        pgnId: vm.pgnId,
        puzzleIndex,
      },
    });
  }

  formatDate(value: number | null): string {
    if (!value) {
      return '-';
    }

    return this.formatLocaleDate(value, {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
  }

  trendDay(label: string): string {
    return new Intl.DateTimeFormat(this.i18n.locale(), {
      day: '2-digit',
      month: 'short',
      timeZone: 'UTC',
    }).format(new Date(label));
  }

  trendTitle(point: ImprovementPoint): string {
    const day = this.trendDay(point.label);
    return point.attempts
      ? this.i18n.t('wp.trend.title', { day, acc: point.accuracy, attempts: point.attempts })
      : this.i18n.t('wp.trend.noAttempts', { day });
  }

  trackByCycle(_: number, cycle: WoodpeckerCycleSnapshot): number {
    return cycle.cycle;
  }

  trackByPoint(_: number, point: ImprovementPoint): string {
    return point.label;
  }

  trackByFailedPuzzle(_: number, failed: { puzzleIndex: number }): number {
    return failed.puzzleIndex;
  }

  trackByPuzzleSummary(_: number, puzzle: WoodpeckerPuzzleStatusSummary): number {
    return puzzle.puzzleIndex;
  }

  trackByHardSet(_: number, puzzle: HardSetPuzzleSummary): number {
    return puzzle.puzzleIndex;
  }

  trackByPgn(_: number, pgn: { pgnId: string; pgnName: string }): string {
    return pgn.pgnId;
  }
}
