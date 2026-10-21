import { Platform, StyleSheet, Text, View } from "react-native";

import { readFontScale } from "@/components/fontScale";
import { privateYardChipBox, privateYardChipType } from "@/components/privateYardChip";
import { PRIVATE_YARD_LABEL, PRIVATE_YARD_SHORT_LABEL } from "@/data/yardExactSpotCopy";
import { theme } from "@/theme/theme";

/** Sand chip with a terracotta border. The accessible name is always the full sentence. */
export function PrivateYardChip({ text = "full", compact = false }: { text?: "full" | "short"; compact?: boolean }) {
  const scale = Platform.OS === "web" ? readFontScale() : 1;
  const type = privateYardChipType(scale);
  const visible = text === "short" ? PRIVATE_YARD_SHORT_LABEL : PRIVATE_YARD_LABEL;
  return (
    <View style={[styles.chip, compact ? styles.compact : null]}>
      <Text
        accessibilityLabel={PRIVATE_YARD_LABEL}
        style={[styles.label, { fontSize: type.fontSize, lineHeight: type.lineHeight }]}
      >
        {visible}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  chip: {
    alignSelf: "stretch",
    justifyContent: "center",
    backgroundColor: privateYardChipBox.backgroundColor,
    borderColor: privateYardChipBox.borderColor,
    borderWidth: privateYardChipBox.borderWidth,
    borderRadius: privateYardChipBox.borderRadius,
    minHeight: privateYardChipBox.minHeight,
    paddingVertical: privateYardChipBox.paddingVertical,
    paddingHorizontal: privateYardChipBox.paddingHorizontal,
    marginVertical: privateYardChipBox.marginVertical,
  },
  label: {
    color: theme.colors.ink,
    fontWeight: privateYardChipType(1).fontWeight,
  },
  compact: {
    alignSelf: "flex-start",
    maxWidth: "100%",
    marginVertical: 0,
    flexShrink: 0,
  },
});
