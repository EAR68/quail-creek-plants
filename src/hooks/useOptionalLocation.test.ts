import { createElement } from "react";
import { act, create } from "react-test-renderer";
import { afterEach, describe, expect, it, vi } from "vitest";

import { useOptionalLocation } from "@/hooks/useOptionalLocation";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock("expo-location", () => ({
  Accuracy: { Balanced: 3 },
  getForegroundPermissionsAsync: vi.fn(() => new Promise(() => undefined)),
  requestForegroundPermissionsAsync: vi.fn(() => new Promise(() => undefined)),
  getLastKnownPositionAsync: vi.fn(() => new Promise(() => undefined)),
  getCurrentPositionAsync: vi.fn(() => new Promise(() => undefined)),
}));

function ProbeView(_props: { ready: boolean; origin: unknown }) {
  return null;
}

function Probe() {
  const location = useOptionalLocation();
  return createElement(ProbeView, {
    ready: location.listReady,
    origin: location.listOrigin,
  });
}

describe("home location wait", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("shows the list when the permission check never finishes", async () => {
    vi.useFakeTimers();
    let renderer: ReturnType<typeof create> | null = null;
    await act(async () => {
      renderer = create(createElement(Probe));
    });
    expect(renderer!.root.findByType(ProbeView).props.ready).toBe(false);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(3000);
    });

    const probe = renderer!.root.findByType(ProbeView).props;
    expect(probe.ready).toBe(true);
    expect(probe.origin).toBeNull();
  });
});
