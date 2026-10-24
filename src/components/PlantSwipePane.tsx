import { useEffect } from "react";
import { View, type StyleProp, type ViewStyle } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, { runOnJS, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from "react-native-reanimated";

import {
  plantEdgeOffset,
  plantSwipeDecision,
  plantSwipeLock,
  type PlantSwipeAxis,
  type PlantSwipeMove,
} from "@/data/plantSwipe";

export function PlantSwipePane({
  enabled,
  atFirst,
  atLast,
  onSwipe,
  children,
  style,
}: {
  enabled: boolean;
  atFirst: boolean;
  atLast: boolean;
  onSwipe: (move: PlantSwipeMove) => void;
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const reduceMotion = useReducedMotion();
  const calm = useSharedValue(reduceMotion ? 1 : 0);
  const translateX = useSharedValue(0);
  const anchorX = useSharedValue(0);
  const anchorY = useSharedValue(0);
  const lock = useSharedValue<PlantSwipeAxis>("undecided");
  const first = useSharedValue(atFirst);
  const last = useSharedValue(atLast);

  useEffect(() => {
    calm.value = reduceMotion ? 1 : 0;
    first.value = atFirst;
    last.value = atLast;
  }, [atFirst, atLast, calm, first, last, reduceMotion]);

  function reportSwipe(move: PlantSwipeMove) {
    onSwipe(move);
  }

  const gesture = Gesture.Pan()
    .manualActivation(true)
    .maxPointers(1)
    .enabled(enabled)
    .onTouchesDown((event) => {
      const touch = event.allTouches[0];
      if (!touch) return;
      anchorX.value = touch.x;
      anchorY.value = touch.y;
      lock.value = "undecided";
    })
    .onTouchesMove((event, manager) => {
      const touch = event.allTouches[0];
      if (!touch) return;
      const dx = touch.x - anchorX.value;
      const dy = touch.y - anchorY.value;
      const next = plantSwipeLock(dx, dy, lock.value);
      lock.value = next;
      if (next === "vertical") manager.fail();
      if (next === "horizontal") manager.activate();
    })
    .onUpdate((event) => {
      const raw = plantEdgeOffset(event.translationX, first.value, last.value);
      translateX.value = calm.value === 1 ? 0 : raw;
    })
    .onEnd((event) => {
      const move = plantSwipeDecision({
        lock: lock.value,
        dx: event.translationX,
        dy: event.translationY,
        velocityX: event.velocityX,
      });
      translateX.value = calm.value === 1 ? 0 : withTiming(0, { duration: 220 });
      runOnJS(reportSwipe)(move);
    });

  const animated = useAnimatedStyle(() => ({
    transform: [{ translateX: translateX.value }],
  }));

  if (!enabled) return <View style={style}>{children}</View>;

  return (
    <GestureDetector gesture={gesture}>
      <Animated.View style={[style, animated]}>{children}</Animated.View>
    </GestureDetector>
  );
}
