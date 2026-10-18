import { useRef, useState, type ComponentRef } from "react";
import {
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from "react-native";
import { Gesture, GestureDetector, GestureHandlerRootView } from "react-native-gesture-handler";
import { runOnJS, useSharedValue } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { acceptPhotoIndex, photoIndexFromScroll } from "@/components/photoPager";
import { PlantImage } from "@/components/PlantImage";
import { AppButton, AppText } from "@/components/ui";
import type { PlantPhoto } from "@/data/types";
import { theme } from "@/theme/theme";

const PHOTO_HEIGHT = 220;

export function PhotoGallery({
  photos,
  plantName,
}: {
  photos: PlantPhoto[];
  plantName: string;
}) {
  const scroller = useRef<ComponentRef<typeof ScrollView>>(null);
  const frameWidth = useRef(320);
  const [width, setWidth] = useState(320);
  const [index, setIndex] = useState(0);
  const indexRef = useRef(0);
  const lockedIndex = useRef<number | null>(null);
  const [viewerOpen, setViewerOpen] = useState(false);

  function rememberIndex(next: number) {
    const clamped = Math.min(photos.length - 1, Math.max(0, next));
    indexRef.current = clamped;
    setIndex(clamped);
  }

  function go(delta: number) {
    const next = Math.min(photos.length - 1, Math.max(0, indexRef.current + delta));
    lockedIndex.current = next;
    rememberIndex(next);
    scroller.current?.scrollTo({ x: frameWidth.current * next, animated: true });
  }

  function proposedIndex(event: NativeSyntheticEvent<NativeScrollEvent>) {
    return photoIndexFromScroll(event.nativeEvent.contentOffset.x, frameWidth.current, photos.length);
  }

  function onScroll(event: NativeSyntheticEvent<NativeScrollEvent>) {
    const next = acceptPhotoIndex(indexRef.current, proposedIndex(event), lockedIndex.current);
    if (next !== indexRef.current) rememberIndex(next);
  }

  function onScrollEnd(event: NativeSyntheticEvent<NativeScrollEvent>) {
    const proposed = proposedIndex(event);
    if (lockedIndex.current !== null && proposed !== lockedIndex.current) return;
    lockedIndex.current = null;
    if (proposed !== indexRef.current) rememberIndex(proposed);
  }

  if (photos.length === 0) {
    return (
      <View style={styles.empty}>
        <AppText>No photo yet.</AppText>
      </View>
    );
  }

  const photo = photos[index] ?? photos[0];

  return (
    <View style={styles.wrap}>
      <View
        style={styles.frame}
        onLayout={(event) => {
          const nextWidth = Math.max(1, event.nativeEvent.layout.width);
          frameWidth.current = nextWidth;
          setWidth(nextWidth);
        }}
      >
        <ScrollView
          ref={scroller}
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          onScroll={onScroll}
          onMomentumScrollEnd={onScrollEnd}
          onScrollEndDrag={onScrollEnd}
          scrollEventThrottle={32}
          accessible
          focusable
          accessibilityRole="adjustable"
          accessibilityLabel={`${plantName} photos`}
          accessibilityHint="Swipe sideways for another photo, or use Previous and Next."
          accessibilityValue={{
            min: 1,
            max: photos.length,
            now: index + 1,
            text: `Photo ${index + 1} of ${photos.length}`,
          }}
          {...galleryValue(index, photos.length)}
        >
          {photos.map((item, itemIndex) => (
            <View key={item.file} style={{ width, height: PHOTO_HEIGHT }}>
              <PlantImage
                file={item.file}
                label={item.caption}
                height={PHOTO_HEIGHT}
              />
            </View>
          ))}
        </ScrollView>
      </View>
      <View style={styles.inset}>
        <View style={styles.pager}>
          <PagerButton label="Previous photo" text="‹ Prev" disabled={index === 0} onPress={() => go(-1)} />
          <AppText accessibilityLiveRegion="polite">
            · {index + 1} of {photos.length} ·
          </AppText>
          <PagerButton
            label="Next photo"
            text="Next ›"
            disabled={index >= photos.length - 1}
            onPress={() => go(1)}
          />
        </View>
        <AppButton
          label="View full size"
          tone="secondary"
          onPress={() => setViewerOpen(true)}
          accessibilityLabel={`View full size photo of ${plantName}`}
        />
      </View>
      <FullSizeViewer
        visible={viewerOpen}
        photo={photo}
        plantName={plantName}
        index={index}
        count={photos.length}
        onClose={() => setViewerOpen(false)}
      />
    </View>
  );
}

function galleryValue(index: number, count: number) {
  return {
    "aria-valuemin": 1,
    "aria-valuemax": count,
    "aria-valuenow": index + 1,
    "aria-valuetext": `Photo ${index + 1} of ${count}`,
  } as object;
}

function photoAccessLabel(photo: PlantPhoto) {
  return photo.caption;
}

function PagerButton({
  label,
  text,
  disabled,
  onPress,
}: {
  label: string;
  text: string;
  disabled?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.pagerButton, pressed && !disabled && styles.pressed]}
    >
      <AppText kind="button" color={disabled ? theme.colors.inkMuted : theme.colors.saguaro}>
        {text}
      </AppText>
    </Pressable>
  );
}

