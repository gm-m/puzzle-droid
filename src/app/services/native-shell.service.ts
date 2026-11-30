import { Injectable, effect, inject } from '@angular/core';
import { Location } from '@angular/common';
import { Capacitor, SystemBars, SystemBarsStyle } from '@capacitor/core';
import { App } from '@capacitor/app';
import { SettingsService } from './settings.service';

/**
 * Wires native niceties that cost no plugins:
 * - Android hardware back button: behaves like Escape (sheets/dialogs close
 *   first), then navigates back, then minimizes the app.
 * - Status bar content style follows the app theme.
 */
@Injectable({ providedIn: 'root' })
export class NativeShellService {
  private readonly settings = inject(SettingsService);
  private readonly location = inject(Location);
  private readonly native = Capacitor.isNativePlatform();
  private initialized = false;

  init(): void {
    if (this.initialized) {
      return;
    }
    this.initialized = true;

    // Keep SystemBars in sync with the theme (also harmless on web).
    effect(() => {
      const dark = this.settings.settings().darkMode;
      SystemBars.setStyle({ style: dark ? SystemBarsStyle.Dark : SystemBarsStyle.Light }).catch(() => undefined);
    });

    if (!this.native) {
      return;
    }

    void App.addListener('backButton', (event) => {
      // Give open dialogs/sheets a chance to close, like a real Escape key.
      // Dispatch from the open modal so its local key handler runs before global handlers.
      const modals = document.querySelectorAll('[role="dialog"][aria-modal="true"]');
      const target = modals[modals.length - 1] ?? document;
      const escape = new KeyboardEvent('keydown', { key: 'Escape', cancelable: true, bubbles: true });
      if (!target.dispatchEvent(escape)) {
        return;
      }

      if (event.canGoBack) {
        this.location.back();
      } else {
        void App.minimizeApp();
      }
    });
  }
}
