import { Injectable, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';

interface SharedPgnPlugin {
  addListener(event: 'received', listener: (data: { text: string }) => void): Promise<PluginListenerHandle>;
}

const SharedPgn = registerPlugin<SharedPgnPlugin>('SharedPgn');

/** Receives PGN sent from other Android apps ("Share" or "Open with") and hands it to the analysis board. */
@Injectable({ providedIn: 'root' })
export class SharedPgnService {
  private readonly router = inject(Router);
  /** Text waiting for the workspace, which clears it once handled. */
  readonly pending = signal<string | null>(null);

  init(): void {
    if (Capacitor.isNativePlatform()) {
      void SharedPgn.addListener('received', ({ text }) => void this.receive(text));
    }
  }

  async receive(text: string): Promise<void> {
    await this.router.navigate(['/analysis']);
    this.pending.set(text);
  }
}
