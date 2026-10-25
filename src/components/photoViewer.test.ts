import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { theme } from "@/theme/theme";
import {
  PHOTO_TAP_SLOP_DP,
  photoOpenLabel,
  shouldOpenPhotoOnRelease,
  photoPagerLabel,
  photoPagerLayout,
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
  zoomLabelFits,
} from "@/components/photoViewer";

const gallery = readFileSync("src/components/PhotoGallery.tsx", "utf8");

describe("inline photo tap", () => {
  it("names the photo button and opens full size only for a clean tap", () => {
    expect(photoOpenLabel("Orange Jubilee (Orange Bells)", 1, 3)).toBe(
      "Orange Jubilee (Orange Bells) photo 2 of 3, opens full size",
    );
    expect(PHOTO_TAP_SLOP_DP).toBe(10);
    expect(shouldOpenPhotoOnRelease({ dx: 0, dy: 0 })).toBe(true);
    expect(shouldOpenPhotoOnRelease({ dx: 9, dy: 0 })).toBe(true);
    expect(shouldOpenPhotoOnRelease({ dx: 6, dy: 6 })).toBe(true);
    expect(shouldOpenPhotoOnRelease({ dx: 10, dy: 0 })).toBe(false);
    expect(shouldOpenPhotoOnRelease({ dx: 48, dy: 2 })).toBe(false);
    expect(shouldOpenPhotoOnRelease({ dx: 1, dy: 0, scrollDx: 36 })).toBe(false);

    expect(gallery).toContain("photoOpenLabel");
    expect(gallery).toContain("shouldOpenPhotoOnRelease");
    expect(gallery).toMatch(/accessibilityRole="button"[\s\S]{0,180}photoOpenLabel/);
    expect(gallery).toContain('label="View full size"');
  });

  it("P2-02 keeps photo buttons out of a nested widget and names the full-size dialog", () => {
    expect(gallery).not.toContain('accessibilityRole="adjustable"');
    expect(gallery).not.toContain("aria-valuemin");
    expect(gallery).not.toContain("focusable");
    expect(gallery).toContain("accessibilityLabel={`Full size photo of ${plantName}`}");
    expect(gallery).toContain("tabIndex={paging ? 0 : undefined}");
    expect(gallery).toContain("tabIndex={paging ? undefined : 0}");
  });
});

describe("full-size photo paging", () => {
  it("pages one photo at a time and keeps the controls when there is more than one", () => {
    expect(photoPagerLabel(0, 3)).toBe("Photo 1 of 3");
    expect(photoPagerLayout(1).counterAbove).toBe(false);
    expect(photoPagerLayout(1.49).counterAbove).toBe(false);
    expect(photoPagerLayout(1.5).counterAbove).toBe(true);
    expect(photoPagerLayout(2).counterAbove).toBe(true);
    expect(gallery).toContain("photoPagerLabel");
    expect(gallery).toContain("photoPagerLayout");
    expect(gallery).not.toContain("· {index + 1} of {photos.length} ·");
    expect(viewerCounterLabel(1, 3)).toBe("2 of 3");
    expect(viewerAnnouncement(2, 3)).toBe("Photo 3 of 3");
    expect(viewerShowsStepButtons(3)).toBe(true);
    expect(viewerShowsStepButtons(1)).toBe(false);
    expect(viewerScrollAnimated(false)).toBe(true);
    expect(viewerScrollAnimated(true)).toBe(false);
    expect(viewerCanPage(1)).toBe(true);
    expect(viewerCanPage(1.05)).toBe(true);
    expect(viewerCanPage(1.2)).toBe(false);

    expect(gallery).toContain("viewerAnnouncement");
    expect(gallery).toContain("viewerCounterLabel");
    expect(gallery).toContain("viewerShowsStepButtons");
    expect(gallery).toContain("viewerScrollAnimated");
    expect(gallery).toContain("viewerCanPage");
    expect(gallery).toContain('accessibilityLiveRegion="polite"');
    expect(gallery).toContain(">Previous<");
    expect(gallery).toContain(">Next<");
    expect(gallery).toContain("Close full size photo");
    expect(gallery).toContain("backgroundColor: theme.colors.ink");
    expect(gallery).toContain("minHeight: VIEWER_STEP_MIN");
    expect(gallery).toContain("minWidth: VIEWER_STEP_MIN");
    expect(theme.colors.ink).toBe("#1F1A17");
  });

  it("gives Previous and Next equal bordered buttons and lifts the counter at 1.5x", () => {
    expect(VIEWER_STEP_BORDER).toBe(2);
    expect(VIEWER_STEP_RADIUS).toBe(12);
    expect(VIEWER_STEP_MIN).toBe(56);
    expect(viewerBarLayout(390, 1).counterAbove).toBe(false);
    expect(viewerBarLayout(390, 1).stacked).toBe(false);
    const large = viewerBarLayout(390, 1.5);
    const huge = viewerBarLayout(390, 2);
    expect(large.counterAbove).toBe(true);
    expect(huge.counterAbove).toBe(true);
    expect(large.stacked).toBe(false);
    expect(huge.stacked).toBe(false);
    expect(large.buttonWidth).toBeGreaterThanOrEqual(large.labelWidth);
    expect(huge.buttonWidth).toBeGreaterThanOrEqual(huge.labelWidth);
    expect(large.buttonWidth).toBe(huge.buttonWidth);

    expect(gallery).toContain("viewerBarLayout");
    expect(gallery).toContain("borderColor: theme.colors.onColor");
    expect(gallery).toContain("borderWidth: VIEWER_STEP_BORDER");
    expect(gallery).toContain("borderRadius: VIEWER_STEP_RADIUS");
    expect(gallery).toContain("minHeight: VIEWER_STEP_MIN");
    expect(gallery).toContain("flexGrow: 1");
    expect(gallery).toContain("flexBasis: 0");
  });

  it("pairs Zoom in and Zoom out at 1.5x and stacks them when a word would not fit", () => {
    expect(zoomArrangement(390, 1)).toBe("row");
    expect(zoomArrangement(390, 1.5)).toBe("pair");
    expect(zoomArrangement(390, 2)).toBe("stack");
    expect(zoomArrangement(1200, 2)).toBe("pair");
    for (const scale of [1, 1.5, 2]) {
      expect(zoomLabelFits(390, scale, "Zoom in")).toBe(true);
      expect(zoomLabelFits(390, scale, "Zoom out")).toBe(true);
      expect(zoomLabelFits(390, scale, "Fit")).toBe(true);
    }
    expect(gallery).toContain("zoomArrangement");
    expect(gallery).toContain("OFFLINE_TEXT_BREAK");
  });

  it("marks a disabled zoom button unavailable and draws its label at 60% ink", () => {
    expect(ZOOM_DISABLED_HINT).toBe("Not available");
    expect(zoomLabelColor(true)).toBe("rgba(31, 26, 23, 0.6)");
    expect(zoomLabelColor(false)).toBe(theme.colors.saguaro);
    expect(gallery).toContain("ZOOM_DISABLED_HINT");
    expect(gallery).toContain("zoomLabelColor");
    expect(gallery).toContain("accessibilityHint={disabled ? ZOOM_DISABLED_HINT : undefined}");
    expect(gallery).toContain("accessibilityState={{ disabled: !!disabled }}");
  });
});
