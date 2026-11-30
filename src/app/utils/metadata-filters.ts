import type { PgnLibraryGame } from '../models/library.models';

type TaggedGame = Pick<PgnLibraryGame, 'headers'>;
export type MetadataFilters = ReadonlyArray<readonly [string, readonly string[]]>;
export const NO_METADATA_FILTERS: MetadataFilters = [];

export interface MetadataField {
  tag: string;
  options: string[];
}

export function buildMetadataFields(games: readonly TaggedGame[]): MetadataField[] {
  const valuesByTag = new Map<string, Set<string>>();
  for (const game of games) {
    for (const [tag, rawValue] of Object.entries(game.headers ?? {})) {
      const value = rawValue.trim();
      if (!value) continue;
      let options = valuesByTag.get(tag);
      if (!options) {
        options = new Set();
        valuesByTag.set(tag, options);
      }
      options.add(value);
    }
  }

  const collator = new Intl.Collator('it', { numeric: true });
  return Array.from(valuesByTag, ([tag, values]) => ({
    tag, options: [...values].sort(collator.compare),
  })).sort((a, b) => collator.compare(a.tag, b.tag));
}

export function toggleMetadataFilter(filters: MetadataFilters, tag: string, value: string): MetadataFilters {
  const updated = new Map(filters);
  const selected = new Set(updated.get(tag));
  if (!value) selected.clear();
  else if (selected.has(value)) selected.delete(value);
  else selected.add(value);
  if (selected.size) updated.set(tag, [...selected]);
  else updated.delete(tag);
  return [...updated];
}

export function matchesMetadata(game: TaggedGame, filters: MetadataFilters): boolean {
  return filters.every(([tag, values]) => values.includes(game.headers?.[tag]?.trim() ?? ''));
}
