import { Injectable, inject } from '@angular/core';
import { SettingsService } from './settings.service';

export type ChessSoundKind = 'move' | 'capture' | 'check' | 'castle' | 'promote' | 'success' | 'error';

export interface MoveSoundInfo {
  captured?: string;
  flags?: string;
  san?: string;
}

@Injectable({ providedIn: 'root' })
export class SoundService {
  private readonly settings = inject(SettingsService).settings;
  private ctx: AudioContext | null = null;

  classifyMove(move?: MoveSoundInfo | null): ChessSoundKind {
    if (!move) return 'move';
    if (move.san?.includes('+') || move.san?.includes('#')) return 'check';
    if (move.flags?.includes('p') || move.san?.includes('=')) return 'promote';
    if (move.flags?.includes('k') || move.flags?.includes('q') || move.san?.startsWith('O-O')) return 'castle';
    if (move.captured || move.san?.includes('x')) return 'capture';
    return 'move';
  }

  playMove(move?: MoveSoundInfo | null): void {
    this.play(this.classifyMove(move));
  }

  play(kind: ChessSoundKind): void {
    if (!this.settings().soundEnabled) return;
    const ctx = this.audioContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    switch (kind) {
      case 'move':
        this.tone(ctx, now, 210, 115, 0.045, 0.14, 'triangle');
        break;
      case 'capture':
        this.tone(ctx, now, 320, 105, 0.065, 0.2, 'triangle');
        this.tone(ctx, now + 0.012, 140, 75, 0.05, 0.16, 'sine');
        break;
      case 'castle':
        this.tone(ctx, now, 210, 115, 0.04, 0.13, 'triangle');
        this.tone(ctx, now + 0.075, 240, 130, 0.045, 0.14, 'triangle');
        break;
      case 'promote':
        this.tone(ctx, now, 520, 520, 0.07, 0.12, 'sine');
        this.tone(ctx, now + 0.065, 780, 780, 0.11, 0.14, 'sine');
        break;
      case 'check':
        this.tone(ctx, now, 620, 560, 0.08, 0.16, 'triangle');
        this.tone(ctx, now + 0.055, 860, 780, 0.09, 0.14, 'sine');
        break;
      case 'success':
        this.tone(ctx, now, 523.25, 523.25, 0.08, 0.11, 'sine');
        this.tone(ctx, now + 0.07, 659.25, 659.25, 0.08, 0.12, 'sine');
        this.tone(ctx, now + 0.14, 783.99, 783.99, 0.14, 0.13, 'sine');
        break;
      case 'error':
        this.tone(ctx, now, 195, 140, 0.14, 0.16, 'sawtooth');
        break;
    }
  }

  private audioContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return null;
      try {
        this.ctx = new Ctor();
      } catch {
        return null;
      }
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private tone(
    ctx: AudioContext,
    start: number,
    freqStart: number,
    freqEnd: number,
    duration: number,
    peakGain: number,
    type: OscillatorType,
  ): void {
    try {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freqStart, start);
      if (freqEnd !== freqStart) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), start + duration);
      }
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(peakGain, start + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + duration + 0.01);
    } catch {
      // Ignore audio scheduling failures on restricted devices.
    }
  }
}
