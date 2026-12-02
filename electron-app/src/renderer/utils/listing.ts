/** Pure file-list logic: per-directory index, natural sort, filtering, windowing. */

export interface ListItem {
  id: string;
  name: string;
  path: string;
  size: number;
  compressedSize: number;
  modified: string;
  isDirectory: boolean;
  ratio: number;
}

export type SortField = 'name' | 'size' | 'compressedSize' | 'modified' | 'ratio';
export type SortDirection = 'asc' | 'desc';

export interface ListingIndex<T extends ListItem = ListItem> {
  /** Direct children per directory path ('' is the root). */
  children: Map<string, T[]>;
  /** Every file, for the flat view. */
  files: T[];
  /** Natural name order of every item, so sorting a folder compares numbers, not strings. */
  nameRank: Map<T, number>;
}

export function parentPath(path: string): string {
  const parts = path.split('/').filter(Boolean);
  parts.pop();
  return parts.join('/');
}

/** Built once per archive load, so changing folder never rescans every entry. */
export function buildListingIndex<T extends ListItem>(items: T[]): ListingIndex<T> {
  const children = new Map<string, T[]>();
  const files: T[] = [];
  for (const item of items) {
    if (!item.isDirectory) files.push(item);
    const parent = parentPath(item.path);
    const bucket = children.get(parent);
    if (bucket) bucket.push(item);
    else children.set(parent, [item]);
  }
  return { children, files, nameRank: rankByName(items) };
}

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

/** "file2" before "file10", case-insensitive. */
export function compareNames(a: string, b: string): number {
  return collator.compare(a, b);
}

/** Collate every name once; later sorts reuse the rank. */
export function rankByName<T extends ListItem>(items: T[]): Map<T, number> {
  const ordered = [...items].sort((a, b) => compareNames(a.name, b.name));
  const rank = new Map<T, number>();
  ordered.forEach((item, index) => rank.set(item, index));
  return rank;
}

function toTime(value: string): number {
  if (!value) return Number.NEGATIVE_INFINITY;
  const time = Date.parse(value);
  return Number.isNaN(time) ? Number.NEGATIVE_INFINITY : time;
}

/** Folders first (in both directions), then by field (names naturally, dates as dates), ties by name. Returns a new array. */
export function sortItems<T extends ListItem>(
  items: T[],
  field: SortField,
  direction: SortDirection,
  nameRank: Map<T, number> = rankByName(items)
): T[] {
  const sign = direction === 'asc' ? 1 : -1;
  // Decorate once so the comparator does no parsing or collation.
  const keyed = items.map((item) => ({
    item,
    rank: nameRank.get(item) ?? 0,
    key:
      field === 'modified' ? toTime(item.modified)
        : field === 'size' ? item.size
          : field === 'compressedSize' ? item.compressedSize
            : field === 'ratio' ? item.ratio
              : 0,
  }));
  keyed.sort((a, b) => {
    if (a.item.isDirectory !== b.item.isDirectory) return a.item.isDirectory ? -1 : 1; // unsigned
    let cmp = 0;
    if (field !== 'name') cmp = a.key === b.key ? 0 : a.key < b.key ? -1 : 1;
    if (cmp === 0) cmp = a.rank - b.rank;
    return cmp * sign;
  });
  return keyed.map((entry) => entry.item);
}

export function filterItems<T extends ListItem>(items: T[], query: string, showHidden: boolean): T[] {
  const q = query.trim().toLowerCase();
  if (!q && showHidden) return items;
  return items.filter(
    (item) => (showHidden || !item.name.startsWith('.')) && (!q || item.name.toLowerCase().includes(q))
  );
}

export function displayedItems<T extends ListItem>(
  index: ListingIndex<T>,
  currentPath: string,
  query: string,
  flat: boolean,
  showHidden: boolean,
  field: SortField,
  direction: SortDirection
): T[] {
  const base = flat ? index.files : index.children.get(currentPath.replace(/\/+$/, '')) ?? [];
  return sortItems(filterItems(base, query, showHidden), field, direction, index.nameRank);
}

export interface RowRange {
  /** First row to render (inclusive). */
  start: number;
  /** Row after the last one to render (exclusive). */
  end: number;
}

/** Rows to render for a fixed row height, with overscan on both sides. */
export function visibleRange(
  scrollTop: number,
  viewportHeight: number,
  rowHeight: number,
  count: number,
  overscan = 8
): RowRange {
  if (count <= 0 || rowHeight <= 0) return { start: 0, end: 0 };
  const first = Math.floor(Math.max(0, scrollTop) / rowHeight);
  const visible = Math.ceil(Math.max(0, viewportHeight) / rowHeight) + 1;
  const start = Math.max(0, Math.min(count - 1, first) - overscan);
  const end = Math.min(count, first + visible + overscan);
  return { start, end: Math.max(start, end) };
}

/** scrollTop that brings row `index` fully into view, or null if it already is. */
export function scrollToRow(
  index: number,
  scrollTop: number,
  viewportHeight: number,
  rowHeight: number
): number | null {
  const top = index * rowHeight;
  const bottom = top + rowHeight;
  if (top < scrollTop) return top;
  if (bottom > scrollTop + viewportHeight) return Math.max(0, bottom - viewportHeight);
  return null;
}

/** Ids from `from` to `to` inclusive, in list order. */
export function rangeIds<T extends { id: string }>(items: T[], from: number, to: number): string[] {
  const lo = Math.max(0, Math.min(from, to));
  const hi = Math.min(items.length - 1, Math.max(from, to));
  const ids: string[] = [];
  for (let i = lo; i <= hi; i += 1) ids.push(items[i].id);
  return ids;
}
