import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { BoardEditorComponent } from './board-editor';

describe('BoardEditorComponent', () => {
  it('uses dark squares for a1 and h8 and light squares for a8 and h1 in both orientations', async () => {
    await TestBed.configureTestingModule({
      imports: [BoardEditorComponent],
      providers: [provideZonelessChangeDetection(), provideRouter([])],
    }).compileComponents();

    const fixture = TestBed.createComponent(BoardEditorComponent);
    const component = fixture.componentInstance as unknown as {
      squares(): Array<{ name: string; light: boolean }>;
      flip(): void;
    };
    const expectStandardColors = () => {
      const colors = new Map(component.squares().map((sq) => [sq.name, sq.light]));
      expect(colors.get('a1')).toBe(false);
      expect(colors.get('h8')).toBe(false);
      expect(colors.get('a8')).toBe(true);
      expect(colors.get('h1')).toBe(true);
    };

    expectStandardColors();
    component.flip();
    expectStandardColors();
  });
});
