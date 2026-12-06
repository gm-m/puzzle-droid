import { Injectable, inject } from '@angular/core';
import { Router } from '@angular/router';
import type { SparringConfig, SparringGoal } from '../models/sparring.models';

@Injectable({ providedIn: 'root' })
export class SparringStateService {
  private readonly router = inject(Router);
  start(initialFen: string, goal: SparringGoal = 'free', title?: string) {
    const config: SparringConfig = {initialFen, goal, title, playerColor: initialFen.split(' ')[1] === 'w' ? 'white' : 'black',
      skillLevel: 8, moveTimeMs: 350, returnUrl: this.router.url};
    return this.router.navigate(['/play'], { state: { sparring: config } });
  }
}
