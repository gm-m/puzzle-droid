import { Routes } from '@angular/router';
import { ChessWorkspaceComponent } from './components/test/test';
import { WoodpeckerDashboardComponent } from './components/woodpecker-dashboard/woodpecker-dashboard';
import { PuzzleRushComponent } from './components/puzzle-rush/puzzle-rush';

export const routes: Routes = [
  {
    path: '',
    pathMatch: 'full',
    redirectTo: 'analysis',
  },
  {
    path: 'woodpecker-dashboard/:pgnId',
    component: WoodpeckerDashboardComponent,
  },
  {
    path: 'woodpecker-dashboard',
    component: WoodpeckerDashboardComponent,
  },
  {
    path: 'rush',
    component: PuzzleRushComponent,
  },
  { path: 'game-review/:itemId/:gameIndex', loadComponent: () => import('./components/game-review/game-review').then(m => m.GameReviewComponent) },
  { path: 'repertoire/:itemId', loadComponent: () => import('./components/repertoire-trainer/repertoire-trainer').then(m => m.RepertoireTrainerComponent) },
  { path: 'daily-review', loadComponent: () => import('./components/daily-review/daily-review').then(m => m.DailyReviewComponent) },
  { path: 'play', loadComponent: () => import('./components/play-vs-engine/play-vs-engine').then(m => m.PlayVsEngineComponent) },
  { path: 'board-editor', loadComponent: () => import('./components/board-editor/board-editor').then(m => m.BoardEditorComponent) },
  {
    path: ':view',
    component: ChessWorkspaceComponent,
  },
  {
    path: '**',
    redirectTo: 'analysis',
  },
];
