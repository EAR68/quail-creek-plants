import { useCallback, useRef } from "react";
import { useFocusEffect } from "expo-router";
import { Platform, type LayoutChangeEvent, type ScrollView } from "react-native";
import { useReducedMotion } from "react-native-reanimated";

import { plantReturnScroll, queuePlantReturn, takeReturnPlant } from "@/data/plantSwipe";

function nearestScroller(node: HTMLElement): HTMLElement | null {
  let parent = node.parentElement;
  while (parent) {
    const overflow = getComputedStyle(parent).overflowY;
    if (/(auto|scroll|overlay)/.test(overflow) && parent.scrollHeight > parent.clientHeight + 1) return parent;
    parent = parent.parentElement;
  }
  return null;
}

/**
 * Web layout events report y as 0 inside a flex column, so the row is measured
 * from the scroller that actually moves.
 */
function scrollPlantRow(id: string): boolean {
  if (typeof document === "undefined") return false;
  const marker = `plant-row-${id}`;
  let applied = false;
  for (const node of document.querySelectorAll("[data-testid]")) {
    if (!(node instanceof HTMLElement) || node.getAttribute("data-testid") !== marker) continue;
    const box = node.getBoundingClientRect();
    if (box.width === 0 && box.height === 0) continue;
    const scroller = nearestScroller(node);
    if (!scroller) {
      applied = true;
      continue;
    }
    const top = box.top - scroller.getBoundingClientRect().top + scroller.scrollTop;
    scroller.scrollTop = Math.max(0, top - 8);
    applied = true;
  }
  return applied;
}

export function usePlantListReturn() {
  const scrollRef = useRef<ScrollView>(null);
  const listTop = useRef<number | null>(null);
  const rowY = useRef<Record<string, number>>({});
  const pending = useRef<string | null>(null);
  const reduceMotion = useReducedMotion();

  const placeReturn = useCallback(function placeReturn() {
    const id = pending.current;
    if (Platform.OS === "web") {
      if (!id) return;
      if (scrollPlantRow(id)) pending.current = null;
      return;
    }
    if (listTop.current === null) return;
    const step = plantReturnScroll(pending.current, listTop.current, rowY.current);
    if (step.y === null) {
      pending.current = step.id;
      return;
    }
    const scroller = scrollRef.current;
    if (!scroller || typeof scroller.scrollTo !== "function") return;
    scroller.scrollTo({ y: step.y, animated: reduceMotion !== true });
    pending.current = null;
  }, [reduceMotion]);

  useFocusEffect(
    useCallback(() => {
      pending.current = queuePlantReturn(pending.current, takeReturnPlant());
      placeReturn();
    }, [placeReturn]),
  );

  function onListLayout(event: LayoutChangeEvent) {
    listTop.current = event.nativeEvent.layout.y;
    placeReturn();
  }

  function onRowLayout(id: string) {
    return (event: LayoutChangeEvent) => {
      rowY.current[id] = event.nativeEvent.layout.y;
      placeReturn();
    };
  }

  return { scrollRef, onListLayout, onRowLayout };
}
