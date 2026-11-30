import { StyleSheet, View } from "react-native";

import { theme } from "@/theme/theme";

/** Wi-Fi with a slash, for the offline row in the move panel (VC54 b). Always shown with its text. */
export function WifiOffIcon() {
  return (
    <View testID="wifi-off-icon" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.wifi}>
      <View style={[styles.arc, styles.arcOuter]} />
      <View style={[styles.arc, styles.arcInner]} />
      <View style={styles.dot} />
      <View style={styles.slash} />
    </View>
  );
}

const styles = StyleSheet.create({
  wifi: { width: 28, height: 24, alignItems: "center" },
  arc: {
    position: "absolute",
    borderWidth: 3,
    borderColor: theme.colors.ink,
    borderLeftColor: "transparent",
    borderRightColor: "transparent",
    borderBottomColor: "transparent",
  },
  arcOuter: { width: 26, height: 26, borderRadius: 13, top: 0 },
  arcInner: { width: 16, height: 16, borderRadius: 8, top: 6 },
  dot: { position: "absolute", top: 16, width: 6, height: 6, borderRadius: 3, backgroundColor: theme.colors.ink },
  slash: { position: "absolute", top: 11, left: 0, width: 28, height: 3, backgroundColor: theme.colors.terracotta, transform: [{ rotate: "40deg" }] },
});
