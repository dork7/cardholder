// How many pinned documents Home shows before View all.
export const QUICK_ACCESS_LIMIT = 4;
export const QUICK_ACCESS_COLUMNS = 2;

// `ids` with the item at `from` moved to `to`; unchanged when either is out of range.
export function movePinned(ids: readonly string[], from: number, to: number): string[] {
  const next = [...ids];
  if (from === to || from < 0 || to < 0 || from >= ids.length || to >= ids.length) return next;
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved);
  return next;
}

// Where a tile dragged by (dx, dy) from slot `index` lands in a grid of `count` tiles,
// `columns` wide, each slot `stepX` by `stepY` apart. Under RTL the columns run right to left.
export function dropIndex(
  index: number, dx: number, dy: number,
  grid: { count: number; columns: number; stepX: number; stepY: number; rtl?: boolean },
): number {
  'worklet';
  const { count, columns, stepX, stepY, rtl = false } = grid;
  if (count <= 1 || stepX <= 0 || stepY <= 0) return index;
  const rows = Math.ceil(count / columns);
  const col = Math.min(columns - 1, Math.max(0, (index % columns) + Math.round((rtl ? -dx : dx) / stepX)));
  const row = Math.min(rows - 1, Math.max(0, Math.floor(index / columns) + Math.round(dy / stepY)));
  return Math.min(count - 1, row * columns + col);
}
