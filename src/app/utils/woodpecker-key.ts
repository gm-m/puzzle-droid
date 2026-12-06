import type { PgnLibraryItem } from '../models/library.models';

const keys = new WeakMap<PgnLibraryItem, string>();
export function woodpeckerKey(item: PgnLibraryItem) {
  let key = keys.get(item);
  if (!key) {
    let hash = 0;
    for (let i = 0; i < item.pgn.length; i++) hash = ((hash << 5) - hash + item.pgn.charCodeAt(i)) | 0;
    key = [item.name, item.games.length, Math.abs(hash).toString(36)].join('|');
    keys.set(item, key);
  }
  return key;
}

