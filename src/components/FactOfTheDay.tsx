import { Link } from "expo-router";
import { Pressable, StyleSheet, View } from "react-native";

import { AppText } from "@/components/ui";
import type { DailyFact } from "@/data/dailyFact";
import { theme } from "@/theme/theme";

export function FactOfTheDay({
  fact,
  onAnother,
  onOpen,
}: {
  fact: DailyFact;
  onAnother: () => void;
  onOpen?: () => void;
}) {
  return (
    <View style={styles.card}>
      <AppText style={styles.eyebrow}>{"💡 TODAY'S DESERT FACT"}</AppText>
      <AppText style={styles.title}>Did you know?</AppText>
      <AppText>{fact.text}</AppText>
      <AppText style={styles.name}>{fact.commonName}</AppText>
      <View style={styles.actions}>
        {onOpen ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`See this plant, ${fact.commonName}`}
            onPress={onOpen}
            style={styles.primary}
          >
            <AppText kind="button" color={theme.colors.onColor} style={styles.actionText}>
              See this plant
            </AppText>
          </Pressable>
        ) : (
          <Link href={{ pathname: "/plant/[id]", params: { id: fact.plantId } }} asChild>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`See this plant, ${fact.commonName}`}
              style={styles.primary}
            >
              <AppText kind="button" color={theme.colors.onColor} style={styles.actionText}>
                See this plant
              </AppText>
            </Pressable>
          </Link>
        )}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Another fact"
          onPress={onAnother}
          style={styles.secondary}
        >
          <AppText kind="button" color={theme.colors.sky} style={styles.actionText}>
            ↻ Another fact
          </AppText>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: theme.space.sm,
    padding: theme.space.lg,
    borderRadius: theme.radius.lg,
    backgroundColor: theme.colors.factBg,
    borderWidth: 2,
    borderStyle: "dashed",
    borderColor: theme.colors.sky,
  },
  eyebrow: {
    color: theme.colors.sky,
    fontSize: theme.fontSize.eyebrow,
    lineHeight: 20,
    fontWeight: theme.fontWeight.bold,
    letterSpacing: 0.4,
  },
  title: {
    color: theme.colors.ink,
    fontSize: 22,
    lineHeight: 28,
    fontWeight: theme.fontWeight.bold,
  },
  name: {
    color: theme.colors.saguaro,
    fontSize: theme.fontSize.caption,
    lineHeight: theme.lineHeight.caption,
    fontWeight: theme.fontWeight.bold,
  },
  actions: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: theme.space.sm,
  },
  primary: {
    minHeight: theme.size.minTap,
    flexGrow: 1,
    flexBasis: 160,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: theme.space.md,
    borderRadius: theme.radius.md,
    backgroundColor: theme.colors.sky,
  },
  secondary: {
    minHeight: theme.size.minTap,
    flexGrow: 1,
    flexBasis: 160,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: theme.space.md,
    borderRadius: theme.radius.md,
    borderWidth: 2,
    borderColor: theme.colors.sky,
    backgroundColor: theme.colors.surface,
  },
  actionText: {
    textAlign: "center",
  },
});
