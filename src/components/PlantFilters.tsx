import { useState, type ReactNode } from "react";
import { Pressable, StyleSheet, View } from "react-native";

import { filterChipAccessibility } from "@/components/filterChip";
import { AppText } from "@/components/ui";
import {
  categoryChipLabel,
  categoryGlyphFor,
  categoryOptions,
  chipChrome,
  familyChipLabel,
  familyOptions,
  habitGroups,
  habitLabel,
  LEAF_UNSPECIFIED,
  LIFE_UNSPECIFIED,
  traitOptions,
  type FilterHabit,
} from "@/data/filters";
import type { PlantView } from "@/data/types";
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
  const habits = habitGroups(plants);
  const traits = traitOptions(plants);
  const moreActive = filters.filters.families.length > 0 || filters.filters.habits.length > 0;
  const [moreOpen, setMoreOpen] = useState(moreActive);
  const hasMore = families.length > 0 || habits.cycle.length > 0 || habits.foliage.length > 0;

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
      {moreOpen && habits.cycle.length > 0 ? (
        <Group label="Life cycle">
          {habits.cycle.map((habit) => (
            <HabitChip
              key={habit}
              habit={habit}
              selected={filters.filters.habits.includes(habit)}
              onPress={() => filters.toggleHabit(habit)}
            />
          ))}
        </Group>
      ) : null}
      {moreOpen && habits.foliage.length > 0 ? (
        <Group label="Leaves">
          {habits.foliage.map((habit) => (
            <HabitChip
              key={habit}
              habit={habit}
              selected={filters.filters.habits.includes(habit)}
              onPress={() => filters.toggleHabit(habit)}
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
          <AppText kind="button" color={theme.colors.saguaro}>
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

function HabitChip({
  habit,
  selected,
  onPress,
}: {
  habit: FilterHabit;
  selected: boolean;
  onPress: () => void;
}) {
  const label =
    habit === LIFE_UNSPECIFIED
      ? "Life cycle not specified"
      : habit === LEAF_UNSPECIFIED
        ? "Leaves not specified"
        : habitLabel(habit);
  return <Chip label={habitLabel(habit)} accessibilityLabel={label} selected={selected} onPress={onPress} />;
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
  const chrome = chipChrome(selected);
  const a11y = filterChipAccessibility(selected);
  return (
    <Pressable
      accessibilityRole={a11y.accessibilityRole}
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={a11y.accessibilityState}
      aria-pressed={a11y["aria-pressed"]}
      onPress={onPress}
      style={[
        styles.chip,
        {
          backgroundColor: chrome.backgroundColor,
          borderColor: chrome.borderColor,
          borderWidth: chrome.borderWidth,
        },
      ]}
    >
      <AppText kind="button" color={chrome.color} style={[styles.chipText, { fontWeight: chrome.fontWeight }]}>
        {chrome.prefix}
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
    textAlign: "center",
  },
  clear: {
    minHeight: theme.size.minTap,
    justifyContent: "center",
    alignSelf: "flex-start",
    paddingHorizontal: theme.space.lg,
    borderRadius: theme.radius.md,
    borderWidth: 2,
    borderColor: theme.colors.saguaro,
    backgroundColor: theme.colors.surface,
  },
});
