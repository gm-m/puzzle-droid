import { Location } from '@angular/common';
import { Injectable, inject } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { filter } from 'rxjs';

@Injectable({ providedIn: 'root' })
export class NavigationService {
  private readonly router = inject(Router);
  private readonly location = inject(Location);
  private historyDepth = 0;

  constructor() {
    this.router.events
      .pipe(filter((event): event is NavigationEnd => event instanceof NavigationEnd))
      .subscribe(() => {
        this.historyDepth++;
      });
  }

  back(fallback = '/library'): void {
    if (this.historyDepth > 1) {
      this.location.back();
      return;
    }
    void this.router.navigateByUrl(fallback);
  }
}
