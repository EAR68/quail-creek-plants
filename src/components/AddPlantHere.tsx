import { Pressable, StyleSheet, Switch, TextInput, View } from "react-native";

import { AppText } from "@/components/ui";
import {
  OWNER_OK_HINT,
  OWNER_OK_LABEL,
  fieldPhotoSlotCopy,
  TOO_FAR_BODY,
  TOO_FAR_TITLE,
  YARD_PHOTO_REMINDER,
  YARD_TOGGLE_LABEL,
  spotCountLabel,
} from "@/data/addPlantHere";
import { loggedSpotCount } from "@/data/plantSpots";
import { searchPlants } from "@/data/searchPlants";
import type { PlantView } from "@/data/types";
import { scaleAtLeast } from "@/data/fieldCheck";
import { theme } from "@/theme/theme";

const DISABLED = "#544A42";

export function AddPlantPicker({
  plants,
  recentIds,
  showAll,
  query,
  fontScale,
  onQuery,
  onShowAll,
  onPick,
  onCancel,
}: {
  plants: readonly PlantView[];
  recentIds: readonly string[];
  showAll: boolean;
  query: string;
  fontScale: number;
  onQuery: (value: string) => void;
  onShowAll: () => void;
  onPick: (plant: PlantView) => void;
  onCancel: () => void;
}) {
  const trimmed = query.trim();
  const results = trimmed.length >= 2 ? searchPlants(plants, trimmed) : [];
  const recent = recentIds
    .map((id) => plants.find((plant) => plant.id === id))
    .filter((plant): plant is PlantView => Boolean(plant));
  const browsing = trimmed.length < 2;
  const listed = browsing ? (recent.length > 0 && !showAll ? recent : [...plants].sort((a, b) => a.commonName.localeCompare(b.commonName))) : results;
  const stacked = scaleAtLeast(fontScale, 1.5);
  return (
    <View testID="add-plant-picker" style={styles.sheet}>
      <AppText kind="title3" accessibilityRole="header">Step 1 of 3 · Choose the plant</AppText>
      <View style={styles.searchRow}>
        <TextInput
          accessibilityLabel="Search plant names"
          placeholder="Search plant names"
          placeholderTextColor={theme.colors.inkMuted}
          value={query}
          onChangeText={onQuery}
          style={styles.search}
          autoCorrect={false}
          autoCapitalize="none"
        />
        {query ? (
          <Pressable accessibilityRole="button" accessibilityLabel="Clear search" onPress={() => onQuery("")} style={styles.clear}>
            <AppText kind="button">Clear search</AppText>
          </Pressable>
        ) : null}
      </View>
      {browsing ? <AppText kind="title3">{recent.length > 0 && !showAll ? "Recently added" : "All plants"}</AppText> : null}
      {browsing && recent.length > 0 && !showAll ? (
        <Pressable accessibilityRole="button" accessibilityLabel={`Show all plants (${plants.length})`} onPress={onShowAll} style={styles.textButton}>
          <AppText kind="button">{`Show all plants (${plants.length})`}</AppText>
        </Pressable>
      ) : null}
      {!browsing && results.length === 0 ? (
        <AppText>{`No plants match "${trimmed}". Try another name.`}</AppText>
      ) : null}
      {listed.map((plant) => (
        <Pressable
          key={plant.id}
          accessibilityRole="button"
          accessibilityLabel={`${plant.commonName}. ${spotCountLabel(loggedSpotCount(plant.locations))}`}
          onPress={() => onPick(plant)}
          style={[styles.plantRow, stacked && styles.plantRowStacked]}
        >
          <PlantThumb plant={plant} />
          <View style={styles.plantCopy}>
            <AppText kind="title3">{plant.commonName}</AppText>
            {plant.scientificName ? (
              <AppText kind="caption" color={theme.colors.inkMuted} style={styles.italic}>{plant.scientificName}</AppText>
            ) : null}
            <AppText kind="caption" color={theme.colors.sky}>{spotCountLabel(loggedSpotCount(plant.locations))}</AppText>
          </View>
        </Pressable>
      ))}
      <Pressable accessibilityRole="button" accessibilityLabel="Cancel" onPress={onCancel} style={styles.cancel}>
        <AppText kind="button">Cancel</AppText>
      </Pressable>
    </View>
  );
}

