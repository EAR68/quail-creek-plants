import { TabList, TabSlot, Tabs, TabTrigger, type TabTriggerSlotProps } from "expo-router/ui";
import { useEffect, useRef } from "react";
import { Platform, Pressable, StyleSheet, Text, type PressableProps } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { watchTabLabel } from "@/components/tabLabel";
import { theme } from "@/theme/theme";

const TABS = [
  { name: "index", href: "/", label: "Near Me", icon: "📍" },
  { name: "map", href: "/map", label: "Map", icon: "🗺️" },
  { name: "browse", href: "/browse", label: "Browse", icon: "🔎" },
  { name: "favorites", href: "/favorites", label: "Favorites", icon: "♥" },
] as const;

export default function TabLayout() {
  const insets = useSafeAreaInsets();
  return (
    <Tabs style={styles.tabs}>
      <TabSlot style={styles.slot} />
      <TabList
        role="navigation"
        accessibilityLabel="Sections"
        style={{
          ...styles.bar,
          paddingBottom: Math.max(insets.bottom, theme.space.sm),
        }}
      >
        {TABS.map((tab) => (
          <TabTrigger key={tab.name} name={tab.name} href={tab.href} asChild>
            <TabButton icon={tab.icon}>{tab.label}</TabButton>
          </TabTrigger>
        ))}
      </TabList>
    </Tabs>
  );
}

function TabButton({ children, icon, isFocused, ...props }: TabTriggerSlotProps & { icon?: string }) {
  const label = typeof children === "string" ? children : "Tab";
  const focused = Boolean(isFocused);
  const labelRef = useRef<Text>(null);
  useEffect(() => {
    if (Platform.OS !== "web") return;
    const node = labelRef.current as unknown as HTMLElement | null;
    if (!node) return;
    return watchTabLabel(node);
  }, [label]);
  return (
    <Pressable
      {...(props as PressableProps)}
      accessibilityRole="link"
      accessibilityLabel={label}
      accessibilityState={{ selected: focused }}
      aria-current={focused ? "page" : undefined}
      style={[styles.tab, focused ? styles.tabOn : styles.tabOff]}
    >
      <Text
        accessibilityElementsHidden
        importantForAccessibility="no"
        style={[styles.icon, focused ? styles.iconOn : styles.iconOff]}
      >
        {icon}
      </Text>
      <Text
        ref={labelRef}
        numberOfLines={Platform.OS === "web" ? undefined : 2}
        adjustsFontSizeToFit={Platform.OS !== "web"}
        minimumFontScale={0.5}
        style={[styles.label, focused ? styles.labelOn : styles.labelOff]}
      >
        {children}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  tabs: {
    flex: 1,
    backgroundColor: theme.colors.sand,
  },
  slot: {
    flex: 1,
    backgroundColor: theme.colors.sand,
  },
  bar: {
    flexDirection: "row",
    alignItems: "stretch",
    gap: 2,
    paddingTop: 6,
    paddingHorizontal: 2,
    minHeight: theme.size.tabBar,
    backgroundColor: theme.colors.surface,
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
  },
  tab: {
    flex: 1,
    minHeight: theme.size.minTap,
    minWidth: theme.size.minTap,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 2,
    paddingVertical: 4,
  },
  tabOn: {
    backgroundColor: theme.colors.sandDeep,
  },
  tabOff: {
    backgroundColor: "transparent",
  },
  icon: {
    fontSize: theme.size.iconTab,
    lineHeight: 30,
  },
  iconOn: {
    color: theme.colors.saguaro,
  },
  iconOff: {
    color: theme.colors.inkMuted,
  },
  label: {
    width: "100%",
    fontSize: theme.fontSize.caption,
    lineHeight: theme.lineHeight.caption,
    textAlign: "center",
  },
  labelOn: {
    color: theme.colors.saguaro,
    fontWeight: theme.fontWeight.bold,
  },
  labelOff: {
    color: theme.colors.inkMuted,
    fontWeight: theme.fontWeight.semibold,
  },
});
