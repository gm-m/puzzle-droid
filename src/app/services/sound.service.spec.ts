import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { SettingsService } from './settings.service';
import { SoundService } from './sound.service';

describe('SoundService', () => {
  let service: SoundService;
  let settings: SettingsService;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [provideZonelessChangeDetection()],
    });
    service = TestBed.inject(SoundService);
    settings = TestBed.inject(SettingsService);
  });

  it('classifies chess moves by check, promotion, castling, capture, and quiet move', () => {
    expect(service.classifyMove({ san: 'Qh5+' })).toBe('check');
    expect(service.classifyMove({ san: 'Qh5#' })).toBe('check');
    expect(service.classifyMove({ san: 'e8=Q', flags: 'np' })).toBe('promote');
    expect(service.classifyMove({ san: 'O-O', flags: 'k' })).toBe('castle');
    expect(service.classifyMove({ san: 'Nxf3', captured: 'p' })).toBe('capture');
    expect(service.classifyMove({ san: 'Nf3' })).toBe('move');
  });

  it('does not throw when playing sounds with or without AudioContext', () => {
    expect(() => service.play('move')).not.toThrow();
    expect(() => service.play('success')).not.toThrow();
    settings.updateSettings({ soundEnabled: false });
    expect(() => service.play('error')).not.toThrow();
  });
});
