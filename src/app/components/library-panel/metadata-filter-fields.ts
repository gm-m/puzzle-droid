import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import type { MetadataField, MetadataFilters } from '../../utils/metadata-filters';
import { SearchableMetadataFilterComponent } from './searchable-metadata-filter';

@Component({
  selector: 'app-metadata-filter-fields',
  imports: [SearchableMetadataFilterComponent],
  templateUrl: './metadata-filter-fields.html',
  styleUrl: './metadata-filter-fields.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MetadataFilterFieldsComponent {
  readonly fields = input.required<MetadataField[]>();
  readonly filters = input.required<MetadataFilters>();
  readonly chosen = output<{ tag: string; value: string }>();
  protected readonly selectedByTag = computed(() => new Map(this.filters()));
}
