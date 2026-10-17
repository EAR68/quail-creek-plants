/** One line at the phone's default text size. Two lines only when type is enlarged. */
export function centerButtonLines(fontScale: number): 1 | 2 {
  return fontScale > 1.15 ? 2 : 1;
}

export const centerButtonLabel = "Center on me";
