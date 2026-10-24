import { useCallback, useRef } from "react";
import { useFocusEffect } from "expo-router";
import { useReducedMotion } from "react-native-reanimated";
import type { LayoutChangeEvent } from "react-native";
import type { ScrollView } from "react-native-gesture-handler";

import { plantReturnOffset, takeReturnPlant } from "@/data/plantSwipe";

export function usePlantListReturn() {
  const scrollRef = useRef<ScrollView>(null);
  const listTop = useRef(0);
  const rowY = useRef<Record<string, number>>({});
  const reduceMotion = useReducedMotion();

  useFocusEffect(
    useCallback(() => {
      const id = takeReturnPlant();
      if (!id) return;
      const y = plantReturnOffset(listTop.current, rowY.current[id]);
      if (y === null) return;
      scrollRef.current?.scrollTo({ y, animated: reduceMotion !== true });
    }, [reduceMotion]),
  );

  function onListLayout(event: LayoutChangeEvent) {
    listTop.current = event.nativeEvent.layout.y;
  }

  function onRowLayout(id: string) {
    return (event: LayoutChangeEvent) => {
      rowY.current[id] = event.nativeEvent.layout.y;
    };
  }

  return { scrollRef, onListLayout, onRowLayout };
}
