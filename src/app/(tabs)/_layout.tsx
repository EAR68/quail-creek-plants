import { TabList, TabSlot, Tabs, TabTrigger, type TabTriggerSlotProps } from "expo-router/ui";
import { useEffect, useRef } from "react";
import { Platform, Pressable, StyleSheet, Text, type PressableProps, type TextStyle } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { readFontScale } from "@/components/fontScale";
import { TAB_LABEL_FLOOR_PX, TAB_ROW_MIN_DP, TAB_SLOT_PAD, type TabBarLayout } from "@/components/largeType";
import { watchTabLabel } from "@/components/tabLabel";
import { useTabBarLayout } from "@/components/useLargeType";
import { theme } from "@/theme/theme";
import { useFieldCheckTabsHidden } from "@/state/fieldCheckChrome";

const noHyphen = { hyphens: "none" } as TextStyle;

const TABS = [
  { name: "index", href: "/", label: "Near Me", icon: "📍" },
  { name: "map", href: "/map", label: "Map", icon: "🗺️" },
  { name: "browse", href: "/browse", label: "Browse", icon: "🔎" },
  { name: "favorites", href: "/favorites", label: "Saved", icon: "♥" },
] as const;

export default function TabLayout() {
  const insets = useSafeAreaInsets();
  const layout = useTabBarLayout(TABS.map((tab) => tab.label));
  const hideTabs = useFieldCheckTabsHidden();
  return (
    <Tabs style={styles.tabs}>
      <TabSlot style={styles.slot} />
      <TabList
        role="navigation"
        accessibilityLabel="Sections"
        style={{
          display: hideTabs ? "none" : "flex",
          ...styles.bar,
          flexWrap: layout.rows === 2 ? "wrap" : "nowrap",
          paddingBottom: Math.max(insets.bottom, theme.space.sm),
        }}
      >
        {TABS.map((tab) => (
          <TabTrigger key={tab.name} name={tab.name} href={tab.href} asChild>
            <TabButton icon={tab.icon} layout={layout}>
              {tab.label}
            </TabButton>
          </TabTrigger>
        ))}
      </TabList>
    </Tabs>
  );
}

function TabButton({
  children,
  icon,
  isFocused,
  layout,
  ...props
}: TabTriggerSlotProps & { icon?: string; layout: TabBarLayout }) {
  const label = typeof children === "string" ? children : "Tab";
  const focused = Boolean(isFocused);
  const labelRef = useRef<Text>(null);
  const fontScale = readFontScale();
  const rendered = layout.fontSize;
  const styleSize = Platform.OS === "web" ? rendered : rendered / fontScale;
  const lineRatio = theme.lineHeight.caption / theme.fontSize.caption;
  const stacked = layout.rows === 2;
  useEffect(() => {
    if (Platform.OS !== "web") return;
    const node = labelRef.current as unknown as HTMLElement | null;
    if (!node) return;
    return watchTabLabel(node);
  }, [label, rendered]);
  return (
    <Pressable
      {...(props as PressableProps)}
      accessibilityRole="link"
      accessibilityLabel={label}
      accessibilityState={{ selected: focused }}
      aria-current={focused ? "page" : undefined}
      style={[
        styles.tab,
        stacked
          ? { width: `${100 / layout.columns}%`, flexGrow: 0, flexBasis: "auto", minHeight: TAB_ROW_MIN_DP }
          : styles.tabGrow,
        focused ? styles.tabOn : styles.tabOff,
      ]}
    >
      <Text
        allowFontScaling={false}
        accessibilityElementsHidden
        importantForAccessibility="no"
        style={[styles.icon, focused ? styles.iconOn : styles.iconOff]}
      >
        {icon}
      </Text>
      <Text
        ref={labelRef}
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={Math.min(1, TAB_LABEL_FLOOR_PX / rendered)}
        textBreakStrategy="simple"
        android_hyphenationFrequency="none"
        style={[
          styles.label,
          noHyphen,
          { fontSize: styleSize, lineHeight: styleSize * lineRatio },
          focused ? styles.labelOn : styles.labelOff,
        ]}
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
    paddingTop: 6,
    minHeight: theme.size.tabBar,
    backgroundColor: theme.colors.surface,
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
  },
  tab: {
    minHeight: theme.size.minTap,
    minWidth: theme.size.minTap,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: TAB_SLOT_PAD,
    paddingVertical: 4,
  },
  tabGrow: {
    flex: 1,
  },
  tabOn: {
    backgroundColor: theme.colors.sandDeep,
  },
  tabOff: {
    backgroundColor: "transparent",
  },
  icon: {
    fontSize: theme.size.iconTab,
    lineHeight: 32,
  },
  iconOn: {
    color: theme.colors.saguaro,
  },
  iconOff: {
    color: theme.colors.inkMuted,
  },
  label: {
    width: "100%",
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
