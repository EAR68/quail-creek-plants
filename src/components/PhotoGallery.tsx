import { useRef, useState } from "react";
import {
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ScrollViewInstance,
} from "react-native";
import { GestureDetector, usePinchGesture } from "react-native-gesture-handler";

import { PlantImage, isPlaceholderPhoto } from "@/components/PlantImage";
import { AppText } from "@/components/ui";
import type { PlantPhoto } from "@/data/types";
import { colors } from "@/theme/colors";

export function PhotoGallery({
  photos,
  plantName,
}: {
  photos: PlantPhoto[];
  plantName: string;
}) {
  const scroller = useRef<ScrollViewInstance>(null);
  const frameWidth = useRef(320);
  const [width, setWidth] = useState(320);
  const [index, setIndex] = useState(0);
  const [scale, setScale] = useState(1);
  const scaleRef = useRef(1);
  const pinchStart = useRef(1);
  const indexRef = useRef(0);

  const pinch = usePinchGesture({
    runOnJS: true,
    onBegin: () => {
      pinchStart.current = scaleRef.current;
    },
    onUpdate: (event) => {
      applyScale(pinchStart.current * event.scale);
    },
    onFinalize: () => {
      pinchStart.current = scaleRef.current;
    },
  });

  function applyScale(next: number) {
    const clamped = Math.min(4, Math.max(1, next));
    scaleRef.current = clamped;
    setScale(clamped);
  }

  function rememberIndex(next: number) {
    const clamped = Math.min(photos.length - 1, Math.max(0, next));
    indexRef.current = clamped;
    setIndex(clamped);
  }

  function go(delta: number) {
    const next = Math.min(photos.length - 1, Math.max(0, indexRef.current + delta));
    applyScale(1);
    pinchStart.current = 1;
    rememberIndex(next);
    scroller.current?.scrollTo({ x: frameWidth.current * next, animated: true });
  }

  function onScroll(event: NativeSyntheticEvent<NativeScrollEvent>) {
    if (frameWidth.current <= 0) return;
    const next = Math.round(event.nativeEvent.contentOffset.x / frameWidth.current);
    if (next !== indexRef.current) {
      applyScale(1);
      pinchStart.current = 1;
      rememberIndex(next);
    }
  }

  if (photos.length === 0) {
    return (
      <View style={styles.empty}>
        <AppText>No photo yet.</AppText>
      </View>
    );
  }

  const photo = photos[index] ?? photos[0];
  const placeholder = isPlaceholderPhoto(photo.file);
  const position = `Photo ${index + 1} of ${photos.length}`;
  const zoomLabel = scale <= 1.05 ? "Photo fits the frame" : "Zoomed in";

  return (
    <View style={styles.wrap}>
      <AppText accessibilityLiveRegion="polite">
        {position}. {photo.caption}. {zoomLabel}.
        {placeholder ? " This picture is a placeholder, not the real photo." : ""}
      </AppText>
      <GestureDetector gesture={pinch}>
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
            scrollEnabled={scale <= 1.05}
            showsHorizontalScrollIndicator={false}
            onScroll={onScroll}
            scrollEventThrottle={32}
            accessibilityRole="adjustable"
            accessibilityLabel={`${plantName} photos`}
            accessibilityHint="Swipe sideways for another photo, or use the Previous and Next buttons."
          >
            {photos.map((item) => {
              const itemPlaceholder = isPlaceholderPhoto(item.file);
              const label = `${itemPlaceholder ? "Placeholder picture" : "Photo"} of ${plantName}, ${item.caption}`;
              return (
                <View key={item.file} style={{ width, height: 280 }}>
                  <ScrollView
                    contentContainerStyle={styles.zoomContent}
                    scrollEnabled={scale > 1.05}
                    maximumZoomScale={1}
                  >
                    <View style={{ width: width * scale, height: 280 * scale }}>
                      <PlantImage file={item.file} label={label} height={280 * scale} />
                    </View>
                  </ScrollView>
                </View>
              );
            })}
          </ScrollView>
        </View>
      </GestureDetector>
      <AppText>Swipe sideways, or use the buttons. Pinch with two fingers to zoom, or use Zoom in.</AppText>
      <View style={styles.controls}>
        <Control label="Previous photo" short="Previous" disabled={index === 0} onPress={() => go(-1)} />
        <Control label="Next photo" short="Next" disabled={index >= photos.length - 1} onPress={() => go(1)} />
        <Control label="Zoom in" short="Zoom in" disabled={scale >= 4} onPress={() => applyScale(scaleRef.current + 0.5)} />
        <Control label="Zoom out" short="Zoom out" disabled={scale <= 1.05} onPress={() => applyScale(scaleRef.current - 0.5)} />
        <Control
          label="Fit the photo to the frame"
          short="Fit"
          disabled={scale <= 1.05}
          onPress={() => {
            pinchStart.current = 1;
            applyScale(1);
          }}
        />
      </View>
    </View>
  );
}

function Control({
  label,
  short,
  disabled,
  onPress,
}: {
  label: string;
  short: string;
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
        styles.control,
        disabled ? styles.controlOff : styles.controlOn,
        pressed && !disabled && styles.controlPressed,
      ]}
    >
      <AppText kind="button" color={disabled ? colors.ink : colors.white} style={styles.controlText}>
        {short}
      </AppText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrap: {
    gap: 12,
  },
  empty: {
    minHeight: 120,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.sandDeep,
    borderRadius: 16,
  },
  frame: {
    height: 280,
    borderRadius: 16,
    overflow: "hidden",
    backgroundColor: colors.sandDeep,
    borderWidth: 2,
    borderColor: colors.ink,
  },
  zoomContent: {
    alignItems: "center",
    justifyContent: "center",
  },
  controls: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  control: {
    minHeight: 52,
    minWidth: 132,
    flexGrow: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 3,
  },
  controlOn: {
    backgroundColor: colors.sage,
    borderColor: colors.sage,
  },
  controlOff: {
    backgroundColor: colors.sandDeep,
    borderColor: colors.sage,
  },
  controlPressed: {
    opacity: 0.88,
  },
  controlText: {
    textAlign: "center",
  },
});
