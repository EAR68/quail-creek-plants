import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";

import { PlantImage } from "@/components/PlantImage";
import { AppText } from "@/components/ui";
import { groupPhotosForList, groupPhotosForPin, type OrderedSpot, type SpotPhoto } from "@/data/spotGroups";
import { theme } from "@/theme/theme";

const unbroken = { hyphens: "none" } as unknown as { textAlign: "center" };

export function SpotPhotoGroups({
  mode,
  photos,
  spots,
  openedNumber,
  permissionGranted,
  plantName = "plant",
  onSeeMap,
}: {
  mode: "pin" | "list";
  photos: readonly SpotPhoto[];
  spots: readonly OrderedSpot[];
  openedNumber: number | null;
  permissionGranted: boolean;
  plantName?: string;
  onSeeMap?: () => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const [openedGroups, setOpenedGroups] = useState<Record<string, boolean>>({});
  if (mode === "pin" && openedNumber) {
    const state = groupPhotosForPin({ photos, spots, openedNumber, expanded, plantName });
    const groups = state.note || expanded ? state.groups : [];
    return (
      <View style={styles.block}>
        {state.note ? <AppText>{state.note}</AppText> : null}
        {state.title ? (
          <AppText kind="title3" accessibilityRole="header">
            {state.title}
          </AppText>
        ) : null}
        <PhotoStrip photos={state.photos} />
        {groups.map((group) => (
          <View key={group.title} style={styles.group}>
            <AppText kind="title3">{group.title}</AppText>
            <PhotoStrip photos={group.photos} />
          </View>
        ))}
        {state.expandLabel ? (
          <Pressable accessibilityRole="button" accessibilityLabel={state.expandLabel} onPress={() => setExpanded(true)} style={styles.button}>
            <AppText kind="button" color={theme.colors.onColor} style={unbroken}>
              {state.expandLabel}
            </AppText>
          </Pressable>
        ) : null}
        {state.collapseLabel ? (
          <Pressable accessibilityRole="button" accessibilityLabel={state.collapseLabel} onPress={() => setExpanded(false)} style={styles.button}>
            <AppText kind="button" color={theme.colors.onColor} style={unbroken}>
              {state.collapseLabel}
            </AppText>
          </Pressable>
        ) : null}
      </View>
    );
  }
  const listed = groupPhotosForList({ photos, spots, permissionGranted, plantName });
  return (
    <View style={styles.block}>
      {listed.hero ? <PlantImage file={listed.hero.file} remoteUri={listed.hero.remoteUri} label={listed.hero.caption} /> : null}
      {listed.groups.map((group) => {
        const open = openedGroups[group.title] === true;
        const shown = open ? group.photos : group.preview;
        return (
          <View key={group.title} style={styles.group}>
            <AppText kind="title3">{group.title}</AppText>
            <PhotoStrip photos={shown} />
            {!open && group.moreLabel ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={group.moreLabel}
                onPress={() => setOpenedGroups((current) => ({ ...current, [group.title]: true }))}
                style={styles.more}
              >
                <AppText kind="button" color={theme.colors.saguaro} style={unbroken}>
                  {group.moreLabel}
                </AppText>
              </Pressable>
            ) : null}
          </View>
        );
      })}
      {listed.mapLabel && onSeeMap ? (
        <Pressable accessibilityRole="button" accessibilityLabel={listed.mapLabel} onPress={onSeeMap} style={styles.button}>
          <AppText kind="button" color={theme.colors.onColor} style={unbroken}>
            {listed.mapLabel}
          </AppText>
        </Pressable>
      ) : null}
    </View>
  );
}

function PhotoStrip({ photos }: { photos: readonly SpotPhoto[] }) {
  if (photos.length === 0) return null;
  return (
    <View style={styles.strip}>
      {photos.map((photo) => (
        <PlantImage key={photo.file} file={photo.file} remoteUri={photo.remoteUri} label={photo.caption} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  block: {
    gap: theme.space.md,
  },
  group: {
    gap: theme.space.sm,
  },
  strip: {
    gap: theme.space.sm,
  },
  button: {
    minHeight: theme.size.button,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: theme.space.md,
    borderRadius: theme.radius.md,
    backgroundColor: theme.colors.saguaro,
  },
  more: {
    minHeight: theme.size.minTap,
    justifyContent: "center",
  },
});
