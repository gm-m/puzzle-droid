import { ChangeDetectionStrategy, Component, input } from '@angular/core';

export type AppIconName =
  | 'menu'
  | 'settings'
  | 'chevron-up'
  | 'chevron-down'
  | 'shuffle'
  | 'info'
  | 'close'
  | 'first'
  | 'previous'
  | 'next'
  | 'last'
  | 'more'
  | 'bookmark'
  | 'list'
  | 'rotate'
  | 'copy'
  | 'arrow-left'
  | 'play'
  | 'skip-move'
  | 'hint'
  | 'surrender'
  | 'chart'
  | 'trash'
  | 'eye'
  | 'books'
  | 'board'
  | 'search'
  | 'filter'
  | 'sort'
  | 'plus'
  | 'chevron-right'
  | 'chevron-left'
  | 'sun'
  | 'moon'
  | 'edit'
  | 'check'
  | 'alert'
  | 'stopwatch'
  | 'bolt';

@Component({
  selector: 'app-icon',
  standalone: true,
  templateUrl: './app-icon.html',
  styleUrl: './app-icon.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AppIconComponent {
  readonly name = input.required<AppIconName>();
}
