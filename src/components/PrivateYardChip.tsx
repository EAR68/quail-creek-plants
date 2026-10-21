import { Platform, StyleSheet, Text, View } from "react-native";

import { readFontScale } from "@/components/fontScale";
import { privateYardChipBox, privateYardChipType } from "@/components/privateYardChip";
import { PRIVATE_YARD_LABEL } from "@/data/yardExactSpotCopy";
import { theme } from "@/theme/theme";

/** Sand chip with a terracotta border. The words are the shared yard label. */
export function PrivateYardChip() {
  const scale = Platform.OS === "web" ? readFontScale() : 1;
  const type = privateYardChipType(scale);
  return (
    <View style={styles.chip}>
      <Text style={[styles.label, { fontSize: type.fontSize, lineHeight: type.lineHeight }]}>
        {PRIVATE_YARD_LABEL}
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
});
