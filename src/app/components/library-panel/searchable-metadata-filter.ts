import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';

const PAGE_SIZE = 100;

@Component({
  selector: 'app-searchable-metadata-filter',
  templateUrl: './searchable-metadata-filter.html',
  styleUrl: './searchable-metadata-filter.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SearchableMetadataFilterComponent {
  readonly tag = input.required<string>();
  readonly options = input.required<string[]>();
  readonly selected = input.required<string>();
  readonly chosen = output<string>();
  protected readonly expanded = signal(false);
  protected readonly query = signal('');
  protected readonly limit = signal(PAGE_SIZE);
  protected readonly matches = computed(() => {
    const query = this.query().trim().toLowerCase();
    return query ? this.options().filter(value => value.toLowerCase().includes(query)) : this.options();
  });
  protected readonly visible = computed(() => this.matches().slice(0, this.limit()));

  protected search(value: string): void {
    this.query.set(value);
    this.limit.set(PAGE_SIZE);
  }

  protected showMore(): void {
    this.limit.update(limit => limit + PAGE_SIZE);
  }

  protected toggle(): void {
    this.search('');
    this.expanded.update(open => !open);
  }

  protected choose(value: string, trigger: HTMLButtonElement): void {
    this.chosen.emit(value);
    this.expanded.set(false);
    trigger.focus();
  }
}
