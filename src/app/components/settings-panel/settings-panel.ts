import type { BackupPreview } from '../../services/backup';
import { exportDocument } from '../../utils/document-export';
import { Component, inject, signal } from '@angular/core';
import type { Key } from 'chessground/types';
import { SettingsService } from '../../services/settings.service';
import { AppLanguage, AppSettings } from '../../models/settings.models';
import { I18nService } from '../../i18n/i18n.service';
import { OnboardingService } from '../../services/onboarding.service';
import { WoodpeckerAnalyticsService } from '../../services/woodpecker-analytics.service';
import { ChessBoardComponent } from '../chess-board/chess-board';
import { AppDialogComponent } from '../ui/app-dialog/app-dialog';
import { AppIconComponent } from '../ui/app-icon/app-icon';

@Component({
  selector: 'app-settings-panel',
  standalone: true,
  imports: [AppDialogComponent, AppIconComponent, ChessBoardComponent],
  templateUrl: './settings-panel.html',
  styleUrl: './settings-panel.scss'
})
export class SettingsPanelComponent {
  private readonly settingsService = inject(SettingsService);
  protected readonly i18n = inject(I18nService);
  protected readonly onboarding = inject(OnboardingService);
  private readonly woodpeckerAnalytics = inject(WoodpeckerAnalyticsService);

  readonly previewFen = 'r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R b KQkq - 3 3';
  readonly previewLastMove: [Key, Key] = ['f1', 'c4'];
  readonly settings = this.settingsService.settings;
  readonly feedback = signal({message:'', kind:'info'});
  readonly busy = signal(false);
  readonly preview = signal<BackupPreview | null>(null);
  readonly erase = signal(false);
  readonly lastBackup = signal(this.savedDate());
  readonly webDownload = signal(false);

  private savedDate() {
    try { return localStorage.getItem('puzzle-droid-backup-date'); } catch { return null; }
  }

  rememberBackup() {
    const date = this.i18n.formatDate(new Date());
    this.lastBackup.set(date);
    this.webDownload.set(false);
    try { localStorage.setItem('puzzle-droid-backup-date',date); } catch { /* Optional metadata. */ }
  }

  isResetConfirmationOpen = false;

  updateSetting<K extends keyof AppSettings>(key: K, value: AppSettings[K]): void {
    this.settingsService.updateSettings({ [key]: value });
  }

  onLanguageChange(event: Event): void {
    const value = (event.target as HTMLSelectElement).value as AppLanguage;
    this.i18n.setLanguage(value);
  }
  
  onThemeChange(event: Event): void {
    const value = (event.target as HTMLSelectElement).value as AppSettings['boardTheme'];
    this.updateSetting('boardTheme', value);
  }

  onPieceSetChange(event: Event): void {
    const value = (event.target as HTMLSelectElement).value as AppSettings['pieceSet'];
    this.updateSetting('pieceSet', value);
  }

  on3dChange(event: Event): void {
    const checked = (event.target as HTMLInputElement).checked;
    this.updateSetting('is3d', checked);
  }

  onDarkModeChange(event: Event): void {
    const checked = (event.target as HTMLInputElement).checked;
    this.updateSetting('darkMode', checked);
  }

  onCoordinatesChange(event: Event): void {
    const checked = (event.target as HTMLInputElement).checked;
    this.updateSetting('showCoordinates', checked);
  }

  onHighlightChange(event: Event): void {
    const checked = (event.target as HTMLInputElement).checked;
    this.updateSetting('highlightLastMove', checked);
  }

  onToggleChange(key: 'autoQueen' | 'puzzleEngineCheck' | 'soundEnabled' | 'multiPvArrows' | 'manualDrawing', event: Event): void {
    this.updateSetting(key, (event.target as HTMLInputElement).checked);
  }

  openResetConfirmation(): void {
    this.isResetConfirmationOpen = true;
  }

  closeResetConfirmation(): void {
    this.isResetConfirmationOpen = false;
  }

  confirmResetSettings(): void {
    this.settingsService.resetToDefault();
    this.closeResetConfirmation();
    this.setBackupFeedback(this.i18n.t('settings.reset.done'), 'success');
  }

  async exportBackup(): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    this.webDownload.set(false);
    this.setBackupFeedback(this.i18n.t('settings.backup.preparing'));
    try {
      const payload = await this.woodpeckerAnalytics.exportBackupBundle();
      const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
      const message = await exportDocument('puzzle-droid-backup-' + timestamp + '.json', payload);
      if (message === 'File salvato.') {
        this.rememberBackup();
        this.setBackupFeedback(this.i18n.t('settings.backup.saved'));
      } else if (message === 'Salvataggio annullato.') {
        this.setBackupFeedback(this.i18n.t('settings.backup.cancelled'));
      } else if (message.startsWith('Download')) {
        this.webDownload.set(true);
        this.setBackupFeedback(this.i18n.t('settings.backup.downloadStarted'));
      } else {
        this.setBackupFeedback(message);
      }
    } catch {
      this.setBackupFeedback(this.i18n.t('settings.backup.exportError'), 'error');
    } finally { this.busy.set(false); }
  }

  async onBackupFileSelected(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file || this.busy()) return;
    this.busy.set(true);
    this.webDownload.set(false);
    this.setBackupFeedback(this.i18n.t('settings.backup.verifying'));
    try {
      this.preview.set(await this.woodpeckerAnalytics.previewBackup(await file.text()));
      this.setBackupFeedback('');
    } catch {
      this.setBackupFeedback(this.i18n.t('settings.backup.importError'), 'error');
    } finally { this.busy.set(false); }
  }

  formatDate(date: number) { return this.i18n.formatDate(date); }

  async confirmDataChange(): Promise<void> {
    const data = this.preview();
    if (this.busy() || (!data && !this.erase())) return;
    this.busy.set(true);
    try {
      if (data) await this.woodpeckerAnalytics.restore(data);
      else await this.woodpeckerAnalytics.eraseDeviceData();
    } catch {
      this.setBackupFeedback(this.i18n.t('settings.backup.operationError'), 'error');
      this.busy.set(false);
      this.erase.set(false);
      this.preview.set(null);
      return;
    }
    // Rehydrate the entire application, including services belonging to inactive routes.
    location.replace(new URL('library?data=' + (data ? 'restored' : 'cleared'), document.baseURI).href);
  }

  private setBackupFeedback(message: string, kind = 'info'): void {
    this.feedback.set({message,kind});
  }
}
