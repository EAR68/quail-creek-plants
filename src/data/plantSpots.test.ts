import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { buildMapHtml } from "@/components/mapHtml";
import { adaptPlant } from "@/data/adaptPlant";
import {
  CLUBHOUSE,
  foundInLine,
  locationRequestAllowed,
  nearestSpotPlan,
  parseSpotParam,
  pinForSpot,
  plantSpotState,
  seeAllBanner,
  seeAllPinPaint,
  seeAllTopPadding,
  spotAccessLabel,
  spotActionsAreSticky,
  spotBounds,
  spotMapParams,
  visibleSpots,
} from "@/data/plantSpots";
import { theme } from "@/theme/theme";

const far = { latitude: 32.5, longitude: -110.94 };
const nearDevice = { latitude: 31.9, longitude: -110.95 };
const nearClubhouse = { latitude: 31.8927, longitude: -110.9417 };
const device = { latitude: 31.9001, longitude: -110.9501 };
const spots = [far, nearDevice, nearClubhouse];

describe("multi-location spots", () => {
  it("returns to the pin that opened the plant, not the first spot logged", () => {
    const pins = spots.map((spot, index) => ({ id: "ocotillo", number: index + 1, ...spot }));
    const state = plantSpotState({
      spots,
      openedSpot: 2,
      permission: "granted",
      known: true,
      device,
      fontScale: 1,
      windowHeight: 844,
    });
    expect(state.found).toBe("Found in 3 spots around Quail Creek");
    expect(state.actions.map((action) => action.label)).toEqual(["Back to this spot", "See where (3 spots)"]);
    expect(state.actions[0]?.spot).toBe(2);
    expect(pinForSpot(pins, "ocotillo", state.actions[0]?.spot ?? null)).toMatchObject(nearDevice);
    expect(pinForSpot(pins, "ocotillo", 2)).not.toMatchObject(far);
    expect(state.note).toBeNull();
    expect(state.showUseMyLocation).toBe(false);
    expect(state.requestOnMount).toBe(false);
    expect(spotMapParams("ocotillo", state.actions[0]!)).toEqual({ plant: "ocotillo", spot: "2" });
    expect(parseSpotParam("2")).toBe(2);
  });

  it("uses the phone only when location is already granted", () => {
    const granted = nearestSpotPlan({ spots, permission: "granted", known: true, device, fixAgeMs: 0 });
    expect(granted.origin).toBe("device");
    expect(granted.spot).toBe(2);
    expect(granted.note).toBeNull();
    expect(granted.showUseMyLocation).toBe(false);
    expect(granted.requestOnMount).toBe(false);

    const state = plantSpotState({
      spots,
      openedSpot: null,
      permission: "granted",
      known: true,
      device,
      fontScale: 1,
      windowHeight: 844,
    });
    expect(state.actions[0]).toMatchObject({ kind: "all", label: "See where (3 spots)" });
    expect(spotMapParams("ocotillo", state.actions[0]!)).toEqual({ plant: "ocotillo", spots: "all" });
    expect(state.note).toBeNull();
    expect(state.showUseMyLocation).toBe(false);
  });

  it("falls back to the clubhouse when permission is still undecided, and asks only if the link is tapped", () => {
    const undecided = nearestSpotPlan({ spots, permission: "undetermined", known: true, device });
    expect(undecided.origin).toBe("stored");
    expect(undecided.spot).toBe(1);
    expect(undecided.note).toBeNull();
    expect(undecided.showUseMyLocation).toBe(true);
    expect(undecided.requestOnMount).toBe(false);
    expect(locationRequestAllowed("mount")).toBe(false);
    expect(locationRequestAllowed("focus")).toBe(false);
    expect(locationRequestAllowed("press")).toBe(true);

    const beforeRead = nearestSpotPlan({ spots, permission: "undetermined", known: false, device });
    expect(beforeRead.showUseMyLocation).toBe(false);
    expect(beforeRead.requestOnMount).toBe(false);

    const hook = readFileSync("src/hooks/useOptionalLocation.ts", "utf8");
    const showMe = hook.indexOf("async function showMe");
    expect(showMe).toBeGreaterThan(0);
    expect(hook.slice(0, showMe)).not.toContain("requestForegroundPermissionsAsync");
    expect(hook.slice(showMe)).toContain("requestForegroundPermissionsAsync");
    const page = readFileSync("src/app/plant/[id].tsx", "utf8");
    expect(page).not.toContain("requestForegroundPermissionsAsync");
  });

  it("hides Use my location when permission was permanently denied", () => {
    const denied = nearestSpotPlan({
      spots,
      permission: "permanently-denied",
      known: true,
      device,
    });
    expect(denied.origin).toBe("stored");
    expect(denied.spot).toBe(1);
    expect(denied.note).toBeNull();
    const stale = nearestSpotPlan({
      spots,
      permission: "granted",
      known: true,
      device,
      fixAgeMs: 5 * 60 * 1000,
    });
    expect(stale.origin).toBe("stored");
    expect(stale.spot).toBe(1);
    expect(denied.showUseMyLocation).toBe(false);
    expect(denied.requestOnMount).toBe(false);
    expect(CLUBHOUSE.latitude).toBeCloseTo(31.892692, 5);
  });

  it("gives a single public spot one See where button", () => {
    const state = plantSpotState({
      spots: [nearDevice],
      openedSpot: 1,
      permission: "undetermined",
      known: true,
      device: null,
      fontScale: 1,
      windowHeight: 844,
    });
    expect(state.found).toBe(foundInLine(1));
    expect(state.actions).toEqual([{ kind: "where", label: "See where", spot: 1 }]);
    expect(state.note).toBeNull();
    expect(state.showUseMyLocation).toBe(false);
    expect(spotMapParams("lantana", state.actions[0]!)).toEqual({ plant: "lantana", spot: "1" });
  });

  it("drops pending spots and private fields", () => {
    const shown = visibleSpots([
      { latitude: 1, longitude: 2, status: "pending", private_note: "secret yard" },
      {
        latitude: 3,
        longitude: 4,
        status: "approved",
        note: "By the path",
        private_note: "owner only",
        owner_ok_at: "yesterday",
      },
      { latitude: 5, longitude: 6, note: "Bundled path" },
      { latitude: 7, longitude: 8, status: "" },
    ]);
    expect(shown.map((spot) => spot.latitude)).toEqual([3, 5]);
    const text = JSON.stringify(shown);
    expect(text).not.toContain("secret yard");
    expect(text).not.toContain("owner only");
    expect(text).not.toContain("private_note");
    expect(text).not.toContain("yesterday");
    expect(text).toContain("By the path");

    const adapted = adaptPlant({
      id: "ocotillo",
      common_name: "Ocotillo",
      locations: [
        { lat: 1, lon: 2, status: "pending", private_note: "do not show", note: "Pending note" },
        { lat: 3, lon: 4, status: "approved", note: "Public path", private_note: "still private", owner_ok_by: "sam" },
      ],
    });
    expect(adapted?.locations).toEqual([
      { latitude: 3, longitude: 4, privateYard: false, note: "Public path" },
    ]);
    expect(JSON.stringify(adapted)).not.toContain("do not show");
    expect(JSON.stringify(adapted)).not.toContain("still private");
    expect(JSON.stringify(adapted)).not.toContain("private_note");
  });

  it("fits the camera to this plant and dims every other pin", () => {
    const pins = [
      { id: "ocotillo", number: 1, name: "Ocotillo", ...far },
      { id: "ocotillo", number: 2, name: "Ocotillo", ...nearClubhouse },
      { id: "lantana", number: 1, name: "Lantana", latitude: 31.2, longitude: -111.2 },
    ];
    const painted = seeAllPinPaint(pins, "ocotillo");
    expect(painted[0]).toMatchObject({
      color: theme.colors.terracotta,
      opacity: 1,
      numbered: true,
      accessLabel: "Ocotillo spot 1",
    });
    expect(painted[1]?.accessLabel).toBe("Ocotillo spot 2");
    expect(painted[1]?.numbered).toBe(true);
    expect(painted[2]).toMatchObject({ opacity: 0.35, numbered: false, accessLabel: "Lantana spot 1" });
    const bounds = spotBounds(painted.filter((pin) => pin.id === "ocotillo"));
    expect(bounds).not.toBeNull();
    for (const pin of painted.filter((pin) => pin.id === "ocotillo")) {
      expect(pin.longitude).toBeGreaterThanOrEqual(bounds!.west);
      expect(pin.longitude).toBeLessThanOrEqual(bounds!.east);
      expect(pin.latitude).toBeGreaterThanOrEqual(bounds!.south);
      expect(pin.latitude).toBeLessThanOrEqual(bounds!.north);
    }
    expect(bounds!.south).toBeGreaterThan(31.2);
    expect(seeAllBanner(3, "Ocotillo")).toBe("Showing all 3 Ocotillo spots");
    expect(spotAccessLabel("Ocotillo", 1)).toBe("Ocotillo spot 1");
  });

  it("pads the map by the measured banner height", () => {
    expect(seeAllTopPadding(137)).toBe(137);
    expect(seeAllTopPadding(88.6)).toBe(89);
    expect(seeAllTopPadding(0)).toBe(0);
    const map = readFileSync("src/components/mapHtml.ts", "utf8");
    expect(map).toContain("window.focusSpots");
    expect(map).toContain("selectedSpot");
    expect(map).toContain("placeAttribution");
    const screen = readFileSync("src/app/(tabs)/map.tsx", "utf8");
    expect(screen).toContain("seeAllTopPadding");
    expect(screen).toContain("seeAllBanner");
    expect(screen).toContain("SHOW_ALL_PLANTS_LABEL");
    expect(screen).not.toContain("requestForegroundPermissionsAsync");
  });

  it("follows the footer rule and keeps spot words whole", () => {
    const short = plantSpotState({
      spots,
      openedSpot: null,
      permission: "granted",
      known: true,
      device,
      fontScale: 1,
      windowHeight: 844,
    });
    expect(short.sticky).toBe(true);
    expect(spotActionsAreSticky(100, 400)).toBe(true);
    expect(spotActionsAreSticky(141, 400)).toBe(false);
    const tall = plantSpotState({
      spots,
      openedSpot: null,
      permission: "undetermined",
      known: true,
      device: null,
      fontScale: 3,
      windowHeight: 400,
    });
    expect(tall.sticky).toBe(true);
    const actions = readFileSync("src/components/SpotActions.tsx", "utf8");
    expect(actions).toContain('hyphens: "none"');
    expect(actions).toContain("theme.size.minTap");
    expect(actions).toContain("theme.size.button");
    expect(theme.size.minTap).toBe(48);
    expect(theme.size.button).toBe(56);
  });

  it("puts the spot number on the pin's accessibility name", () => {
    const html = buildMapHtml([
      {
        id: "ocotillo",
        name: "Ocotillo",
        number: 2,
        latitude: nearDevice.latitude,
        longitude: nearDevice.longitude,
        color: theme.colors.saguaro,
        accessLabel: spotAccessLabel("Ocotillo", 2),
      },
    ]);
    expect(html).toContain("Ocotillo spot 2");
    expect(html).toContain("accessLabel");
    expect(html).toContain('"numbered"');
  });
});
