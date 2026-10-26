import { Component, useEffect, useLayoutEffect, useRef, useState, type ComponentRef, type MutableRefObject, type ReactNode } from "react";
import {
  AccessibilityInfo,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  useWindowDimensions,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from "react-native";
import {
  Gesture,
  GestureDetector,
  GestureHandlerRootView,
  ScrollView as GestureScrollView,
  type GestureType,
} from "react-native-gesture-handler";
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { OFFLINE_TEXT_BREAK } from "@/components/mapFallback";
import {
  acceptPhotoIndex,
  photoIndexForPlant,
  photoIndexFromScroll,
  VIEWER_CAPTION_DRAG_FALLBACK_MS,
  viewerCaptionIndex,
  viewerSettledIndex,
} from "@/components/photoPager";
import { readFontScale } from "@/components/fontScale";
import {
  PHOTO_DOUBLE_TAP_MAX_DELAY,
  PHOTO_DOUBLE_TAP_MAX_DISTANCE,
  PHOTO_FITTED_STYLE,
  PHOTO_GESTURE_DEBUG,
  PHOTO_PAN_ACTIVE_OFFSET,
  PHOTO_ZOOM_MAX,
  PHOTO_ZOOM_SPRING,
  doubleTapGestureLine,
  doubleTapPhotoZoom,
  pinchGestureLine,
  finalizePinchTrack,
  focalFromCenter,
  leftoverPanDecision,
  panDeltaAfterLift,
  panPhoto,
  photoFitControlsEnabled,
  pinchGestureBegin,
  pinchGestureStart,
  pinchGestureTouchesDown,
  pinchGestureUpdate,
  pinchPointerDecision,
  type PinchTrack,
  photoGestureDebugHistory,
  photoGestureDebugLine,
  photoPagingLocked,
  photoStepMotion,
  resetPhotoZoom,
  settlePhotoZoom,
  stepPhotoWhileZoomed,
  swipeMayChangePhoto,
  zoomByStep,
  zoomLevelAnnouncement,
  type PhotoZoom,
} from "@/components/photoZoom";
import {
  photoOpenLabel,
  photoPagerLabel,
  photoPagerLayout,
  shouldOpenPhotoOnRelease,
  touchPoint,
  viewerAnnouncement,
  viewerBarLayout,
  viewerCanPage,
  viewerCounterLabel,
  viewerScrollAnimated,
  viewerShowsStepButtons,
  VIEWER_STEP_BORDER,
  VIEWER_STEP_MIN,
  VIEWER_STEP_RADIUS,
  ZOOM_DISABLED_HINT,
  zoomArrangement,
  zoomLabelColor,
} from "@/components/photoViewer";
import { PlantImage } from "@/components/PlantImage";
import { AppButton, AppText } from "@/components/ui";
import type { PlantPhoto } from "@/data/types";
import { theme } from "@/theme/theme";

const PHOTO_HEIGHT = 220;

export function PhotoGallery({
  photos,
  plantName,
  plantId,
}: {
  photos: PlantPhoto[];
  plantName: string;
  plantId: string;
}) {
  const scroller = useRef<ComponentRef<typeof ScrollView>>(null);
  const frameNode = useRef<ComponentRef<typeof View>>(null);
  const frameWidth = useRef(320);
  const [width, setWidth] = useState(320);
  const [index, setIndex] = useState(0);
  const indexRef = useRef(0);
  const lockedIndex = useRef<number | null>(null);
  const [shownPlant, setShownPlant] = useState(plantId);
  const [scrollGeneration, setScrollGeneration] = useState(0);
  const plantChanged = shownPlant !== plantId;
  let displayIndex = photoIndexForPlant(plantChanged, index, photos.length);
  if (plantChanged) {
    setShownPlant(plantId);
    setIndex(0);
    setScrollGeneration((generation) => generation + 1);
    displayIndex = 0;
  } else if (displayIndex !== index) {
    setIndex(displayIndex);
    setScrollGeneration((generation) => generation + 1);
  }
  const [viewerOpen, setViewerOpen] = useState(false);
  const [viewerEpoch, setViewerEpoch] = useState(0);
  const viewerFailed = useRef(false);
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
    const clamped = photoIndexForPlant(false, next, photos.length);
    indexRef.current = clamped;
    setIndex(clamped);
  }

  useLayoutEffect(() => {
    const next = photoIndexForPlant(false, index, photos.length);
    indexRef.current = next;
    lockedIndex.current = null;
    scrollX.current = frameWidth.current * next;
    scroller.current?.scrollTo({ x: frameWidth.current * next, animated: false });
    // index is current on the render that bumps scrollGeneration. Listing it would
    // snap the pager on every Previous and Next and bring the caption flicker back.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scrollGeneration]);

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

  function closeViewer() {
    setViewerOpen(false);
    scroller.current?.scrollTo({
      x: frameWidth.current * indexRef.current,
      animated: false,
    });
  }

  function recoverViewer() {
    viewerFailed.current = true;
    closeViewer();
  }

  function showViewer(itemIndex: number) {
    if (viewerFailed.current) {
      viewerFailed.current = false;
      setViewerEpoch((epoch) => epoch + 1);
    }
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
          key={plantId}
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
              <PlantImage file={item.file} remoteUri={item.remoteUri} label={item.caption} height={PHOTO_HEIGHT} decorative />
            </Pressable>
          ))}
        </ScrollView>
      </View>
      <View style={styles.inset}>
        <PhotoPager
          index={displayIndex}
          count={photos.length}
          onPrevious={() => go(-1)}
          onNext={() => go(1)}
        />
        <AppButton
          label="View full size"
          tone="secondary"
          onPress={() => showViewer(indexRef.current)}
          accessibilityLabel={`View full size photo of ${plantName}`}
        />
      </View>
      <ViewerErrorBoundary key={viewerEpoch} debug={PHOTO_GESTURE_DEBUG} open={viewerOpen} onClose={recoverViewer}>
        <FullSizeViewer
          plantId={plantId}
          plantName={plantName}
          visible={viewerOpen}
          photos={photos}
          index={displayIndex}
          reduceMotion={reduceMotion}
          onIndexChange={onViewerIndex}
          onClose={closeViewer}
        />
      </ViewerErrorBoundary>
    </View>
  );
}

