import { ChangeDetectionStrategy, Component, inject, input, output } from '@angular/core';
import { I18nService } from '../../../i18n/i18n.service';
import { AppIconComponent } from '../app-icon/app-icon';

export type AppToastTone = 'success' | 'info' | 'error';

@Component({
  selector: 'app-toast',
  standalone: true,
  imports: [AppIconComponent],
  templateUrl: './app-toast.html',
  styleUrl: './app-toast.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AppToastComponent {
  protected readonly i18n = inject(I18nService);
  readonly message = input.required<string>();
  readonly tone = input<AppToastTone>('info');
  readonly closed = output<void>();
}
