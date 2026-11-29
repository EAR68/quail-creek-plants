export type ClusterTapInput = {
  zoom: number;
  maxZoom: number;
  streetZoom: number;
  closestPx: number;
  farthestPx: number;
  clusterPx: number;
};

export type ClusterTapPlan = { action: "zoom"; zoom: number } | { action: "list" };

/**
 * A cluster tap zooms in while a closer zoom can pull the pins apart.
 * Plants that would still overlap at maximum zoom, or a map already at
 * maximum zoom, open a list instead.
 */
export function clusterTapPlan(input: ClusterTapInput): ClusterTapPlan {
  const zoom = Number(input.zoom);
  const maxZoom = Number(input.maxZoom);
  if (!(zoom < maxZoom - 0.05)) return { action: "list" };
  const closest = Number(input.closestPx);
  const farthest = Number(input.farthestPx);
  const span = Math.pow(2, maxZoom - zoom);
  const splitsAtMax = farthest > 1 && farthest * span >= input.clusterPx;
  if (!splitsAtMax) return { action: "list" };
  const needed =
    closest > 1
      ? zoom + Math.log(input.clusterPx / closest) / Math.LN2 + 0.4
      : input.streetZoom;
  const capped = Math.min(needed, input.streetZoom);
  const target = Math.min(maxZoom, Math.max(zoom + 1, capped));
  if (!(target > zoom + 0.05)) return { action: "list" };
  return { action: "zoom", zoom: target };
}