function photoAccessLabel(photo: PlantPhoto) {
  return photo.caption;
}

function PhotoPager({
  index,
  count,
  onPrevious,
  onNext,
}: {
  index: number;
  count: number;
  onPrevious: () => void;
  onNext: () => void;
}) {
  const counterAbove = photoPagerLayout(readFontScale()).counterAbove;
  const counter = (
    <AppText accessibilityLiveRegion="polite" style={styles.photoCount}>
      {photoPagerLabel(index, count)}
    </AppText>
  );
  const previous = <PagerButton label="Previous photo" text="‹ Prev" disabled={index === 0} onPress={onPrevious} />;
  const next = <PagerButton label="Next photo" text="Next ›" disabled={index >= count - 1} onPress={onNext} />;
  if (counterAbove) {
    return (
      <View style={styles.pagerStack}>
        <View style={styles.photoCountLine}>{counter}</View>
        <View style={styles.pager}>
          {previous}
          {next}
        </View>
      </View>
    );
  }
  return (
    <View style={styles.pager}>
      {previous}
      {counter}
      {next}
    </View>
  );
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

/** A render error in the full-size viewer stays on screen when gesture debug is on. */
class ViewerErrorBoundary extends Component<
  { children: ReactNode; debug: boolean; open: boolean; onClose: () => void },
  { error: Error | null }
> {
  state = { error: null as Error | null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error) {
    if (this.props.debug) console.log(error.stack ?? error.message);
    else this.props.onClose();
  }

  render() {
    if (!this.state.error) return this.props.children;
    if (!this.props.debug) return null;
    return (
      <Modal visible={this.props.open} animationType="none" onRequestClose={this.props.onClose}>
        <View style={styles.viewer}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Close full size photo"
            onPress={this.props.onClose}
            style={styles.close}
          >
            <AppText kind="button">✕ Close</AppText>
          </Pressable>
          <View pointerEvents="none" style={styles.gestureDebug}>
            <AppText kind="button" color={theme.colors.onColor}>
              {this.state.error.message}
            </AppText>
          </View>
        </View>
      </Modal>
    );
  }
}

let publishGestureDebug: (line: string) => void = () => {};

function PhotoGestureDebugOverlay() {
  const [text, setText] = useState("gesture log");
  useEffect(() => {
    publishGestureDebug = (line: string) => {
      setText((current) => photoGestureDebugHistory(current, line));
    };
    return () => {
      publishGestureDebug = () => {};
    };
  }, []);
  return (
    <View pointerEvents="none" style={styles.gestureDebug}>
      <AppText kind="button" color={theme.colors.onColor} style={styles.gestureDebugText}>
        {text}
      </AppText>
    </View>
  );
}

function FullSizeViewer({
  plantId,
  plantName,
  visible,
  photos,
  index,
  reduceMotion,
  onIndexChange,
  onClose,
}: {
  plantId: string;
  plantName: string;
  visible: boolean;
  photos: PlantPhoto[];
  index: number;
  reduceMotion: boolean;
  onIndexChange: (index: number) => void;
  onClose: () => void;
}) {
  const insets = useSafeAreaInsets();
  const systemReducedMotion = useReducedMotion();
  const calmMotion = reduceMotion || systemReducedMotion === true;
  const scroller = useRef<ComponentRef<typeof GestureScrollView>>(null);
  const drag = useRef({ x: 0, scroll: 0 });
  const [scale, setScale] = useState(1);
  const [pinching, setPinching] = useState(false);
  const scaleRef = useRef(1);
  const zoomTarget = useRef(resetPhotoZoom());
  const scaleSv = useSharedValue(1);
  const txSv = useSharedValue(0);
  const tySv = useSharedValue(0);
  const originScale = useSharedValue(1);
  const originTx = useSharedValue(0);
  const originTy = useSharedValue(0);
  const originFocalX = useSharedValue(0);
  const originFocalY = useSharedValue(0);
  const savedScale = useSharedValue(1);
  const savedTx = useSharedValue(0);
  const savedTy = useSharedValue(0);
  const panBaseX = useSharedValue(0);
  const panBaseY = useSharedValue(0);
  const lastPointers = useSharedValue(0);
  const panPointers = useSharedValue(0);
  const pinchLive = useSharedValue(false);
  const pinchAnchored = useSharedValue(false);
  const originEventScale = useSharedValue(1);
  const panAnchorX = useSharedValue(0);
  const panAnchorY = useSharedValue(0);
  const panAdopt = useSharedValue(false);
  const tapDirection = useSharedValue<"up" | "down">("up");
  const doubleTapRef = useRef<GestureType | null>(null);
  const panRef = useRef<GestureType | null>(null);
  const viewerSettleGeneration = useRef(0);
  const viewerSettleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const frameW = useSharedValue(320);
  const frameH = useSharedValue(420);
  const pagingLocked = useSharedValue(false);
  const [frame, setFrame] = useState({ width: 320, height: 420 });
  const frameWidth = useRef(320);
  const indexRef = useRef(index);
  const stepScroll = useRef<{ index: number; animated: boolean } | null>(null);
  const [seenPlant, setSeenPlant] = useState(plantId);
  const [seenCount, setSeenCount] = useState(photos.length);
  const [scrollGeneration, setScrollGeneration] = useState(0);
  if (seenPlant !== plantId || seenCount !== photos.length) {
    if (seenPlant !== plantId) setSeenPlant(plantId);
    if (seenCount !== photos.length) setSeenCount(photos.length);
    setScrollGeneration((generation) => generation + 1);
  }
  const buttonPage = useRef<number | null>(null);
  const [seenIndex, setSeenIndex] = useState(index);
  if (index !== seenIndex) {
    setSeenIndex(index);
    setScale(1);
    setPinching(false);
  }

  function syncScale(next: number) {
    scaleRef.current = next;
    pagingLocked.value = photoPagingLocked(next);
    setScale(next);
  }

  function assignZoom(next: { scale: number; translateX: number; translateY: number }, animated: boolean) {
    zoomTarget.current = next;
    if (animated && !calmMotion) {
      scaleSv.value = withSpring(next.scale, PHOTO_ZOOM_SPRING);
      txSv.value = withSpring(next.translateX, PHOTO_ZOOM_SPRING);
      tySv.value = withSpring(next.translateY, PHOTO_ZOOM_SPRING);
    } else {
      scaleSv.value = next.scale;
      txSv.value = next.translateX;
      tySv.value = next.translateY;
    }
    savedScale.value = next.scale;
    savedTx.value = next.translateX;
    savedTy.value = next.translateY;
    syncScale(next.scale);
  }

  function announceZoom(nextScale: number) {
    AccessibilityInfo.announceForAccessibility(zoomLevelAnnouncement(nextScale));
  }

  function warnGesture(line: string) {
    console.warn(line);
  }

  function traceGesture(
    gesture: string,
    state: string,
    pointers: number,
    focalX: number,
    focalY: number,
    nextScale: number,
    translateX: number,
    translateY: number,
    frozen: boolean,
    baseScale?: number,
    baseTranslateX?: number,
    baseTranslateY?: number,
    appliedX?: number,
    appliedY?: number,
    renderedScale?: number,
    renderedX?: number,
    renderedY?: number,
  ) {
    if (!PHOTO_GESTURE_DEBUG) return;
    const line = photoGestureDebugLine({
      gesture,
      state,
      pointers,
      focalX,
      focalY,
      scale: nextScale,
      translateX,
      translateY,
      frozen,
      baseScale,
      baseTranslateX,
      baseTranslateY,
      appliedX,
      appliedY,
      renderedScale,
      renderedX,
      renderedY,
    });
    console.log(line);
    publishGestureDebug(line);
  }

  function tracePan(
    state: string,
    pointers: number,
    baseScale: number,
    baseX: number,
    baseY: number,
    appliedX: number,
    appliedY: number,
    renderedScale: number,
    renderedX: number,
    renderedY: number,
  ) {
    traceGesture(
      "pan",
      state,
      pointers,
      0,
      0,
      baseScale,
      baseX,
      baseY,
      false,
      baseScale,
      baseX,
      baseY,
      appliedX,
      appliedY,
      renderedScale,
      renderedX,
      renderedY,
    );
  }

  function finishZoom(next: PhotoZoom) {
    setPinching(false);
    assignZoom(next, true);
  }

  function finishPinch(live: PhotoZoom) {
    setPinching(false);
    const settled = settlePhotoZoom(live, { width: frame.width, height: frame.height }, calmMotion);
    assignZoom(settled.zoom, settled.animated);
  }

  function zoomBy(delta: number) {
    const next = zoomByStep(zoomTarget.current, delta, { width: frameW.value, height: frameH.value });
    assignZoom(next, true);
    announceZoom(next.scale);
  }

  function fitZoom() {
    const next = resetPhotoZoom();
    assignZoom(next, true);
    announceZoom(next.scale);
  }

  function align(next: number, animated: boolean) {
    scroller.current?.scrollTo({ x: frameWidth.current * next, animated });
  }

  function scrollLeft() {
    const node = scroller.current as unknown as { scrollLeft?: number } | null;
    return typeof node?.scrollLeft === "number" ? node.scrollLeft : frameWidth.current * indexRef.current;
  }

  function cancelViewerDrag() {
    viewerSettleGeneration.current += 1;
    if (viewerSettleTimer.current) {
      clearTimeout(viewerSettleTimer.current);
      viewerSettleTimer.current = null;
    }
  }

  function adoptViewerPage(targetIndex: number) {
    const next = Math.min(photos.length - 1, Math.max(0, targetIndex));
    if (next === indexRef.current) return;
    indexRef.current = next;
    onIndexChange(next);
  }

  function settleViewerOffset(offset: number) {
    const settled = viewerSettledIndex(indexRef.current, offset, frameWidth.current, photos.length, buttonPage.current);
    if (settled.index === indexRef.current) {
      buttonPage.current = settled.buttonTarget;
      return;
    }
    buttonPage.current = settled.buttonTarget;
    if (!settled.publish) return;
    if (calmMotion) align(settled.index, viewerScrollAnimated(true));
    adoptViewerPage(settled.index);
  }

  function pageTo(next: number) {
    const step = next < indexRef.current ? -1 : 1;
    const moved = stepPhotoWhileZoomed(indexRef.current, photos.length, step);
    if (!moved || moved.index !== next) return;
    cancelViewerDrag();
    const motion = photoStepMotion(calmMotion);
    assignZoom(moved.zoom, motion.zoomAnimated);
    buttonPage.current = moved.index;
    stepScroll.current = { index: moved.index, animated: motion.scrollAnimated };
    adoptViewerPage(moved.index);
    align(moved.index, motion.scrollAnimated);
  }

  function onViewerDragEnd(event: NativeSyntheticEvent<NativeScrollEvent>) {
    if (!swipeMayChangePhoto(scaleRef.current)) return;
    const offset = event.nativeEvent.contentOffset.x;
    const generation = viewerSettleGeneration.current + 1;
    viewerSettleGeneration.current = generation;
    if (viewerSettleTimer.current) clearTimeout(viewerSettleTimer.current);
    viewerSettleTimer.current = setTimeout(() => {
      if (viewerSettleGeneration.current !== generation) return;
      viewerSettleTimer.current = null;
      settleViewerOffset(offset);
    }, VIEWER_CAPTION_DRAG_FALLBACK_MS);
  }

  function forgetViewerDrag() {
    cancelViewerDrag();
  }

  function onViewerEnd(event: NativeSyntheticEvent<NativeScrollEvent>) {
    if (!swipeMayChangePhoto(scaleRef.current)) return;
    cancelViewerDrag();
    const next = viewerCaptionIndex(indexRef.current, event.nativeEvent.contentOffset.x, frameWidth.current, photos.length);
    if (next === indexRef.current) {
      if (buttonPage.current === next) buttonPage.current = null;
      return;
    }
    settleViewerOffset(event.nativeEvent.contentOffset.x);
  }

  function readPinchTrack(): PinchTrack {
    "worklet";
    return {
      originScale: originScale.value,
      originTranslateX: originTx.value,
      originTranslateY: originTy.value,
      originFocalX: originFocalX.value,
      originFocalY: originFocalY.value,
      originEventScale: originEventScale.value,
      savedScale: savedScale.value,
      savedTranslateX: savedTx.value,
      savedTranslateY: savedTy.value,
      anchored: pinchAnchored.value,
      lastPointers: lastPointers.value,
    };
  }

  function writePinchTrack(track: PinchTrack) {
    "worklet";
    originScale.value = track.originScale;
    originTx.value = track.originTranslateX;
    originTy.value = track.originTranslateY;
    originFocalX.value = track.originFocalX;
    originFocalY.value = track.originFocalY;
    originEventScale.value = track.originEventScale;
    savedScale.value = track.savedScale;
    savedTx.value = track.savedTranslateX;
    savedTy.value = track.savedTranslateY;
    pinchAnchored.value = track.anchored;
    lastPointers.value = track.lastPointers;
  }

  const photoGesture = (() => {
    const doubleTap = Gesture.Tap()
      .numberOfTaps(2)
      .maxDelay(PHOTO_DOUBLE_TAP_MAX_DELAY)
      .maxDistance(PHOTO_DOUBLE_TAP_MAX_DISTANCE)
      .shouldCancelWhenOutside(false)
      .onTouchesDown((event, manager) => {
        if (event.numberOfTouches > 1) manager.fail();
      })
      // The pager reads this ref after mount. withRef only stores it.
      // eslint-disable-next-line react-hooks/refs
      .withRef(doubleTapRef as MutableRefObject<GestureType | undefined>)
      // eslint-disable-next-line react-hooks/refs -- double-tap runs on the UI thread, then finishZoom updates React.
      .onEnd((event) => {
        const tap = focalFromCenter(event.x, event.y, frameW.value, frameH.value);
        const next = doubleTapPhotoZoom({
          scale: savedScale.value,
          translateX: savedTx.value,
          translateY: savedTy.value,
          tapX: tap.x,
          tapY: tap.y,
          frameWidth: frameW.value,
          frameHeight: frameH.value,
          direction: tapDirection.value,
        });
        tapDirection.value = next.direction;
        if (PHOTO_GESTURE_DEBUG) {
          runOnJS(traceGesture)("tap", "end", event.numberOfPointers, tap.x, tap.y, next.scale, next.translateX, next.translateY, false);
        }
        runOnJS(warnGesture)(doubleTapGestureLine(next.step, next.scale));
        runOnJS(finishZoom)(next);
      });

    const pinch = Gesture.Pinch()
      .manualActivation(true)
      .requireExternalGestureToFail(doubleTap)
      .onTouchesDown((event, manager) => {
        if (pinchGestureTouchesDown(event.numberOfTouches, pinchLive.value)) manager.activate();
      })
      .onTouchesMove((event, manager) => {
        if (pinchGestureTouchesDown(event.numberOfTouches, pinchLive.value)) manager.activate();
      })
      .onTouchesUp((event, manager) => {
        // A lone pointer fails when it lifts. Failing it on the way down would drop
        // the second finger, and an active pinch must keep its frozen sample.
        if (pinchPointerDecision(event.numberOfTouches, pinchLive.value) === "fail") manager.fail();
      })
      .onBegin((event) => {
        pinchGestureBegin(event.focalX, event.focalY, event.numberOfPointers);
      })
      .onStart((event) => {
        writePinchTrack(
          pinchGestureStart(
            { scale: scaleSv.value, translateX: txSv.value, translateY: tySv.value },
            event.focalX,
            event.focalY,
            event.numberOfPointers,
            { width: frameW.value, height: frameH.value },
          ),
        );
        pinchLive.value = true;
        if (PHOTO_GESTURE_DEBUG) {
          runOnJS(traceGesture)("pinch", "begin", event.numberOfPointers, event.focalX, event.focalY, savedScale.value, savedTx.value, savedTy.value, false);
        }
        runOnJS(setPinching)(true);
      })
      // Gesture worklets read shared values on the UI thread. The compiler sees that as a render-time ref read.
      // eslint-disable-next-line react-hooks/refs
      .onUpdate((event) => {
        const focal = focalFromCenter(event.focalX, event.focalY, frameW.value, frameH.value);
        const pointersChanged = event.numberOfPointers !== lastPointers.value;
        const step = pinchGestureUpdate(
          readPinchTrack(),
          { pointers: event.numberOfPointers, eventScale: event.scale, focalX: focal.x, focalY: focal.y },
          { width: frameW.value, height: frameH.value },
        );
        if (!step.writeTrack) {
          lastPointers.value = event.numberOfPointers;
          if (PHOTO_GESTURE_DEBUG && pointersChanged) {
            runOnJS(traceGesture)("pinch", "pointer", event.numberOfPointers, focal.x, focal.y, step.zoom.scale, step.zoom.translateX, step.zoom.translateY, true);
          }
          return;
        }
        writePinchTrack(step.track);
        if (!step.commit) return;
        scaleSv.value = step.zoom.scale;
        txSv.value = step.zoom.translateX;
        tySv.value = step.zoom.translateY;
        const locked = photoPagingLocked(step.zoom.scale);
        if (locked !== pagingLocked.value) {
          pagingLocked.value = locked;
          runOnJS(syncScale)(step.zoom.scale);
        }
      })
      // eslint-disable-next-line react-hooks/refs -- pinch end commits the last two-finger sample, not the lifted pointer.
      .onFinalize(() => {
        const wasPinch = pinchLive.value;
        pinchLive.value = false;
        if (!wasPinch) return;
        const settled = finalizePinchTrack(readPinchTrack());
        scaleSv.value = settled.scale;
        txSv.value = settled.translateX;
        tySv.value = settled.translateY;
        savedScale.value = settled.scale;
        savedTx.value = settled.translateX;
        savedTy.value = settled.translateY;
        if (PHOTO_GESTURE_DEBUG) {
          runOnJS(traceGesture)("pinch", "end", lastPointers.value, 0, 0, settled.scale, settled.translateX, settled.translateY, false);
        }
        runOnJS(warnGesture)(pinchGestureLine(settled.scale));
        runOnJS(finishPinch)(settled);
      });

    const pan = Gesture.Pan()
      .manualActivation(true)
      .activeOffsetX([-PHOTO_PAN_ACTIVE_OFFSET, PHOTO_PAN_ACTIVE_OFFSET])
      .activeOffsetY([-PHOTO_PAN_ACTIVE_OFFSET, PHOTO_PAN_ACTIVE_OFFSET])
      .requireExternalGestureToFail(doubleTap)
      // eslint-disable-next-line react-hooks/refs
      .withRef(panRef as MutableRefObject<GestureType | undefined>)
      .onTouchesDown((event) => {
        const touch = event.allTouches?.[0] ?? event.changedTouches?.[0];
        if (touch) {
          panAnchorX.value = touch.x;
          panAnchorY.value = touch.y;
        }
        panPointers.value = event.numberOfTouches;
      })
      .onTouchesMove((event, manager) => {
        const touch = event.allTouches?.[0] ?? event.changedTouches?.[0];
        const dx = touch ? touch.x - panAnchorX.value : 0;
        const dy = touch ? touch.y - panAnchorY.value : 0;
        const previous = panPointers.value;
        const decision = leftoverPanDecision({
          touches: event.numberOfTouches,
          previousTouches: previous,
          zoomed: photoPagingLocked(scaleSv.value),
          drag: Math.sqrt(dx * dx + dy * dy),
        });
        panPointers.value = event.numberOfTouches;
        if (decision === "activate") {
          if (previous > 1) panAdopt.value = true;
          manager.activate();
          if (PHOTO_GESTURE_DEBUG) {
            runOnJS(tracePan)(
              "activate",
              event.numberOfTouches,
              savedScale.value,
              savedTx.value,
              savedTy.value,
              0,
              0,
              scaleSv.value,
              txSv.value,
              tySv.value,
            );
          }
        }
      })
      .onTouchesUp((event, manager) => {
        const previous = panPointers.value;
        const decision = leftoverPanDecision({
          touches: event.numberOfTouches,
          previousTouches: previous,
          zoomed: photoPagingLocked(scaleSv.value),
          drag: 0,
        });
        panPointers.value = event.numberOfTouches;
        if (decision === "activate") {
          if (previous > 1) panAdopt.value = true;
          manager.activate();
          if (PHOTO_GESTURE_DEBUG) {
            runOnJS(tracePan)(
              "activate",
              event.numberOfTouches,
              savedScale.value,
              savedTx.value,
              savedTy.value,
              0,
              0,
              scaleSv.value,
              txSv.value,
              tySv.value,
            );
          }
        }
      })
      .onStart((event) => {
        originTx.value = savedTx.value;
        originTy.value = savedTy.value;
        panBaseX.value = Number.NaN;
        panBaseY.value = Number.NaN;
        panAdopt.value = true;
        if (PHOTO_GESTURE_DEBUG) {
          runOnJS(tracePan)(
            "rebase",
            event.numberOfPointers,
            savedScale.value,
            originTx.value,
            originTy.value,
            0,
            0,
            scaleSv.value,
            txSv.value,
            tySv.value,
          );
        }
      })
      .onUpdate((event) => {
        if (event.numberOfPointers !== 1) return;
        if (panAdopt.value || Number.isNaN(panBaseX.value)) {
          panAdopt.value = false;
          originTx.value = savedTx.value;
          originTy.value = savedTy.value;
          panBaseX.value = event.translationX;
          panBaseY.value = event.translationY;
        }
        const delta = panDeltaAfterLift(event.translationX, event.translationY, panBaseX.value, panBaseY.value);
        const next = panPhoto({
          startTranslateX: originTx.value,
          startTranslateY: originTy.value,
          translationX: delta.translationX,
          translationY: delta.translationY,
          scale: savedScale.value,
          frameWidth: frameW.value,
          frameHeight: frameH.value,
        });
        // Pan moves the photo. The scale on screen stays the frozen pinch scale.
        savedTx.value = next.translateX;
        savedTy.value = next.translateY;
        txSv.value = next.translateX;
        tySv.value = next.translateY;
        if (PHOTO_GESTURE_DEBUG) {
          runOnJS(tracePan)(
            "move",
            event.numberOfPointers,
            savedScale.value,
            originTx.value,
            originTy.value,
            delta.translationX,
            delta.translationY,
            scaleSv.value,
            txSv.value,
            tySv.value,
          );
        }
      });

    const singleTap = Gesture.Tap().numberOfTaps(1).maxDuration(250);
    const taps = Gesture.Exclusive(doubleTap, singleTap);
    return Gesture.Simultaneous(pinch, pan, taps);
  })();

  useEffect(() => {
    return () => {
      if (viewerSettleTimer.current) clearTimeout(viewerSettleTimer.current);
    };
  }, []);

  useLayoutEffect(() => {
    const next = photoIndexForPlant(false, index, photos.length);
    indexRef.current = next;
    buttonPage.current = null;
    const identity = resetPhotoZoom();
    zoomTarget.current = identity;
    scaleRef.current = identity.scale;
    scaleSv.value = identity.scale;
    txSv.value = identity.translateX;
    tySv.value = identity.translateY;
    pagingLocked.value = photoPagingLocked(identity.scale);
    savedScale.value = identity.scale;
    savedTx.value = identity.translateX;
    savedTy.value = identity.translateY;
    pinchLive.value = false;
    pinchAnchored.value = false;
    originEventScale.value = 1;
    panAdopt.value = false;
    tapDirection.value = "up";
    setScale(identity.scale);
    setPinching(false);
    scroller.current?.scrollTo({ x: frameWidth.current * next, animated: false });
    // Same as the mini pager: only a plant change or an out-of-range clamp may move this.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scrollGeneration]);

  useLayoutEffect(() => {
    indexRef.current = index;
    const identity = resetPhotoZoom();
    zoomTarget.current = identity;
    scaleRef.current = identity.scale;
    scaleSv.value = identity.scale;
    txSv.value = identity.translateX;
    tySv.value = identity.translateY;
    pagingLocked.value = photoPagingLocked(identity.scale);
    savedScale.value = identity.scale;
    savedTx.value = identity.translateX;
    savedTy.value = identity.translateY;
    pinchLive.value = false;
    pinchAnchored.value = false;
    originEventScale.value = 1;
    panAdopt.value = false;
    tapDirection.value = "up";
    setScale(identity.scale);
    setPinching(false);
    const pending = stepScroll.current;
    if (!pending || pending.index !== index) return;
    stepScroll.current = null;
    scroller.current?.scrollTo({ x: frameWidth.current * index, animated: pending.animated });
  }, [index, indexRef, originEventScale, pagingLocked, panAdopt, pinchAnchored, pinchLive, savedScale, savedTx, savedTy, scaleRef, scaleSv, scroller, stepScroll, tapDirection, txSv, tySv]);

  const zoomStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: txSv.value }, { translateY: tySv.value }, { scale: scaleSv.value }],
  }));

  function close() {
    assignZoom(resetPhotoZoom(), false);
    onClose();
  }

  const paging = viewerCanPage(scale);
  const showSteps = viewerShowsStepButtons(photos.length);
  const windowWidth = useWindowDimensions().width;
  const fontScale = readFontScale();
  const barLayout = viewerBarLayout(windowWidth, fontScale);
  const zoomLayout = zoomArrangement(windowWidth, fontScale);
  const counter = (
    <View style={styles.viewerCounter}>
      <AppText kind="button" color={theme.colors.onColor} accessibilityLabel={viewerAnnouncement(index, photos.length)}>
        {viewerCounterLabel(index, photos.length)}
      </AppText>
    </View>
  );
  const pager = (
        <View
          style={styles.viewerFrame}
          onLayout={(event) => {
            const nextWidth = Math.max(1, event.nativeEvent.layout.width);
            const nextHeight = Math.max(1, event.nativeEvent.layout.height);
            frameWidth.current = nextWidth;
            frameW.value = nextWidth;
            frameH.value = nextHeight;
            setFrame({ width: nextWidth, height: nextHeight });
            scroller.current?.scrollTo({
              x: nextWidth * indexRef.current,
              animated: false,
            });
          }}
        >
          <GestureDetector gesture={photoGesture}>
          <GestureScrollView
            key={plantId}
            ref={scroller}
            // The pager's native handler runs with the double tap. Waiting for it
            // held every one-finger swipe until the tap timed out.
            simultaneousHandlers={[doubleTapRef, panRef]}
            disallowInterruption={false}
            horizontal
            pagingEnabled={!calmMotion && paging}
            scrollEnabled={paging && !pinching}
            showsHorizontalScrollIndicator={false}
              onMomentumScrollBegin={forgetViewerDrag}
              onMomentumScrollEnd={onViewerEnd}
              onScrollEndDrag={onViewerDragEnd}
              onTouchStart={(event) => {
                drag.current = { x: touchPoint(event.nativeEvent).x, scroll: scrollLeft() };
              }}
              onTouchEnd={(event) => {
                if (!swipeMayChangePhoto(scaleRef.current)) return;
                const dx = touchPoint(event.nativeEvent).x - drag.current.x;
                const stayed = viewerCaptionIndex(indexRef.current, scrollLeft(), frameWidth.current, photos.length) === indexRef.current;
                if (Math.abs(dx) >= 40 && stayed) pageTo(indexRef.current + (dx < 0 ? 1 : -1));
              }}
              scrollEventThrottle={32}
            style={styles.viewerPager}
            tabIndex={paging ? 0 : undefined}
          >
            {photos.map((item, itemIndex) => (
              <Animated.View
                key={item.file}
                style={[{ width: frame.width, height: frame.height, overflow: "hidden" }, itemIndex === index ? zoomStyle : PHOTO_FITTED_STYLE]}
                tabIndex={paging ? undefined : 0}
              >
                <PlantImage
                  file={item.file}
                  remoteUri={item.remoteUri}
                  label={photoAccessLabel(item)}
                  height={frame.height}
                  width={frame.width}
                />
              </Animated.View>
            ))}
          </GestureScrollView>
          </GestureDetector>
          {PHOTO_GESTURE_DEBUG ? <PhotoGestureDebugOverlay /> : null}
        </View>
  );

  return (
    <Modal
      visible={visible}
      animationType={reduceMotion ? "none" : "slide"}
      onRequestClose={close}
      accessibilityLabel={`Full size photo of ${plantName}`}
    >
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
        {pager}
        <View style={zoomLayout === "row" ? styles.viewerControls : styles.viewerControlsStack}>
          {zoomLayout === "pair" ? (
            <View style={styles.zoomPair}>
              <ZoomButton label="Zoom in" disabled={scale >= PHOTO_ZOOM_MAX} onPress={() => zoomBy(0.5)} />
              <ZoomButton label="Zoom out" disabled={!photoFitControlsEnabled(scale)} onPress={() => zoomBy(-0.5)} />
            </View>
          ) : zoomLayout === "row" ? (
            <>
              <ZoomButton label="Zoom in" disabled={scale >= PHOTO_ZOOM_MAX} onPress={() => zoomBy(0.5)} />
              <ZoomButton label="Zoom out" disabled={!photoFitControlsEnabled(scale)} onPress={() => zoomBy(-0.5)} />
            </>
          ) : (
            <>
              <ZoomButton label="Zoom in" fill={false} disabled={scale >= PHOTO_ZOOM_MAX} onPress={() => zoomBy(0.5)} />
              <ZoomButton label="Zoom out" fill={false} disabled={!photoFitControlsEnabled(scale)} onPress={() => zoomBy(-0.5)} />
            </>
          )}
          <ZoomButton label="Fit" fill={zoomLayout === "row"} disabled={!photoFitControlsEnabled(scale)} onPress={fitZoom} />
        </View>
        <View
          style={[
            styles.viewerBar,
            barLayout.counterAbove ? styles.viewerBarStacked : null,
            { paddingBottom: Math.max(insets.bottom, theme.space.md) },
          ]}
        >
          {barLayout.counterAbove ? counter : null}
          <View style={[styles.viewerSteps, barLayout.stacked ? styles.viewerStepsStacked : null]}>
            {showSteps ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Previous photo"
                accessibilityState={{ disabled: index === 0 }}
                disabled={index === 0}
                onPress={() => pageTo(indexRef.current - 1)}
                style={styles.viewerStep}
              >
                <AppText kind="button" color={index === 0 ? theme.colors.sandDeep : theme.colors.onColor}>Previous</AppText>
              </Pressable>
            ) : null}
            {barLayout.counterAbove ? null : counter}
            {showSteps ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Next photo"
                accessibilityState={{ disabled: index >= photos.length - 1 }}
                disabled={index >= photos.length - 1}
                onPress={() => pageTo(indexRef.current + 1)}
                style={styles.viewerStep}
              >
                <AppText kind="button" color={index >= photos.length - 1 ? theme.colors.sandDeep : theme.colors.onColor}>Next</AppText>
              </Pressable>
            ) : null}
          </View>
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
  fill = true,
}: {
  label: string;
  disabled?: boolean;
  onPress: () => void;
  fill?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
      accessibilityHint={disabled ? ZOOM_DISABLED_HINT : undefined}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.zoomButton,
        fill ? styles.zoomShare : styles.zoomFull,
        disabled ? styles.zoomOff : styles.zoomOn,
        pressed && !disabled && styles.pressed,
      ]}
    >
      <AppText kind="button" color={zoomLabelColor(!!disabled)} style={styles.zoomLabel}>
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
  pagerStack: {
    gap: theme.space.xs,
  },
  photoCountLine: {
    alignItems: "center",
    justifyContent: "center",
  },
  photoCount: {
    textAlign: "center",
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
  viewerControls: {
    flexDirection: "row",
    gap: theme.space.sm,
    paddingHorizontal: 20,
    paddingTop: theme.space.md,
    paddingBottom: theme.space.sm,
  },
  viewerControlsStack: {
    gap: theme.space.sm,
    paddingHorizontal: 20,
    paddingTop: theme.space.md,
    paddingBottom: theme.space.sm,
  },
  zoomPair: {
    flexDirection: "row",
    gap: theme.space.sm,
  },
  viewerPager: {
    flex: 1,
  },
  gestureDebug: {
    position: "absolute",
    top: 8,
    left: 8,
    right: 8,
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 4,
    backgroundColor: theme.colors.ink,
  },
  gestureDebugText: {
    fontSize: 11,
    lineHeight: 14,
  },
  viewerBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: theme.space.sm,
    backgroundColor: theme.colors.ink,
    paddingHorizontal: theme.space.sm,
    paddingTop: theme.space.md,
  },
  viewerBarStacked: {
    flexDirection: "column",
    alignItems: "stretch",
  },
  viewerSteps: {
    flexDirection: "row",
    alignItems: "stretch",
    gap: theme.space.sm,
    flexGrow: 1,
  },
  viewerStepsStacked: {
    flexDirection: "column",
  },
  viewerStep: {
    flexGrow: 1,
    flexBasis: 0,
    minHeight: VIEWER_STEP_MIN,
    minWidth: VIEWER_STEP_MIN,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: theme.space.sm,
    borderWidth: VIEWER_STEP_BORDER,
    borderColor: theme.colors.onColor,
    borderRadius: VIEWER_STEP_RADIUS,
  },
  viewerCounter: {
    minHeight: VIEWER_STEP_MIN,
    minWidth: VIEWER_STEP_MIN,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: theme.space.sm,
  },
  viewerLive: {
    position: "absolute",
    width: 1,
    height: 1,
    overflow: "hidden",
  },
  zoomButton: {
    minHeight: theme.size.minTap,
    paddingHorizontal: 20,
    borderRadius: theme.radius.md,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 2,
  },
  zoomShare: {
    flexGrow: 1,
    flexBasis: 0,
  },
  zoomFull: {
    alignSelf: "stretch",
  },
  zoomLabel: {
    flexShrink: 0,
    textAlign: "center",
    ...OFFLINE_TEXT_BREAK,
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