function FullSizeViewer({
  visible,
  photo,
  plantName,
  index,
  count,
  onClose,
}: {
  visible: boolean;
  photo: PlantPhoto;
  plantName: string;
  index: number;
  count: number;
  onClose: () => void;
}) {
  const insets = useSafeAreaInsets();
  const [scale, setScale] = useState(1);
  const scaleShared = useSharedValue(1);
  const pinchStart = useSharedValue(1);
  const [frame, setFrame] = useState({ width: 320, height: 420 });

  function applyScale(next: number) {
    const clamped = Math.min(4, Math.max(1, next));
    scaleShared.value = clamped;
    setScale(clamped);
  }

  const pinch = Gesture.Pinch()
    .onBegin(() => {
      pinchStart.value = scaleShared.value;
    })
    .onUpdate((event) => {
      const next = Math.min(4, Math.max(1, pinchStart.value * event.scale));
      scaleShared.value = next;
      runOnJS(setScale)(next);
    })
    .onFinalize(() => {
      pinchStart.value = scaleShared.value;
    });

  function close() {
    applyScale(1);
    onClose();
  }

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={close}>
      <GestureHandlerRootView style={styles.viewer}>
        <View
          style={[
            styles.viewerHeader,
            {
              paddingTop:
                Math.max(insets.top, Platform.OS === "android" ? StatusBar.currentHeight ?? 0 : 0) +
                theme.space.sm,
            },
          ]}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Close full size photo"
            onPress={close}
            style={styles.close}
          >
            <AppText kind="button">✕ Close</AppText>
          </Pressable>
        </View>
        <GestureDetector gesture={pinch}>
          <View
            style={styles.viewerFrame}
            onLayout={(event) => {
              setFrame({
                width: Math.max(1, event.nativeEvent.layout.width),
                height: Math.max(1, event.nativeEvent.layout.height),
              });
            }}
          >
            <ScrollView
              contentContainerStyle={styles.zoomContent}
              scrollEnabled={scale > 1.05}
              maximumZoomScale={1}
            >
              <View style={{ width: frame.width * scale, height: frame.height * scale }}>
                <PlantImage
                  file={photo.file}
                  label={photoAccessLabel(photo)}
                  height={frame.height * scale}
                />
              </View>
            </ScrollView>
          </View>
        </GestureDetector>
        <View style={[styles.viewerControls, { paddingBottom: Math.max(insets.bottom, theme.space.md) }]}>
          <ZoomButton label="Zoom in" disabled={scale >= 4} onPress={() => applyScale(scale + 0.5)} />
          <ZoomButton label="Zoom out" disabled={scale <= 1.05} onPress={() => applyScale(scale - 0.5)} />
          <ZoomButton
            label="Fit"
            disabled={scale <= 1.05}
            onPress={() => applyScale(1)}
          />
        </View>
      </GestureHandlerRootView>
    </Modal>
  );
}

function ZoomButton({
  label,
  disabled,
  onPress,
}: {
  label: string;
  disabled?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.zoomButton,
        disabled ? styles.zoomOff : styles.zoomOn,
        pressed && !disabled && styles.pressed,
      ]}
    >
      <AppText kind="button" color={disabled ? theme.colors.ink : theme.colors.saguaro}>
        {label}
      </AppText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrap: {
    gap: theme.space.sm,
  },
  empty: {
    minHeight: 120,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: theme.colors.sandDeep,
    borderRadius: theme.radius.lg,
  },
  frame: {
    height: PHOTO_HEIGHT,
    marginHorizontal: -theme.space.lg,
    backgroundColor: theme.colors.sandDeep,
    overflow: "hidden",
  },
  inset: {
    paddingHorizontal: theme.space.xs,
    gap: theme.space.sm,
  },
  pager: {
    minHeight: theme.size.minTap,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: theme.space.sm,
  },
  pagerButton: {
    minHeight: theme.size.minTap,
    minWidth: theme.size.minTap,
    justifyContent: "center",
    paddingHorizontal: theme.space.lg,
  },
  pressed: {
    opacity: 0.88,
  },
  viewer: {
    flex: 1,
    backgroundColor: theme.colors.sand,
  },
  viewerHeader: {
    minHeight: theme.size.minTap,
    paddingHorizontal: theme.space.lg,
    paddingBottom: theme.space.sm,
    justifyContent: "center",
  },
  close: {
    minHeight: theme.size.minTap,
    minWidth: theme.size.minTap,
    alignSelf: "flex-start",
    justifyContent: "center",
    paddingHorizontal: theme.space.md,
    borderRadius: theme.radius.md,
    borderWidth: 1.5,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface,
  },
  viewerFrame: {
    flex: 1,
    overflow: "hidden",
    backgroundColor: theme.colors.sandDeep,
  },
  zoomContent: {
    alignItems: "center",
    justifyContent: "center",
  },
  viewerControls: {
    flexDirection: "row",
    gap: theme.space.sm,
    paddingHorizontal: 20,
    paddingTop: theme.space.md,
  },
  zoomButton: {
    flex: 1,
    minHeight: theme.size.minTap,
    paddingHorizontal: 20,
    borderRadius: theme.radius.md,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 2,
  },
  zoomOn: {
    backgroundColor: theme.colors.surface,
    borderColor: theme.colors.saguaro,
  },
  zoomOff: {
    backgroundColor: theme.colors.sandDeep,
    borderColor: theme.colors.border,
  },
});
