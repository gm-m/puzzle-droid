import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { AppToastComponent } from './app-toast';

describe('AppToastComponent', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [AppToastComponent],
      providers: [provideZonelessChangeDetection()],
    }).compileComponents();
  });

  it('renders message with status role for info and success tones', () => {
    const fixture = TestBed.createComponent(AppToastComponent);
    fixture.componentRef.setInput('message', '1 di 1 file PGN importati.');
    fixture.componentRef.setInput('tone', 'success');
    fixture.detectChanges();

    const aside = (fixture.nativeElement as HTMLElement).querySelector('aside.toast');
    expect(aside?.classList.contains('success')).toBe(true);
    expect(aside?.getAttribute('role')).toBe('status');
    expect(aside?.getAttribute('aria-live')).toBe('polite');
    expect(aside?.textContent).toContain('1 di 1 file PGN importati.');
  });

  it('uses alert role and assertive aria-live for error tone', () => {
    const fixture = TestBed.createComponent(AppToastComponent);
    fixture.componentRef.setInput('message', 'Formato non valido.');
    fixture.componentRef.setInput('tone', 'error');
    fixture.detectChanges();

    const aside = (fixture.nativeElement as HTMLElement).querySelector('aside.toast');
    expect(aside?.classList.contains('error')).toBe(true);
    expect(aside?.getAttribute('role')).toBe('alert');
    expect(aside?.getAttribute('aria-live')).toBe('assertive');
  });

  it('emits closed when the close button is clicked', () => {
    const fixture = TestBed.createComponent(AppToastComponent);
    fixture.componentRef.setInput('message', 'Notifica');
    fixture.detectChanges();

    let closedCount = 0;
    fixture.componentInstance.closed.subscribe(() => {
      closedCount += 1;
    });

    const closeBtn = (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('.toast-close');
    closeBtn?.click();

    expect(closedCount).toBe(1);
  });
});
