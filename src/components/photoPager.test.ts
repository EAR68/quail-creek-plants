import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import {
  acceptPhotoIndex,
  captionReverts,
  photoIndexForPlant,
  photoIndexFromScroll,
  viewerCaptionFrames,
  viewerSettledIndex,
  VIEWER_CAPTION_HYSTERESIS,
} from "@/components/photoPager";
import { photoPagerLabel, viewerCounterLabel } from "@/components/photoViewer";

describe("photo counter", () => {
  it("changes once when the next photo is chosen", () => {
    const locked = 1;
    const afterPress = acceptPhotoIndex(0, locked, locked);
    const staleScroll = acceptPhotoIndex(afterPress, 0, locked);
    const landed = acceptPhotoIndex(staleScroll, photoIndexFromScroll(320, 320, 7), locked);
    expect(afterPress).toBe(1);
    expect(staleScroll).toBe(1);
    expect(landed).toBe(1);
  });

  it("does not let the full-size caption revert while a swipe settles", () => {
    const width = 360;
    const count = 4;
    // f831053: drag-end rounds past the midpoint, touch-end rounds back, momentum lands on the new page.
    const competing = [
      { source: "drag-end" as const, offset: 200 },
      { source: "touch-end" as const, offset: 160 },
      { source: "momentum-end" as const, offset: width },
    ];
    const flickered = viewerCaptionFrames(competing, width, count, "f831053");
    expect(flickered).toEqual([0, 1, 0, 1]);
    expect(captionReverts(flickered)).toBe(true);

    const settled = viewerCaptionFrames(competing, width, count);
    expect(captionReverts(settled)).toBe(false);
    expect(settled).toEqual([0, 1]);

    const bounce = [
      { source: "momentum-end" as const, offset: (0.5 + VIEWER_CAPTION_HYSTERESIS / 2) * width },
      { source: "momentum-end" as const, offset: (0.5 - VIEWER_CAPTION_HYSTERESIS / 2) * width },
      { source: "momentum-end" as const, offset: width },
    ];
    const bounced = viewerCaptionFrames(bounce, width, count, "f831053");
    expect(captionReverts(bounced)).toBe(true);
    expect(captionReverts(viewerCaptionFrames(bounce, width, count))).toBe(false);
    expect(viewerCaptionFrames(bounce, width, count)).toEqual([0, 1]);
  });

  it("keeps Previous and Next on the same index the zoom reset uses", () => {
    const width = 360;
    const stepped = viewerCaptionFrames(
      [
        { source: "step", offset: 0, index: 1 },
        { source: "drag-end", offset: 30 },
        { source: "touch-end", offset: 30 },
        { source: "momentum-end", offset: width },
      ],
      width,
      4,
    );
    expect(stepped).toEqual([0, 1]);
    expect(captionReverts(stepped)).toBe(false);
    expect(viewerCaptionFrames([{ source: "step", offset: 0, index: 2 }], width, 4)).toEqual([0, 2]);

    const gallery = readFileSync("src/components/PhotoGallery.tsx", "utf8");
    const pageTo = gallery.slice(gallery.indexOf("function pageTo"), gallery.indexOf("function onViewerDragEnd"));
    const adopt = gallery.slice(gallery.indexOf("function adoptViewerPage"), gallery.indexOf("function settleViewerOffset"));
    const viewerEnd = gallery.slice(gallery.indexOf("function onViewerEnd"), gallery.indexOf("function readPinchTrack"));
    expect(pageTo.indexOf("assignZoom(moved.zoom, motion.zoomAnimated)")).toBeLessThan(pageTo.indexOf("adoptViewerPage(moved.index)"));
    expect(pageTo).toContain("buttonPage.current = moved.index");
    expect(adopt).toContain("if (next === indexRef.current) return");
    expect(adopt).toContain("onIndexChange(next)");
    expect(viewerEnd).toContain("if (next === indexRef.current)");
    expect(gallery).toContain("viewerCaptionIndex");
    expect(gallery).toContain("viewerSettledIndex");
    expect(gallery).toContain("onMomentumScrollBegin={forgetViewerDrag}");
    const viewerTouch = gallery.slice(gallery.lastIndexOf("onTouchEnd={"), gallery.lastIndexOf("scrollEventThrottle"));
    expect(viewerTouch).not.toContain("onIndexChange");
    expect(viewerTouch).not.toContain("photoIndexFromScroll");
  });

  it("does not flicker the full-size caption when Previous or Next scrolls", () => {
    const width = 360;
    const count = 4;
    let current = 0;
    let buttonTarget: number | null = null;
    const frames = [current];
    const button = (index: number) => {
      buttonTarget = index;
      if (index === current) return;
      current = index;
      frames.push(current);
    };
    const scrollEnd = (offset: number) => {
      const settled = viewerSettledIndex(current, offset, width, count, buttonTarget);
      buttonTarget = settled.buttonTarget;
      if (!settled.publish) return;
      current = settled.index;
      frames.push(current);
    };

    button(1);
    // The programmatic scroll is still on the old page, then it lands.
    scrollEnd(0);
    scrollEnd(width);
    expect(frames).toEqual([0, 1]);
    expect(captionReverts(frames)).toBe(false);

    const samePage = viewerSettledIndex(1, width, width, count, 1);
    expect(samePage.publish).toBe(false);
    expect(samePage.index).toBe(1);

    const swipe = viewerSettledIndex(0, width, width, count, null);
    expect(swipe).toEqual({ index: 1, buttonTarget: null, publish: true });
  });

  it("resets to photo 1 when the carried index is past the new plant, without a caption flicker", () => {
    const carried = 8;
    const nextCount = 3;
    expect(carried).toBeGreaterThanOrEqual(nextCount);
    const index = photoIndexForPlant(true, carried, nextCount);
    const frames = [viewerCounterLabel(index, nextCount)];
    expect(index).toBe(0);
    expect(frames).toEqual(["1 of 3"]);
    expect(photoPagerLabel(index, nextCount)).toBe("Photo 1 of 3");
    expect(captionReverts([index])).toBe(false);
    expect(photoIndexForPlant(false, carried, nextCount)).toBe(nextCount - 1);
    expect(viewerCounterLabel(photoIndexForPlant(false, carried, nextCount), nextCount)).toBe("3 of 3");
  });
});
