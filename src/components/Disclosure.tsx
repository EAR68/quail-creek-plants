import { useState, type ReactNode } from "react";
import { Pressable, StyleSheet, View } from "react-native";

import { AppText } from "@/components/ui";
import { theme } from "@/theme/theme";

export function Disclosure({
  title,
  icon,
  children,
  startOpen = false,
}: {
  title: string;
  icon?: string;
  children: ReactNode;
  startOpen?: boolean;
}) {
  const [open, setOpen] = useState(startOpen);
  const action = open ? "Hide" : "Show";
  return (
    <View style={styles.card}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${action} ${title}`}
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen((value) => !value)}
        style={styles.header}
      >
        <AppText kind="title3" accessibilityRole="header" style={styles.title}>
          {icon ? `${icon} ` : ""}
          {title}
        </AppText>
        <AppText kind="body" color={theme.colors.saguaro} style={styles.action}>
          {action} {open ? "▲" : "▼"}
        </AppText>
      </Pressable>
      {open ? <View style={styles.body}>{children}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.md,
    paddingHorizontal: theme.space.md,
  },
  header: {
    minHeight: 64,
    flexDirection: "row",
    alignItems: "center",
    gap: theme.space.sm,
  },
  title: {
    flex: 1,
  },
  action: {
    textDecorationLine: "underline",
  },
  body: {
    gap: theme.space.md,
    borderTopWidth: 1,
    borderTopColor: theme.colors.sandDeep,
    paddingTop: theme.space.md,
    paddingBottom: theme.space.md,
  },
});
