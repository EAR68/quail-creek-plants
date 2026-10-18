/** Which photo the counter should show. A locked target ignores stray scroll offsets. */
export function photoIndexFromScroll(offset: number, width: number, count: number): number {
  if (width <= 0 || count <= 0) return 0;
  const next = Math.round(offset / width);
  return Math.min(count - 1, Math.max(0, next));
}

export function acceptPhotoIndex(current: number, proposed: number, locked: number | null): number {
  if (locked !== null && proposed !== locked) return current;
  return proposed;
}
