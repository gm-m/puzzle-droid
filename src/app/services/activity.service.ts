import { Injectable, signal } from '@angular/core';

const key = 'puzzle-droid-activity';
function day(date = new Date()) {
  return [date.getFullYear(), date.getMonth()+1, date.getDate()].join('-');
}

@Injectable({providedIn:'root'})
export class ActivityService {
  private days = signal<Record<string, number>>({});
  constructor() {
    try { this.days.set(JSON.parse(localStorage.getItem(key) ?? '{}') ?? {}); } catch { /* Optional statistics. */ }
  }

  week() {
    return Array.from({length:7},(_,i) => {
      const date = new Date();
      date.setDate(date.getDate() - 6 + i);
      return [day(date),this.days()[day(date)] ?? 0] as const;
    });
  }

  solved() {
    const next = Object.fromEntries(this.week());
    next[day()] = (next[day()] ?? 0) + 1;
    this.days.set(next);
    try { localStorage.setItem(key,JSON.stringify(next)); } catch { /* Keep in-memory totals. */ }
  }
}
