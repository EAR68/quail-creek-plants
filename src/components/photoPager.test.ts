import { describe, expect, it } from "vitest";

import { acceptPhotoIndex, photoIndexFromScroll } from "@/components/photoPager";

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
});
