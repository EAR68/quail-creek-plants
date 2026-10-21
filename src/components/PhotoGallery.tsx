import { useEffect, useRef, useState, type ComponentRef } from "react";
import {
  AccessibilityInfo,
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
import {
  photoOpenLabel,
  shouldOpenPhotoOnRelease,
  touchPoint,
  viewerAnnouncement,
  viewerCanPage,
  viewerCounterLabel,
  viewerScrollAnimated,
  viewerShowsStepButtons,
} from "@/components/photoViewer";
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
  const frameNode = useRef<ComponentRef<typeof View>>(null);
  const frameWidth = useRef(320);
  const [width, setWidth] = useState(320);
  const [index, setIndex] = useState(0);
  const indexRef = useRef(0);
  const lockedIndex = useRef<number | null>(null);
  const [viewerOpen, setViewerOpen] = useState(false);
  const [reduceMotion, setReduceMotion] = useState(false);
  const scrollX = useRef(0);
  const touchGeneration = useRef(0);
  const touch = useRef({ x: 0, y: 0, scrollX: 0, dx: 0, dy: 0, scrollDx: 0 });

  function beginTouch(x: number, y: number) {
    touchGeneration.current += 1;
    touch.current = { x, y, scrollX: scrollX.current, dx: 0, dy: 0, scrollDx: 0 };
  }

  function releaseTouch() {
    const generation = touchGeneration.current;
    setTimeout(() => {
      if (touchGeneration.current !== generation) return;
      touch.current = { x: 0, y: 0, scrollX: scrollX.current, dx: 0, dy: 0, scrollDx: 0 };
    }, 50);
  }

  function moveTouch(x: number, y: number) {
    touch.current.dx = x - touch.current.x;
    touch.current.dy = y - touch.current.y;
    touch.current.scrollDx = scrollX.current - touch.current.scrollX;
  }

  function rememberIndex(next: number) {
    const clamped = Math.min(photos.length - 1, Math.max(0, next));
    indexRef.current = clamped;
    setIndex(clamped);
  }

  function go(delta: number) {
    const next = Math.min(photos.length - 1, Math.max(0, indexRef.current + delta));
    lockedIndex.current = next;
    rememberIndex(next);
    scroller.current?.scrollTo({ x: frameWidth.current * next, animated: viewerScrollAnimated(reduceMotion) });
  }

  useEffect(() => {
    const node = frameNode.current as unknown as {
      addEventListener?: (type: string, listener: (event: PointerEvent) => void) => void;
      removeEventListener?: (type: string, listener: (event: PointerEvent) => void) => void;
    } | null;
    if (!node?.addEventListener || !node.removeEventListener) return;
    const down = (event: PointerEvent) => beginTouch(event.pageX, event.pageY);
    const move = (event: PointerEvent) => {
      if (event.pointerType === "mouse" && event.buttons === 0) return;
      moveTouch(event.pageX, event.pageY);
    };
    const up = (event: PointerEvent) => {
      moveTouch(event.pageX, event.pageY);
      releaseTouch();
    };
    node.addEventListener("pointerdown", down);
    node.addEventListener("pointermove", move);
    node.addEventListener("pointerup", up);
    return () => {
      node.removeEventListener?.("pointerdown", down);
      node.removeEventListener?.("pointermove", move);
      node.removeEventListener?.("pointerup", up);
    };
  }, []);

  useEffect(() => {
    let live = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((value) => {
        if (live) setReduceMotion(Boolean(value));
      })
      .catch(() => undefined);
    const subscription = AccessibilityInfo.addEventListener("reduceMotionChanged", (value) => {
      setReduceMotion(Boolean(value));
    });
    return () => {
      live = false;
      subscription.remove();
    };
  }, []);

  function proposedIndex(event: NativeSyntheticEvent<NativeScrollEvent>) {
    return photoIndexFromScroll(event.nativeEvent.contentOffset.x, frameWidth.current, photos.length);
  }

  function onScroll(event: NativeSyntheticEvent<NativeScrollEvent>) {
    scrollX.current = event.nativeEvent.contentOffset.x;
    touch.current.scrollDx = scrollX.current - touch.current.scrollX;
    const next = acceptPhotoIndex(indexRef.current, proposedIndex(event), lockedIndex.current);
    if (next !== indexRef.current) rememberIndex(next);
  }

  function showViewer(itemIndex: number) {
    const next = Math.min(photos.length - 1, Math.max(0, itemIndex));
    lockedIndex.current = next;
    rememberIndex(next);
    scroller.current?.scrollTo({ x: frameWidth.current * next, animated: false });
    setViewerOpen(true);
  }

  function openAt(itemIndex: number) {
    const gesture = touch.current;
    touch.current = { x: 0, y: 0, scrollX: scrollX.current, dx: 0, dy: 0, scrollDx: 0 };
    if (!shouldOpenPhotoOnRelease(gesture)) return;
    showViewer(itemIndex);
  }

  function onViewerIndex(next: number) {
    const clamped = Math.min(photos.length - 1, Math.max(0, next));
    lockedIndex.current = clamped;
    rememberIndex(clamped);
    scroller.current?.scrollTo({
      x: frameWidth.current * clamped,
      animated: viewerScrollAnimated(reduceMotion),
    });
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

  return (
    <View style={styles.wrap}>
      <View
        style={styles.frame}
        ref={frameNode}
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
          onTouchStart={(event) => {
            const point = touchPoint(event.nativeEvent);
            beginTouch(point.x, point.y);
          }}
          onTouchMove={(event) => {
            const point = touchPoint(event.nativeEvent);
            moveTouch(point.x, point.y);
          }}
          onTouchEnd={(event) => {
            const point = touchPoint(event.nativeEvent);
            moveTouch(point.x, point.y);
            releaseTouch();
          }}
          scrollEventThrottle={32}
          accessible={false}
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
            <Pressable
              key={item.file}
              accessibilityRole="button"
              accessibilityLabel={photoOpenLabel(plantName, itemIndex, photos.length)}
              accessibilityHint="Swipe sideways for another photo, or use Previous and Next."
              onPress={() => openAt(itemIndex)}
              style={{ width, height: PHOTO_HEIGHT }}
            >
              <PlantImage file={item.file} label={item.caption} height={PHOTO_HEIGHT} decorative />
            </Pressable>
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
          onPress={() => showViewer(indexRef.current)}
          accessibilityLabel={`View full size photo of ${plantName}`}
        />
      </View>
      <FullSizeViewer
        visible={viewerOpen}
        photos={photos}
        index={index}
        reduceMotion={reduceMotion}
        onIndexChange={onViewerIndex}
        onClose={() => {
          setViewerOpen(false);
          scroller.current?.scrollTo({
            x: frameWidth.current * indexRef.current,
            animated: false,
          });
        }}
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
  photos,
  index,
  reduceMotion,
  onIndexChange,
  onClose,
}: {
  visible: boolean;
  photos: PlantPhoto[];
  index: number;
  reduceMotion: boolean;
  onIndexChange: (index: number) => void;
  onClose: () => void;
}) {
  const insets = useSafeAreaInsets();
  const scroller = useRef<ComponentRef<typeof ScrollView>>(null);
  const drag = useRef({ x: 0, scroll: 0 });
  const [scale, setScale] = useState(1);
  const scaleRef = useRef(1);
  const scaleShared = useSharedValue(1);
  const pinchStart = useSharedValue(1);
  const [frame, setFrame] = useState({ width: 320, height: 420 });
  const frameWidth = useRef(320);
  const indexRef = useRef(index);
  indexRef.current = index;

  function applyScale(next: number) {
    const clamped = Math.min(4, Math.max(1, next));
    scaleShared.value = clamped;
    scaleRef.current = clamped;
    setScale(clamped);
  }

  function align(next: number, animated: boolean) {
    scroller.current?.scrollTo({ x: frameWidth.current * next, animated });
  }

  function scrollLeft() {
    const node = scroller.current as unknown as { scrollLeft?: number } | null;
    return typeof node?.scrollLeft === "number" ? node.scrollLeft : frameWidth.current * indexRef.current;
  }

  function pageTo(next: number) {
    if (!viewerCanPage(scaleRef.current)) return;
    const clamped = Math.min(photos.length - 1, Math.max(0, next));
    onIndexChange(clamped);
    align(clamped, viewerScrollAnimated(reduceMotion));
  }

  function onViewerEnd(event: NativeSyntheticEvent<NativeScrollEvent>) {
    if (!viewerCanPage(scaleRef.current)) return;
    const next = photoIndexFromScroll(event.nativeEvent.contentOffset.x, frameWidth.current, photos.length);
    if (reduceMotion) align(next, viewerScrollAnimated(true));
    if (next !== indexRef.current) onIndexChange(next);
  }

  const pinch = Gesture.Pinch()
    .onBegin(() => {
      pinchStart.value = scaleShared.value;
    })
    .onUpdate((event) => {
      const next = Math.min(4, Math.max(1, pinchStart.value * event.scale));
      scaleShared.value = next;
      runOnJS(applyScale)(next);
    })
    .onFinalize(() => {
      pinchStart.value = scaleShared.value;
    });

  function close() {
    applyScale(1);
    onClose();
  }

  const paging = viewerCanPage(scale);
  const showSteps = viewerShowsStepButtons(photos.length);
  const pager = (
        <View
          style={styles.viewerFrame}
          onLayout={(event) => {
            const nextWidth = Math.max(1, event.nativeEvent.layout.width);
            const nextHeight = Math.max(1, event.nativeEvent.layout.height);
            frameWidth.current = nextWidth;
            setFrame({ width: nextWidth, height: nextHeight });
            scroller.current?.scrollTo({
              x: nextWidth * indexRef.current,
              animated: false,
            });
          }}
        >
          <ScrollView
            ref={scroller}
            horizontal
            pagingEnabled={!reduceMotion && paging}
            scrollEnabled={paging}
            showsHorizontalScrollIndicator={false}
              onMomentumScrollEnd={onViewerEnd}
              onScrollEndDrag={onViewerEnd}
              onTouchStart={(event) => {
                drag.current = { x: touchPoint(event.nativeEvent).x, scroll: scrollLeft() };
              }}
              onTouchEnd={(event) => {
                if (!viewerCanPage(scaleRef.current)) return;
                const dx = touchPoint(event.nativeEvent).x - drag.current.x;
                const settled = photoIndexFromScroll(scrollLeft(), frameWidth.current, photos.length);
                if (Math.abs(dx) >= 40 && settled === indexRef.current) {
                  pageTo(indexRef.current + (dx < 0 ? 1 : -1));
                  return;
                }
                if (settled !== indexRef.current) {
                  onIndexChange(settled);
                  align(settled, viewerScrollAnimated(reduceMotion));
                }
              }}
              scrollEventThrottle={32}
            style={styles.viewerPager}
          >
            {photos.map((item) => (
              <View key={item.file} style={{ width: frame.width, height: frame.height, overflow: "hidden" }}>
                {paging ? (
                  <PlantImage
                    file={item.file}
                    label={photoAccessLabel(item)}
                    height={frame.height}
                    width={frame.width}
                  />
                ) : (
                  <ScrollView contentContainerStyle={styles.zoomContent} scrollEnabled maximumZoomScale={1}>
                    <View style={{ width: frame.width * scale, height: frame.height * scale }}>
                      <PlantImage
                        file={item.file}
                        label={photoAccessLabel(item)}
                        height={frame.height * scale}
                      />
                    </View>
                  </ScrollView>
                )}
              </View>
            ))}
          </ScrollView>
        </View>
  );

  return (
    <Modal visible={visible} animationType={reduceMotion ? "none" : "slide"} onRequestClose={close}>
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
        {paging ? pager : <GestureDetector gesture={pinch}>{pager}</GestureDetector>}
        <View style={styles.viewerControls}>
          <ZoomButton label="Zoom in" disabled={scale >= 4} onPress={() => applyScale(scale + 0.5)} />
          <ZoomButton label="Zoom out" disabled={scale <= 1.05} onPress={() => applyScale(scale - 0.5)} />
          <ZoomButton label="Fit" disabled={scale <= 1.05} onPress={() => applyScale(1)} />
        </View>
        <View style={[styles.viewerBar, { paddingBottom: Math.max(insets.bottom, theme.space.md) }]}>
          {showSteps ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Previous photo"
              accessibilityState={{ disabled: index === 0 || !paging }}
              disabled={index === 0 || !paging}
              onPress={() => pageTo(indexRef.current - 1)}
              style={styles.viewerStep}
            >
              <AppText kind="button" color={index === 0 || !paging ? theme.colors.sandDeep : theme.colors.onColor}>Previous</AppText>
            </Pressable>
          ) : null}
          <View style={styles.viewerStep}>
            <AppText kind="button" color={theme.colors.onColor} accessibilityLabel={viewerAnnouncement(index, photos.length)}>
              {viewerCounterLabel(index, photos.length)}
            </AppText>
          </View>
          {showSteps ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Next photo"
              accessibilityState={{ disabled: index >= photos.length - 1 || !paging }}
              disabled={index >= photos.length - 1 || !paging}
              onPress={() => pageTo(indexRef.current + 1)}
              style={styles.viewerStep}
            >
              <AppText kind="button" color={index >= photos.length - 1 || !paging ? theme.colors.sandDeep : theme.colors.onColor}>Next</AppText>
            </Pressable>
          ) : null}
          <AppText accessibilityLiveRegion="polite" style={styles.viewerLive}>
            {viewerAnnouncement(index, photos.length)}
          </AppText>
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
    paddingBottom: theme.space.sm,
  },
  viewerPager: {
    flex: 1,
  },
  viewerBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: theme.space.sm,
    backgroundColor: theme.colors.ink,
    paddingHorizontal: theme.space.md,
    paddingTop: theme.space.md,
  },
  viewerStep: {
    minHeight: 56,
    minWidth: 56,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: theme.space.md,
  },
  viewerLive: {
    position: "absolute",
    width: 1,
    height: 1,
    overflow: "hidden",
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
