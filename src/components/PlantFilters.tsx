import { useState, type ReactNode } from "react";
import { Pressable, StyleSheet, View } from "react-native";

import { AppText } from "@/components/ui";
import {
  categoryChipLabel,
  categoryGlyphFor,
  categoryOptions,
  familyChipLabel,
  familyOptions,
  habitLabel,
  habitOptions,
  traitOptions,
} from "@/data/filters";
import type { LifeHabit, PlantView } from "@/data/types";
import { usePlantFilters } from "@/state/AppState";
import { theme } from "@/theme/theme";

export function PlantFilters({
  plants,
  showClear = true,
}: {
  plants: readonly PlantView[];
  showClear?: boolean;
}) {
  const filters = usePlantFilters();
  const categories = categoryOptions(plants);
  const families = familyOptions(plants);
  const habits = habitOptions(plants);
  const traits = traitOptions(plants);
  const moreActive = filters.filters.families.length > 0 || filters.filters.habits.length > 0;
  const [moreOpen, setMoreOpen] = useState(moreActive);
  const hasMore = families.length > 0 || habits.length > 0;

  return (
    <View style={styles.wrap}>
      <AppText kind="title3" accessibilityRole="header">
        Filter by type
      </AppText>
      <View style={styles.row}>
        {categories.map((category) => (
          <Chip
            key={category}
            label={`${categoryGlyphFor(category)} ${categoryChipLabel(category)}`}
            accessibilityLabel={categoryChipLabel(category)}
            selected={filters.filters.categories.includes(category)}
            onPress={() => filters.toggleCategory(category)}
          />
        ))}
        {traits.includes("edible") ? (
          <Chip
            label="🍽 Edible"
            selected={filters.filters.traits.includes("edible")}
            onPress={() => filters.toggleTrait("edible")}
          />
        ) : null}
        {traits.includes("wildlife") ? (
          <Chip
            label="🐦 Attracts wildlife"
            selected={filters.filters.traits.includes("wildlife")}
            onPress={() => filters.toggleTrait("wildlife")}
          />
        ) : null}
      </View>
      {hasMore ? (
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded: moreOpen }}
          accessibilityLabel={moreOpen ? "Hide more filters" : "More filters"}
          onPress={() => setMoreOpen((value) => !value)}
          style={styles.more}
        >
          <AppText kind="button" color={theme.colors.saguaro} style={styles.moreText}>
            {moreOpen ? "Hide more filters ▲" : "More filters ▼"}
          </AppText>
        </Pressable>
      ) : null}
      {moreOpen && families.length > 0 ? (
        <Group label="Family">
          {families.map((family) => (
            <Chip
              key={family}
              label={familyChipLabel(family)}
              accessibilityLabel={family}
              selected={filters.filters.families.includes(family)}
              onPress={() => filters.toggleFamily(family)}
            />
          ))}
        </Group>
      ) : null}
      {moreOpen && habits.length > 0 ? (
        <Group label="Life cycle">
          {habits.map((habit) => (
            <Chip
              key={habit}
              label={habitLabel(habit)}
              selected={filters.filters.habits.includes(habit)}
              onPress={() => filters.toggleHabit(habit as LifeHabit)}
            />
          ))}
        </Group>
      ) : null}
      {showClear && filters.active ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Clear filters"
          onPress={filters.clear}
          style={styles.clear}
        >
          <AppText kind="button" color={theme.colors.saguaro} style={styles.clearText}>
            Clear filters
          </AppText>
        </Pressable>
      ) : null}
    </View>
  );
}

function Group({ label, children }: { label: string; children: ReactNode }) {
  return (
    <View style={styles.group}>
      <AppText kind="title3" accessibilityRole="header">
        {label}
      </AppText>
      <View style={styles.row}>{children}</View>
    </View>
  );
}

function Chip({
  label,
  selected,
  onPress,
  accessibilityLabel,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
  accessibilityLabel?: string;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ selected }}
      onPress={onPress}
      style={[styles.chip, selected ? styles.chipOn : styles.chipOff]}
    >
      <AppText kind="button" color={selected ? theme.colors.onColor : theme.colors.ink} style={styles.chipText}>
        {selected ? "✓ " : ""}
        {label}
      </AppText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrap: {
    gap: theme.space.md,
  },
  group: {
    gap: theme.space.sm,
  },
  row: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: theme.space.sm,
  },
  chip: {
    minHeight: theme.size.minTap,
    justifyContent: "center",
    paddingHorizontal: theme.space.lg,
    borderRadius: theme.radius.pill,
    borderWidth: 1.5,
  },
  chipOn: {
    backgroundColor: theme.colors.saguaro,
    borderColor: theme.colors.saguaro,
  },
  chipOff: {
    backgroundColor: theme.colors.surface,
    borderColor: theme.colors.border,
  },
  chipText: {
    fontSize: theme.fontSize.body,
    lineHeight: theme.lineHeight.body,
  },
  more: {
    minHeight: theme.size.minTap,
    justifyContent: "center",
    alignSelf: "flex-start",
    paddingHorizontal: theme.space.md,
    borderRadius: theme.radius.md,
    borderWidth: 1.5,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface,
  },
  moreText: {
    textDecorationLine: "underline",
  },
  clear: {
    minHeight: theme.size.minTap,
    justifyContent: "center",
    alignSelf: "flex-end",
    paddingHorizontal: theme.space.sm,
  },
  clearText: {
    textDecorationLine: "underline",
  },
});
