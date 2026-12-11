import { Component, inject } from '@angular/core';
import type { Key } from 'chessground/types';
import { SettingsService } from '../../services/settings.service';
import { AppSettings } from '../../models/settings.models';
import { WoodpeckerAnalyticsService } from '../../services/woodpecker-analytics.service';
import { ChessBoardComponent } from '../chess-board/chess-board';
import { AppDialogComponent } from '../ui/app-dialog/app-dialog';

@Component({
  selector: 'app-settings-panel',
  standalone: true,
  imports: [AppDialogComponent, ChessBoardComponent],
  templateUrl: './settings-panel.html',
  styleUrl: './settings-panel.scss'
})
export class SettingsPanelComponent {
  private readonly settingsService = inject(SettingsService);
  private readonly woodpeckerAnalytics = inject(WoodpeckerAnalyticsService);

  readonly previewFen = 'r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R b KQkq - 3 3';
  readonly previewLastMove: [Key, Key] = ['f1', 'c4'];
  readonly settings = this.settingsService.settings;
  backupFeedback = '';
  backupFeedbackKind: 'success' | 'error' | 'info' = 'info';
  isImportingBackup = false;
  isResetConfirmationOpen = false;

  updateSetting<K extends keyof AppSettings>(key: K, value: AppSettings[K]): void {
    this.settingsService.updateSettings({ [key]: value });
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

  onToggleChange(key: 'autoQueen' | 'puzzleEngineCheck' | 'soundEnabled', event: Event): void {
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
    this.setBackupFeedback('Impostazioni ripristinate ai valori predefiniti.', 'success');
  }

  async exportBackup(): Promise<void> {
    const payload = await this.woodpeckerAnalytics.exportBackupBundle();
    const blob = new Blob([payload], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `puzzle-droid-backup-${timestamp}.json`;
    anchor.click();
    URL.revokeObjectURL(url);
    this.setBackupFeedback('Backup esportato con successo.', 'success');
  }

  async onBackupFileSelected(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) {
      return;
    }

    this.isImportingBackup = true;
    this.setBackupFeedback(`Importazione di ${file.name} in corso…`, 'info');
    try {
      const raw = await file.text();
      const result = await this.woodpeckerAnalytics.importBackupBundle(raw);
      this.setBackupFeedback(`${file.name}: ${result.message}`, result.ok ? 'success' : 'error');
    } catch {
      this.setBackupFeedback(`${file.name}: impossibile leggere il file selezionato.`, 'error');
    } finally {
      this.isImportingBackup = false;
      input.value = '';
    }
  }

  private setBackupFeedback(message: string, kind: 'success' | 'error' | 'info'): void {
    this.backupFeedback = message;
    this.backupFeedbackKind = kind;
  }
}
