import { describe, expect, it } from "vitest";

import { clusterTapPlan } from "@/components/clusterTap";

describe("cluster tap", () => {
  // These cases only decide zoom versus list from pixel distances.
  // They never call MapLibre. A tap also has to await getClusterLeaves
  // and getClusterExpansionZoom, which is covered in the map browser test.
  it("zooms when a closer zoom can separate the pins", () => {
    const plan = clusterTapPlan({
      zoom: 15,
      maxZoom: 19,
      streetZoom: 17,
      closestPx: 40,
      farthestPx: 40,
      clusterPx: 72,
    });
    expect(plan.action).toBe("zoom");
    if (plan.action === "zoom") expect(plan.zoom).toBeGreaterThan(15);
  });

  it("opens a list when the plants would still overlap at maximum zoom", () => {
    const plan = clusterTapPlan({
      zoom: 16,
      maxZoom: 19,
      streetZoom: 17,
      closestPx: 8,
      farthestPx: 8,
      clusterPx: 72,
    });
    expect(plan).toEqual({ action: "list" });
  });

  it("opens a list when the map is already at maximum zoom", () => {
    const plan = clusterTapPlan({
      zoom: 19,
      maxZoom: 19,
      streetZoom: 17,
      closestPx: 80,
      farthestPx: 80,
      clusterPx: 72,
    });
    expect(plan).toEqual({ action: "list" });
  });

  it("zooms a wide group even when its closest pair stays together", () => {
    const plan = clusterTapPlan({
      zoom: 14,
      maxZoom: 19,
      streetZoom: 17,
      closestPx: 4,
      farthestPx: 80,
      clusterPx: 72,
    });
    expect(plan.action).toBe("zoom");
  });
});