function plantImage() {
  (globalThis as { __DEV__?: boolean }).__DEV__ ??= false;
  return (require("@/components/PlantImage") as typeof import("@/components/PlantImage")).PlantImage;
}

function PlantThumb({ plant }: { plant: PlantView }) {
  const photo = plant.photos[0];
  const Image = plantImage();
  return (
    <View style={styles.thumb}>
      {photo ? (
        <Image file={photo.file} remoteUri={photo.remoteUri} thumb label={photo.caption} width={72} height={72} />
      ) : null}
    </View>
  );
}

export function AddPlantPinExtras({
  fontScale,
  duplicateCopy,
  privateYard,
  ownerOk,
  onToggleYard,
  onToggleOwner,
  onUseLocation,
  onSeeDuplicate,
}: {
  fontScale: number;
  duplicateCopy: string | null;
  privateYard: boolean;
  ownerOk: boolean;
  onToggleYard: (value: boolean) => void;
  onToggleOwner: (value: boolean) => void;
  onUseLocation: () => void;
  onSeeDuplicate?: () => void;
}) {
  const wrap = scaleAtLeast(fontScale, 1.5);
  return (
    <View testID="add-plant-pin-extras">
      {duplicateCopy ? (
        <View testID="duplicate-card" style={styles.caution}>
          <AppText maxFontSizeMultiplier={1.5}>{`⚠ ${duplicateCopy}`}</AppText>
          <Pressable accessibilityRole="button" accessibilityLabel="See it on the map" onPress={onSeeDuplicate} style={styles.textButton}>
            <AppText kind="button" maxFontSizeMultiplier={1.5}>See it on the map</AppText>
          </Pressable>
        </View>
      ) : null}
      <Pressable accessibilityRole="button" accessibilityLabel="Use my current location" onPress={onUseLocation} style={styles.locationButton}>
        <AppText kind="button" color={theme.colors.sky} maxFontSizeMultiplier={1.5}>◎ Use my current location</AppText>
      </Pressable>
      <Pressable
        accessibilityRole="switch"
        accessibilityLabel={YARD_TOGGLE_LABEL}
        accessibilityState={{ checked: privateYard }}
        onPress={() => onToggleYard(!privateYard)}
        style={styles.toggleRow}
      >
        <AppText maxFontSizeMultiplier={1.5} style={[styles.toggleLabel, wrap && styles.toggleWrap]}>{YARD_TOGGLE_LABEL}</AppText>
        <View style={styles.switchSide}>
          <AppText maxFontSizeMultiplier={1.5}>{privateYard ? "On" : "Off"}</AppText>
          <Switch
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            value={privateYard}
            onValueChange={onToggleYard}
            trackColor={{ false: theme.colors.sandDeep, true: theme.colors.saguaro }}
            thumbColor={theme.colors.surface}
          />
        </View>
      </Pressable>
      {privateYard ? (
        <View style={styles.indent}>
          <Pressable
            accessibilityRole="checkbox"
            accessibilityLabel={OWNER_OK_LABEL}
            accessibilityState={{ checked: ownerOk }}
            onPress={() => onToggleOwner(!ownerOk)}
            style={styles.checkRow}
          >
            <View style={[styles.box, ownerOk && styles.boxOn]}>
              {ownerOk ? <AppText color={theme.colors.onColor}>✓</AppText> : null}
            </View>
            <AppText maxFontSizeMultiplier={1.5}>{OWNER_OK_LABEL}</AppText>
          </Pressable>
          {ownerOk ? null : <AppText color={theme.colors.inkMuted} maxFontSizeMultiplier={1.5}>{OWNER_OK_HINT}</AppText>}
          <AppText maxFontSizeMultiplier={1.5}>{`ⓘ ${YARD_PHOTO_REMINDER}`}</AppText>
        </View>
      ) : null}
    </View>
  );
}

