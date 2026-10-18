/**
 * The label is never line-clamped. A clamp turned "Center on me" into "Center o…"
 * at large text. Default size still fits on one line in the control column.
 * Large text wraps onto as many lines as it needs.
 */
export function centerButtonLineClamp(_fontScale: number): undefined {
  return undefined;
}

export function centerButtonLines(fontScale: number, boxWidth = 184): number {
  const textWidth = centerButtonLabel.length * 20 * Math.max(fontScale, 0.85) * 0.52;
  return Math.max(1, Math.ceil(textWidth / Math.max(boxWidth, 1)));
}

export const centerButtonLabel = "Center on me";
