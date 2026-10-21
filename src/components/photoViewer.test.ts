import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { theme } from "@/theme/theme";
import {
  PHOTO_TAP_SLOP_DP,
  photoOpenLabel,
  shouldOpenPhotoOnRelease,
  viewerAnnouncement,
  viewerCanPage,
  viewerCounterLabel,
  viewerScrollAnimated,
  viewerShowsStepButtons,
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
});

describe("full-size photo paging", () => {
  it("pages one photo at a time and keeps the controls when there is more than one", () => {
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
    expect(gallery).toContain("minHeight: 56");
    expect(gallery).toContain("minWidth: 56");
    expect(theme.colors.ink).toBe("#1F1A17");
  });
});
