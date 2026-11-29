import { useWindowDimensions } from "react-native";

import { readFontScale } from "@/components/fontScale";
import { homeListCardTier, listCardTier, tabBarLayout, type ListCardTier, type TabBarLayout } from "@/components/largeType";
import { theme } from "@/theme/theme";

/** Recomputes when the window or the phone text size changes. One tier for every visible card. */
export function useListCardTier(
  titles: readonly string[],
  options?: { cardWidth?: number; thumb?: number },
): ListCardTier {
  const { width } = useWindowDimensions();
  const fontScale = readFontScale();
  if (options?.cardWidth !== undefined) {
    return listCardTier(options.cardWidth, fontScale, titles, options.thumb ?? theme.size.listThumb);
  }
  return homeListCardTier(width, fontScale, titles);
}

export function useTabBarLayout(labels: readonly string[]): TabBarLayout {
  const { width } = useWindowDimensions();
  return tabBarLayout(width, readFontScale(), labels);
}

export function mapListCardWidth(windowWidth: number): number {
  return Math.max(0, windowWidth - theme.space.md * 2);
}
