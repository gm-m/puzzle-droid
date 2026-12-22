import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { describe, expect, it, vi } from 'vitest';
import { SoundService } from '../../services/sound.service';
import { StockfishService } from '../../services/stockfish.service';
import {
  eloTierKey,
  PlayVsEngineComponent,
  PVE_ELO_PRESETS,
  resolveStockfishStrength,
} from './play-vs-engine';

describe('play-vs-engine strength helpers', () => {
  it('provides extended rating presets spanning beginner to maximum', () => {
    expect(PVE_ELO_PRESETS.length).toBeGreaterThanOrEqual(8);
    expect(PVE_ELO_PRESETS[0].elo).toBe(800);
    expect(PVE_ELO_PRESETS.at(-1)?.elo).toBeNull();
  });

  it('maps ratings below 1320 to low skill and depth, and >= 1320 to UCI_Elo', () => {
    const low = resolveStockfishStrength(700);
    expect(low.skillLevel).toBe(0);
    expect(low.depth).toBeLessThanOrEqual(2);
    expect(low.elo).toBe(700);

    const club = resolveStockfishStrength(1600);
    expect(club.elo).toBe(1600);
    expect(club.skillLevel).toBe(20);
    expect(club.moveTimeMs).toBeGreaterThanOrEqual(250);

    const max = resolveStockfishStrength(null);
    expect(max.elo).toBeUndefined();
    expect(max.skillLevel).toBe(20);
    expect(max.moveTimeMs).toBe(1500);
  });

  it('maps Elo ranges to tier translation keys', () => {
    expect(eloTierKey(800)).toBe('pve.tier.beginner');
    expect(eloTierKey(1150)).toBe('pve.tier.casual');
    expect(eloTierKey(1500)).toBe('pve.tier.club');
    expect(eloTierKey(1800)).toBe('pve.tier.intermediate');
    expect(eloTierKey(2100)).toBe('pve.tier.expert');
    expect(eloTierKey(2400)).toBe('pve.tier.master');
    expect(eloTierKey(2750)).toBe('pve.tier.gm');
    expect(eloTierKey(null)).toBe('pve.tier.max');
  });
});

describe('PlayVsEngineComponent study tools', () => {
  async function setupComponent() {
    const engine = {
      init: vi.fn(),
      stop: vi.fn(),
      destroy: vi.fn(),
      findBestMove: vi.fn().mockResolvedValue('e7e5'),
      evaluatePosition: vi.fn().mockResolvedValue(null),
      evaluateMoves: vi.fn().mockResolvedValue(null),
    };
    const sound = { playMove: vi.fn() };

    await TestBed.configureTestingModule({
      imports: [PlayVsEngineComponent],
      providers: [
        provideZonelessChangeDetection(),
        provideRouter([]),
        { provide: StockfishService, useValue: engine },
        { provide: SoundService, useValue: sound },
      ],
    }).compileComponents();

    const fixture = TestBed.createComponent(PlayVsEngineComponent);
    const component = fixture.componentInstance;
    fixture.detectChanges();
    return { fixture, component, engine };
  }

  it('toggles study tools and computes local overlays (inactive, king zone, piece focus, structure)', async () => {
    const { fixture, component } = await setupComponent();
    await component.start();
    fixture.detectChanges();

    const trigger = (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('.coach-trigger')!;
    expect(trigger.disabled).toBe(false);
    expect(component.coachOpen()).toBe(false);

    trigger.click();
    fixture.detectChanges();
    expect(component.coachOpen()).toBe(true);

    component.selectCoachTool('inactive');
    expect(component.coachSummary()).toContain('da sviluppare');
    expect(component.studyBoardShapes().length).toBeGreaterThan(0);

    component.selectCoachTool('kingZone');
    expect(component.coachSummary()).toContain('Re nero');
    component.coachKingTargetOverride.set('white');
    expect(component.coachSummary()).toContain('Re bianco');

    component.selectCoachTool('pieceFocus');
    component.onBoardSquareSelected('g1');
    expect(component.coachSummary()).toContain('Cavallo g1');

    component.selectCoachTool('structure');
    expect(component.coachSummary().length).toBeGreaterThan(0);

    component.toggleCoach();
    expect(component.coachOpen()).toBe(false);
    expect(component.coachTool()).toBeNull();
    expect(component.studyBoardShapes()).toEqual([]);
  });

  it('computes threat and assisted moves without interrupting Stockfish while busy, and refreshes threat after reply', async () => {
    const { component, engine } = await setupComponent();
    await component.start();

    engine.evaluatePosition.mockResolvedValueOnce({
      multipv: 1,
      depth: 10,
      score: { type: 'cp', value: -250 },
      pv: ['e7e5', 'd7d5'],
    });
    component.toggleCoach();
    component.selectCoachTool('threat');
    await vi.waitFor(() => expect(component.threatShapes()).toHaveLength(1));
    expect(component.threatShapes()[0]).toMatchObject({ orig: 'e7', dest: 'e5' });
    expect(component.coachSummary()).toContain('e5');

    engine.evaluateMoves.mockResolvedValueOnce([
      { multipv: 1, depth: 10, score: { type: 'cp', value: 35 }, pv: ['g1f3'] },
      { multipv: 2, depth: 10, score: { type: 'cp', value: -40 }, pv: ['g1h3'] },
    ]);
    component.selectCoachTool('assisted');
    component.onBoardSquareSelected('g1');
    await vi.waitFor(() => expect(component.assistedShapes().length).toBeGreaterThan(1));
    expect(component.coachSummary()).toContain('Nf3 (+0.35)');

    // While Stockfish is busy thinking, selecting threat defers probing until reply finishes.
    engine.evaluatePosition.mockClear();
    let resolveMove!: (move: string) => void;
    engine.findBestMove.mockReturnValueOnce(new Promise<string>((resolve) => { resolveMove = resolve; }));
    const playPromise = component.play({ from: 'e2', to: 'e4' });
    expect(component.busy()).toBe(true);

    component.selectCoachTool('threat');
    expect(engine.evaluatePosition).not.toHaveBeenCalled();

    engine.evaluatePosition.mockResolvedValueOnce({
      multipv: 1,
      depth: 10,
      score: { type: 'cp', value: -180 },
      pv: ['d8h4'],
    });
    resolveMove('e7e5');
    await playPromise;
    await vi.waitFor(() => expect(engine.evaluatePosition).toHaveBeenCalledTimes(1));
    expect(component.threatShapes()[0]).toMatchObject({ orig: 'd8', dest: 'h4' });
  });
});
