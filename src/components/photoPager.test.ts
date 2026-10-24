import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import {
  acceptPhotoIndex,
  captionReverts,
  photoIndexFromScroll,
  viewerCaptionFrames,
  VIEWER_CAPTION_HYSTERESIS,
} from "@/components/photoPager";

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
    const pageTo = gallery.slice(gallery.indexOf("function pageTo"), gallery.indexOf("function onViewerEnd"));
    expect(pageTo.indexOf("assignZoom(moved.zoom, motion.zoomAnimated)")).toBeLessThan(pageTo.indexOf("onIndexChange"));
    expect(gallery).toContain("viewerCaptionIndex");
    expect(gallery).toContain("onMomentumScrollBegin={forgetViewerDrag}");
    const viewerTouch = gallery.slice(gallery.lastIndexOf("onTouchEnd={"), gallery.lastIndexOf("scrollEventThrottle"));
    expect(viewerTouch).not.toContain("onIndexChange");
    expect(viewerTouch).not.toContain("photoIndexFromScroll");
  });
});