export function TooFarBox({ onUseLocation }: { onUseLocation: () => void }) {
  return (
    <View testID="too-far-box" accessibilityRole="alert" style={styles.error}>
      <AppText maxFontSizeMultiplier={1.5}>{`⚠ ${TOO_FAR_TITLE}`}</AppText>
      <AppText maxFontSizeMultiplier={1.5}>{TOO_FAR_BODY}</AppText>
      <Pressable accessibilityRole="button" accessibilityLabel="Use my current location" onPress={onUseLocation} style={styles.locationButton}>
        <AppText kind="button" color={theme.colors.sky} maxFontSizeMultiplier={1.5}>◎ Use my current location</AppText>
      </Pressable>
    </View>
  );
}

export function AddPlantPhotos({
  plantName,
  count,
  remaining,
  privateYard,
  fontScale,
  saving,
  denied,
  photos,
  onTake,
  onLibrary,
  onRemove,
  onRetake,
  onBack,
  onSave,
}: {
  plantName: string;
  count: number;
  /** Slots left for photos this feature can still add. */
  remaining: number;
  privateYard: boolean;
  fontScale: number;
  saving: boolean;
  denied: boolean;
  photos: readonly { photoId: string; localPath: string }[];
  onTake: () => void;
  onLibrary: () => void;
  onRemove: (photoId: string) => void;
  onRetake: (photoId: string) => void;
  onBack: () => void;
  onSave: () => void;
}) {
  const stacked = scaleAtLeast(fontScale, 1.3);
  const narrow = scaleAtLeast(fontScale, 1.5);
  const full = remaining <= 0;
  const ready = count >= 1 && !saving;
  return (
    <View testID="add-plant-photos" style={styles.sheet}>
      <AppText kind="title3" accessibilityRole="header">{`Step 3 of 3 · Photos of ${plantName}`}</AppText>
      <AppText>Add at least one photo. They go straight onto the map.</AppText>
      {privateYard ? <AppText>{`ⓘ ${YARD_PHOTO_REMINDER}`}</AppText> : (
        <AppText>Keep people, house numbers and license plates out of the photo.</AppText>
      )}
      {denied && !full ? (
        <View accessibilityRole="alert" style={styles.error}>
          <AppText>⚠ Camera access is off. Turn it on in Settings, or choose from library.</AppText>
          <Pressable accessibilityRole="button" accessibilityLabel="Choose from library" onPress={onLibrary} style={styles.locationButton}>
            <AppText kind="button">Choose from library</AppText>
          </Pressable>
        </View>
      ) : null}
      <View style={stacked ? styles.stack : styles.rowButtons}>
        <Pressable accessibilityRole="button" accessibilityLabel="Take photo" disabled={full || saving} accessibilityState={{ disabled: full || saving }} onPress={onTake} style={[styles.primary, (full || saving) && styles.disabled]}>
          <AppText kind="button" color={full || saving ? DISABLED : theme.colors.onColor}>📷 Take photo</AppText>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="Choose from library" disabled={full || saving} accessibilityState={{ disabled: full || saving }} onPress={onLibrary} style={[styles.outline, (full || saving) && styles.disabled]}>
          <AppText kind="button" color={full || saving ? DISABLED : theme.colors.sky}>🖼 Choose from library</AppText>
        </Pressable>
      </View>
      <AppText>{fieldPhotoSlotCopy(remaining)}</AppText>
      <View style={styles.grid}>
        {photos.map((photo) => (
          <View key={photo.photoId} style={[styles.tile, narrow && styles.tileNarrow]}>
            {(() => {
              const Image = plantImage();
              return <Image file={photo.localPath} remoteUri={photo.localPath} label="Plant photo" width={96} height={96} />;
            })()}
            <Pressable accessibilityRole="button" accessibilityLabel="Remove" onPress={() => onRemove(photo.photoId)} style={styles.tileButton}>
              <AppText>✕ Remove</AppText>
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel="Retake" onPress={() => onRetake(photo.photoId)} style={styles.tileButton}>
              <AppText>↻ Retake</AppText>
            </Pressable>
          </View>
        ))}
      </View>
      <View style={styles.footerRow}>
        <Pressable accessibilityRole="button" accessibilityLabel="Back" disabled={saving} onPress={onBack} style={styles.cancel}>
          <AppText kind="button">Back</AppText>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={ready ? "Save new location" : "Add a photo to save"}
          disabled={!ready}
          onPress={onSave}
          style={[styles.primary, !ready && styles.disabled]}
        >
          <AppText kind="button" color={ready ? theme.colors.onColor : DISABLED}>{saving ? "Saving…" : ready ? "Save new location" : "Add a photo to save"}</AppText>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  sheet: { gap: theme.space.sm, padding: theme.space.md, backgroundColor: theme.colors.sand },
  searchRow: { flexDirection: "row", alignItems: "center", gap: theme.space.sm },
  search: {
    flex: 1,
    minHeight: 56,
    borderWidth: 2,
    borderColor: theme.colors.ink,
    borderRadius: theme.radius.md,
    backgroundColor: theme.colors.surface,
    color: theme.colors.ink,
    fontSize: theme.fontSize.body,
    paddingHorizontal: theme.space.md,
  },
  clear: { minHeight: 48, justifyContent: "center", paddingHorizontal: theme.space.sm },
  textButton: { minHeight: 48, justifyContent: "center" },
  plantRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.space.md,
    minHeight: 72,
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.md,
    padding: theme.space.sm,
  },
  plantRowStacked: { flexDirection: "column", alignItems: "stretch" },
  thumb: { width: 72, height: 72, borderRadius: theme.radius.md, overflow: "hidden", backgroundColor: theme.colors.sandDeep },
  plantCopy: { flex: 1, gap: 2 },
  italic: { fontStyle: "italic" },
  cancel: {
    minHeight: 56,
    borderWidth: 2,
    borderColor: theme.colors.ink,
    borderRadius: theme.radius.md,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: theme.colors.surface,
    paddingHorizontal: theme.space.md,
  },
  caution: {
    backgroundColor: theme.colors.cautionBg,
    borderWidth: 2,
    borderColor: theme.colors.ink,
    borderRadius: theme.radius.md,
    padding: theme.space.md,
    gap: theme.space.sm,
  },
  locationButton: {
    minHeight: 56,
    borderWidth: 2,
    borderColor: theme.colors.sky,
    borderRadius: theme.radius.md,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: theme.colors.surface,
    paddingHorizontal: theme.space.md,
  },
  toggleRow: {
    minHeight: 56,
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: theme.space.md,
    paddingVertical: theme.space.sm,
  },
  toggleLabel: { flex: 1, flexShrink: 1 },
  toggleWrap: { flexWrap: "wrap" },
  switchSide: { alignItems: "center", minWidth: 64 },
  indent: { marginLeft: 16, gap: theme.space.sm },
  checkRow: { minHeight: 56, flexDirection: "row", alignItems: "center", gap: theme.space.md },
  box: {
    width: 24,
    height: 24,
    borderWidth: 2,
    borderColor: theme.colors.ink,
    borderRadius: 4,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: theme.colors.surface,
  },
  boxOn: { backgroundColor: theme.colors.saguaro, borderColor: theme.colors.saguaro },
  error: {
    backgroundColor: theme.colors.surface,
    borderWidth: 4,
    borderColor: theme.colors.terracotta,
    borderRadius: theme.radius.md,
    padding: theme.space.md,
    gap: theme.space.sm,
  },
  rowButtons: { flexDirection: "row", gap: theme.space.sm },
  stack: { gap: theme.space.sm },
  primary: {
    flex: 1,
    minHeight: 56,
    borderRadius: theme.radius.md,
    backgroundColor: theme.colors.saguaro,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: theme.space.md,
  },
  outline: {
    flex: 1,
    minHeight: 56,
    borderRadius: theme.radius.md,
    borderWidth: 2,
    borderColor: theme.colors.sky,
    backgroundColor: theme.colors.surface,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: theme.space.md,
  },
  disabled: { backgroundColor: theme.colors.sandDeep, borderColor: theme.colors.sandDeep },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: theme.space.sm },
  tile: { width: "30%", minWidth: 96, gap: theme.space.xs },
  tileNarrow: { width: "46%" },
  tileButton: { minHeight: 48, justifyContent: "center" },
  footerRow: { flexDirection: "row", gap: theme.space.sm },
});
