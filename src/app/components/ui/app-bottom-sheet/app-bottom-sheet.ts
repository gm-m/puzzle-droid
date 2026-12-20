import { ChangeDetectionStrategy, Component, ElementRef, OnChanges, SimpleChanges, ViewChild, inject, input, output } from '@angular/core';
import { I18nService } from '../../../i18n/i18n.service';
import { AppIconComponent } from '../app-icon/app-icon';

@Component({
  selector: 'app-bottom-sheet',
  standalone: true,
  imports: [AppIconComponent],
  templateUrl: './app-bottom-sheet.html',
  styleUrl: './app-bottom-sheet.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AppBottomSheetComponent implements OnChanges {
  protected readonly i18n = inject(I18nService);
  private static nextId = 0;

  readonly open = input(false);
  readonly title = input('');
  readonly showCloseButton = input(false);
  readonly closed = output<void>();
  readonly titleId = `app-sheet-title-${AppBottomSheetComponent.nextId++}`;

  @ViewChild('sheet') private sheet?: ElementRef<HTMLElement>;
  private trigger: HTMLElement | null = null;

  ngOnChanges(changes: SimpleChanges): void {
    if (!changes['open']) {
      // Switching panels in place can remove the focused button along with the old content.
      if (changes['title'] && this.open()) this.sheet?.nativeElement.focus();
      return;
    }
    if (this.open()) {
      this.trigger = document.activeElement as HTMLElement | null;
      // Focus the dialog itself unless a control asks for it: focusing an input would pop up the mobile keyboard.
      setTimeout(() => {
        const sheet = this.sheet?.nativeElement;
        (sheet?.querySelector<HTMLElement>('[autofocus]') ?? sheet)?.focus();
      });
    } else if (!changes['open'].firstChange) {
      const trigger = this.trigger;
      this.trigger = null;
      setTimeout(() => trigger?.focus());
    }
  }

  requestClose(): void {
    this.closed.emit();
  }

  onKeydown(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      event.preventDefault();
      this.requestClose();
      return;
    }
    if (event.key !== 'Tab' || !this.sheet) return;

    const sheet = this.sheet.nativeElement;
    const focusable = Array.from(
      sheet.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'),
    );
    const first = focusable[0];
    const last = focusable.at(-1);
    if (!first || !last) return;
    if (event.shiftKey && (document.activeElement === first || document.activeElement === sheet)) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }
}
