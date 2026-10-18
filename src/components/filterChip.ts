/** Toggle state for a filter chip, including the flag react-native-web paints. */
export function filterChipAccessibility(selected: boolean): {
  accessibilityRole: "button";
  accessibilityState: { selected: boolean };
  "aria-pressed": boolean;
} {
  return {
    accessibilityRole: "button",
    accessibilityState: { selected },
    "aria-pressed": selected,
  };
}
