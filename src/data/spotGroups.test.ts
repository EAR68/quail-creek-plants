import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { buildMapHtml } from "@/components/mapHtml";
import { adaptCatalog, adaptPlant } from "@/data/adaptPlant";
import { CLUBHOUSE } from "@/data/plantSpots";
import {
  groupPhotosForList,
  groupPhotosForPin,
  isLargeSpotText,
  mapSpotOrder,
  mergeOverlappingSpots,
  paintSpotModePins,
  spotBannerCopy,
  spotCameraPadding,
  cameFromLabel,
  spotMiles,
  spotPinAccessLabel,
  spotFixAgeMs,
  spotFixTakenAt,
  spotSelection,
  spotSheetModel,
  SPOT_FIX_MAX_AGE_MS,
  freshSpotOrigin,
  lockSpotOrder,
  spotsOverlapAtZoom,
  SPOT_PIN_DP,
  SELECTED_SPOT_DP,
} from "@/data/spotGroups";
import { theme } from "@/theme/theme";

/** Runs the map page's own zoomMergedAt, not a copy of its threshold. */
function tapMergedPin(zoom: number): { posted: { type?: string }[]; cameras: { zoom?: number }[]; maxZoom: number } {
  const html = buildMapHtml([
    {
      id: "red-yucca",
      name: "Red Yucca",
      number: 1,
      latitude: 31.893394,
      longitude: -110.956029,
      color: "#A3402A",
      numbered: true,
    },
  ]);
  const source = extractFunction(html, "zoomMergedAt");
  const maxZoom = Number(html.match(/const MAX_ZOOM = (\d+)/)?.[1]);
  const posted: { type?: string }[] = [];
  const cameras: { zoom?: number }[] = [];
  const run = new Function(
    "map",
    "post",
    "easeCamera",
    `const MAX_ZOOM = ${maxZoom};
     let mergedAtZoom = null;
     ${source}
     zoomMergedAt(-110.956029, 31.893394);`,
  );
  run(
    { getZoom: () => zoom, getMaxZoom: () => maxZoom },
    (message: { type?: string }) => posted.push(message),
    (camera: { zoom?: number }) => cameras.push(camera),
  );
  return { posted, cameras, maxZoom };
}

function runFocusOneSpot(lon: number, lat: number, reduceMotion: boolean): { zoom?: number; duration?: number; center?: number[]; reason?: string }[] {
  const html = buildMapHtml([
    {
      id: "red-yucca",
      name: "Red Yucca",
      number: 1,
      latitude: lat,
      longitude: lon,
      color: "#A3402A",
      numbered: true,
    },
  ]);
  const source = extractFunction(html, "focusOneSpot");
  const calls: { zoom?: number; duration?: number; center?: number[]; reason?: string }[] = [];
  const run = new Function(
    "easeCamera",
    `let mergedAtZoom = null;
     ${source}
     focusOneSpot(${lon}, ${lat}, ${reduceMotion ? "true" : "false"});`,
  );
  run((options: { zoom?: number; duration?: number; center?: number[] }, reason: string) => {
    calls.push({ zoom: options.zoom, duration: options.duration, center: options.center, reason });
  });
  return calls;
}

function extractFunction(source: string, name: string): string {
  const marker = `function ${name}(`;
  const start = source.indexOf(marker);
  if (start < 0) throw new Error(`missing ${name}`);
  const open = source.indexOf("{", start);
  let depth = 0;
  for (let index = open; index < source.length; index += 1) {
    const char = source[index];
    if (char === "{") depth += 1;
    else if (char === "}") {
      depth -= 1;
      if (depth === 0) return source.slice(start, index + 1);
    }
  }
  throw new Error(`unclosed ${name}`);
}

const device = { latitude: 31.9001, longitude: -110.9501 };
const far = { id: "a", latitude: 32.5, longitude: -110.94, pathName: "Far Road", status: "approved" };
const nearDevice = { id: "b", latitude: 31.9, longitude: -110.95, pathName: "Via Del Oro", status: "approved" };
const nearClub = { id: "c", latitude: 31.8927, longitude: -110.9417, pathName: "Clubhouse patio", status: "approved" };
const spots = [far, nearDevice, nearClub];

describe("spot map ordering and padding", () => {
  it("numbers spots nearest the phone when the fix is under five minutes old", () => {
    const ordered = mapSpotOrder(spots, { device, fixAgeMs: 0 });
    expect(ordered.map((spot) => spot.id)).toEqual(["b", "c", "a"]);
    expect(ordered.map((spot) => spot.number)).toEqual([1, 2, 3]);
    expect(mapSpotOrder(spots, { device, fixAgeMs: SPOT_FIX_MAX_AGE_MS - 1 }).map((spot) => spot.id)).toEqual(["b", "c", "a"]);
    const granted = spotPinAccessLabel("Ocotillo", ordered[0]!, false);
    expect(granted.startsWith("Ocotillo spot 1, near Via Del Oro,")).toBe(true);
    expect(granted).not.toContain("from the clubhouse");
  });

  it("keeps stored order when the fix is missing or five minutes old, and does not renumber later", () => {
    const ordered = mapSpotOrder(spots, { device, fixAgeMs: SPOT_FIX_MAX_AGE_MS });
    expect(ordered.map((spot) => spot.id)).toEqual(["a", "b", "c"]);
    expect(mapSpotOrder(spots, { device: null, fixAgeMs: null }).map((spot) => spot.id)).toEqual(["a", "b", "c"]);
    expect(ordered[0]?.meters).toBeGreaterThan(0);
    const locked = lockSpotOrder(null, "ocotillo", ordered);
    const moved = mapSpotOrder(spots, { device, fixAgeMs: 0 });
    expect(lockSpotOrder(locked, "ocotillo", moved).value.map((spot) => spot.id)).toEqual(["a", "b", "c"]);
    expect(spotSelection(2)).toEqual({ listOpen: false, spot: 2, announcement: "Spot 2 selected, zoomed in." });
    const clubLabel = spotPinAccessLabel("Ocotillo", ordered[0]!, true);
    expect(clubLabel).toBe("Ocotillo spot 1, near Far Road");
    const card = spotSheetModel({
      plantName: "Ocotillo",
      spots: ordered,
      selected: 1,
      listOpen: false,
      fontScale: 1,
      photoCounts: {},
      fromClubhouse: true,
    });
    expect(card.summary).toBe("Spot 1");
    const listed = spotSheetModel({
      plantName: "Ocotillo",
      spots: ordered,
      selected: null,
      listOpen: true,
      fontScale: 1,
      photoCounts: {},
      fromClubhouse: true,
    });
    expect(listed.rows[0]?.label).toBe("Spot 1 · near Far Road");
    expect(ordered.every((spot) => spot.id !== "pending")).toBe(true);
  });

  it("ages the fix from when it was taken, using the clock at screen open", () => {
    const arrived = 1_700_000_000_000;
    const taken = spotFixTakenAt(arrived, 0);
    expect(taken).toBe(arrived);
    expect(freshSpotOrigin(device, spotFixAgeMs(taken, arrived + 4 * 60 * 1000))).toEqual(device);
    expect(freshSpotOrigin(device, spotFixAgeMs(taken, arrived + SPOT_FIX_MAX_AGE_MS))).toBeNull();
    const alreadyOld = spotFixTakenAt(arrived, 4 * 60 * 1000);
    const openedLater = arrived + 2 * 60 * 1000;
    expect(spotFixAgeMs(alreadyOld, openedLater)).toBe(6 * 60 * 1000);
    expect(mapSpotOrder(spots, { device, fixAgeMs: spotFixAgeMs(alreadyOld, openedLater) }).map((spot) => spot.id)).toEqual([
      "a",
      "b",
      "c",
    ]);
  });

  it("never returns a pending spot", () => {
    const ordered = mapSpotOrder(
      [
        { id: "secret", latitude: 31.89, longitude: -110.94, status: "pending", pathName: "Hidden", note: "nope" },
        nearClub,
        { id: "blank", latitude: 31.2, longitude: -111, status: "" },
      ],
      { permissionGranted: false, device: null },
    );
    expect(ordered.map((spot) => spot.id)).toEqual(["c"]);
    expect(JSON.stringify(ordered)).not.toContain("secret");
    expect(JSON.stringify(ordered)).not.toContain("nope");
    expect(JSON.stringify(ordered)).not.toContain("Hidden");
  });

  it("pads the camera by the banner on top and the sheet on the bottom", () => {
    expect(spotCameraPadding(137, 220)).toEqual({ top: 137, right: 64, bottom: 220, left: 16 });
    expect(spotCameraPadding(88.6, 0)).toEqual({ top: 89, right: 64, bottom: 0, left: 16 });
    expect(spotCameraPadding(0, 0)).toEqual({ top: 0, right: 64, bottom: 0, left: 16 });
    const html = readFileSync("src/components/mapHtml.ts", "utf8");
    expect(html).toContain("bottomPad");
    expect(html).toContain("tappable");
    expect(html).toContain("spot-pins");
    expect(html).toContain("#EADBC2");
    expect(html).toContain("tap to zoom in");
    expect(html).toContain("SPOT_MIN_ZOOM");
    expect(html).toContain("minZoom");
    expect(html).toContain("clearSpotZoom");
    expect(html).toContain("setMinZoom(null)");
    expect(html).toContain('type: "spot-list"');
    expect(html).toContain('spotMode ? "#1F1A17" : "#FFFFFF"');
    expect(html).toContain("spotMode ? 1 : 3");
    expect(readFileSync("src/components/PlantMap.tsx", "utf8")).toContain("clearSpotZoom");
    expect(readFileSync("src/components/PlantMap.tsx", "utf8")).toContain('message.type === "spot-list"');
    expect(readFileSync("src/app/(tabs)/map.tsx", "utf8")).toContain("onSpotList");
  });

  it("describes the sheet for 1x text and for large text", () => {
    const ordered = mapSpotOrder(spots, { device, fixAgeMs: 0 });
    const counts = { 1: 3, 2: 0, 3: 4 };
    expect(isLargeSpotText(1)).toBe(false);
    expect(isLargeSpotText(1.3)).toBe(true);
    const open = spotSheetModel({
      plantName: "Ocotillo",
      spots: ordered,
      selected: null,
      listOpen: false,
      fontScale: 1,
      photoCounts: counts,
    });
    expect(open.prompt).toBe("Tap a numbered spot, or pick one:");
    expect(open.closest?.label.startsWith("Spot 1 · near Via Del Oro ·")).toBe(true);
    expect(open.closest?.go).toBe("Go here");
    expect(open.listButton).toBe("Show list of all 3 spots");
    expect(spotBannerCopy(3, "Ocotillo", null)).toBe("Showing all 3 Ocotillo spots");

    const picked = spotSheetModel({
      plantName: "Ocotillo",
      spots: ordered,
      selected: 2,
      listOpen: false,
      fontScale: 1,
      photoCounts: counts,
    });
    const spot2 = ordered.find((spot) => spot.number === 2)!;
    expect(picked.summary).toBe(`Spot 2 · ${spotMiles(spot2.meters, false)} away`);
    expect(picked.openButton).toBe("See photos");
    expect(picked.showAllSpots).toBe("Show all spots");
    expect(picked.announcement).toBe("Spot 2 selected, zoomed in.");
    expect(picked.selectedNumber).toBe(2);
    expect(picked.neighbors).toBeNull();
    expect(spotBannerCopy(3, "Ocotillo", 2)).toBe("Spot 2 of 3");

    const large = spotSheetModel({
      plantName: "Ocotillo",
      spots: ordered,
      selected: null,
      listOpen: false,
      fontScale: 1.5,
      photoCounts: counts,
    });
    expect(large.prompt).toBeNull();
    expect(large.closest).toBeNull();
    expect(large.listButton).toBe("Show list of all 3 spots");
    const largeSelected = spotSheetModel({
      plantName: "Ocotillo",
      spots: ordered,
      selected: 2,
      listOpen: false,
      fontScale: 1.5,
      photoCounts: counts,
    });
    expect(largeSelected.neighbors).toBeNull();
    expect(largeSelected.showAllSpots).toBe("Show all spots");
    expect(theme.size.button).toBe(56);
    const single = spotSheetModel({
      plantName: "Threadleaf Groundsel",
      spots: mapSpotOrder([nearClub], { permissionGranted: false, device: null }),
      selected: 1,
      listOpen: false,
      fontScale: 2,
      photoCounts: { 1: 3 },
    });
    expect(single.allSpots).toBeNull();
    expect(single.showAllSpots).toBeNull();
    expect(single.listButton).toBeNull();
    expect(SPOT_PIN_DP).toBe(60);
    expect(SELECTED_SPOT_DP).toBe(72);
    expect(theme.colors.terracotta).toBe("#A3402A");
    expect(theme.colors.sky).toBe("#1E5A85");
  });

  it("dims other plants and draws the selected spot larger", () => {
    const ordered = mapSpotOrder(
      spots.map((spot) => ({ ...spot, id: spot.id })),
      { permissionGranted: false, device: null },
    );
    const pins = [
      ...ordered.map((spot) => ({
        id: "ocotillo",
        name: "Ocotillo",
        number: 0,
        latitude: spot.latitude,
        longitude: spot.longitude,
      })),
      { id: "lantana", name: "Lantana", number: 1, latitude: 31.2, longitude: -111.2 },
    ];
    const painted = paintSpotModePins({
      pins,
      plantId: "ocotillo",
      plantName: "Ocotillo",
      ordered,
      selected: 1,
      fromClubhouse: true,
    });
    const selected = painted.find((pin) => pin.id === "ocotillo" && pin.number === 1);
    const otherNumber = painted.find((pin) => pin.id === "ocotillo" && pin.number !== 1);
    const otherPlant = painted.find((pin) => pin.id === "lantana");
    expect(selected).toMatchObject({
      radius: 36,
      opacity: 1,
      tappable: true,
      color: "#A3402A",
      numbered: true,
    });
    expect(otherNumber).toMatchObject({ radius: 30, opacity: 0.5, tappable: true, color: "#A3402A" });
    expect(otherPlant).toMatchObject({
      opacity: 0.35,
      tappable: false,
      numbered: false,
      cluster: true,
      zIndex: 0,
      color: "#EADBC2",
      stroke: "#1F1A17",
      strokeWidth: 1,
    });
    expect(selected).toMatchObject({ cluster: false, zIndex: 2, stroke: "#FFFFFF", strokeWidth: 3 });
  });

  it("merges the selected plant's overlapping spots and leaves distant ones separate", () => {
    const merged = mergeOverlappingSpots({
      plantName: "Red Yucca",
      spots: [
        { number: 1, latitude: 31.893394, longitude: -110.956029 },
        { number: 2, latitude: 31.8934, longitude: -110.956029 },
        { number: 4, latitude: 32.4, longitude: -111.4 },
      ],
      zoom: 16,
      clusterPx: 54,
    });
    const overlap = merged.find((pin) => pin.numbers.length > 1);
    const alone = merged.find((pin) => pin.numbers.length === 1);
    expect(overlap).toMatchObject({
      label: "1 + 2",
      accessLabel: "Red Yucca spots 1 and 2, tap to zoom in",
      color: "#A3402A",
      stroke: "#FFFFFF",
      radius: 30,
      opacity: 1,
      tappable: true,
      zoomIn: true,
    });
    expect(alone).toMatchObject({ label: "4", zoomIn: false, tappable: true, color: "#A3402A" });
    const three = mergeOverlappingSpots({
      plantName: "Red Yucca",
      spots: [
        { number: 1, latitude: 31.89, longitude: -110.94 },
        { number: 2, latitude: 31.89001, longitude: -110.94 },
        { number: 3, latitude: 31.89002, longitude: -110.94 },
      ],
      zoom: 14,
      clusterPx: 54,
    });
    expect(three).toHaveLength(1);
    expect(three[0]?.label).toBe("1 + 2 + 3");
    expect(three[0]?.accessLabel).toBe("Red Yucca spots 1, 2, and 3, tap to zoom in");
    const nearIdentical = [
      { latitude: 31.893394, longitude: -110.956029 },
      { latitude: 31.8934, longitude: -110.956029 },
    ];
    expect(spotsOverlapAtZoom(nearIdentical[0]!, nearIdentical[1]!, 19)).toBe(true);
    const atCeiling = tapMergedPin(19);
    expect(atCeiling.posted.some((message) => message.type === "spot-list")).toBe(true);
    expect(atCeiling.cameras).toEqual([]);
    const below = tapMergedPin(17);
    expect(below.posted.some((message) => message.type === "spot-list")).toBe(false);
    expect(below.cameras[0]?.zoom).toBe(Math.min(below.maxZoom, 19));
    const moved = runFocusOneSpot(-110.956029, 31.893394, false);
    expect(moved[0]).toMatchObject({ zoom: 18, duration: 400, center: [-110.956029, 31.893394], reason: "spot-one" });
    const jumped = runFocusOneSpot(-110.956029, 31.893394, true);
    expect(jumped[0]?.duration).toBe(0);
    expect(jumped[0]?.zoom).toBe(18);
  });
});

describe("photos grouped by spot", () => {
  const photos = [
    { file: "a.jpg", caption: "Hero", sortOrder: 1, locationId: "c" },
    { file: "b.jpg", caption: "Two", sortOrder: 2, locationId: "c" },
    { file: "c.jpg", caption: "Three", sortOrder: 3, locationId: "c" },
    { file: "d.jpg", caption: "Four", sortOrder: 4, locationId: "c" },
    { file: "e.jpg", caption: "Spot two", sortOrder: 5, locationId: "b" },
    { file: "loose.jpg", caption: "Loose", sortOrder: 6, locationId: null },
    { file: "pending.jpg", caption: "Hidden spot", sortOrder: 7, locationId: "secret" },
  ];

  it("shows only the pin's spot until the reader asks for the rest", () => {
    const ordered = mapSpotOrder(spots, { permissionGranted: false, device: null });
    const spot1 = ordered.find((spot) => spot.id === "c")!;
    const closed = groupPhotosForPin({ photos, spots: ordered, openedNumber: spot1.number, expanded: false });
    expect(closed.note).toBeNull();
    expect(closed.title).toBe(`Photos from Spot ${spot1.number} (4)`);
    expect(closed.photos.map((photo) => photo.file)).toEqual(["a.jpg", "b.jpg", "c.jpg", "d.jpg"]);
    expect(closed.expandLabel).toBe("See photos from all 3 spots (3 more)");
    const open = groupPhotosForPin({
      photos,
      spots: ordered,
      openedNumber: spot1.number,
      expanded: true,
      plantName: "Ocotillo",
    });
    expect(open.collapseLabel).toBe(`Show only Spot ${spot1.number} photos`);
    expect(open.groups[0]?.spotNumber).toBe(spot1.number);
    expect(open.groups.at(-1)?.title).toBe("More Ocotillo photos (spot not recorded)");
    expect(open.groups.at(-1)?.photos.map((photo) => photo.file)).toEqual(["loose.jpg", "pending.jpg"]);
  });

  it("shows every group when the opened spot has no photos", () => {
    const ordered = mapSpotOrder(spots, { permissionGranted: false, device: null });
    const empty = ordered.find((spot) => spot.id === "a")!;
    const state = groupPhotosForPin({
      photos,
      spots: ordered,
      openedNumber: empty.number,
      expanded: false,
      plantName: "Ocotillo",
    });
    expect(state.note).toBe("No photos from this spot yet");
    expect(state.title).toBeNull();
    expect(state.groups.map((group) => group.spotNumber)).toContain(empty.number);
    expect(state.groups.some((group) => group.title === "More Ocotillo photos (spot not recorded)")).toBe(true);
  });

  it("lists a hero, two photos per group, and unlinked photos last", () => {
    const granted = mapSpotOrder(spots, { permissionGranted: true, device });
    const listed = groupPhotosForList({ photos, spots: granted, permissionGranted: true, plantName: "Ocotillo" });
    expect(listed.hero?.file).toBe("a.jpg");
    expect(listed.groups[0]?.spotNumber).toBe(granted[0]?.number);
    const rich = listed.groups.find((group) => group.photos.length === 4);
    expect(rich?.preview.map((photo) => photo.file)).toEqual(["b.jpg", "c.jpg"]);
    expect(rich?.preview.map((photo) => photo.file)).not.toContain("a.jpg");
    expect(rich?.moreLabel).toBe(`+ 1 more from Spot ${rich?.spotNumber}`);
    expect(listed.groups.at(-1)?.title).toBe("More Ocotillo photos (spot not recorded)");
    expect(listed.mapLabel).toBe("See all 3 spots on the map");

    const curator = groupPhotosForList({
      photos: [
        ...photos,
        { file: "loose-2.jpg", caption: "Loose 2", sortOrder: 8, locationId: null },
        { file: "loose-3.jpg", caption: "Loose 3", sortOrder: 9, locationId: null },
      ],
      spots: mapSpotOrder(spots, { permissionGranted: false, device: null }),
      permissionGranted: false,
      plantName: "Ocotillo",
    });
    const more = curator.groups.at(-1);
    expect(more?.moreLabel).toBe("+ 2 more of these");
    expect(curator.groups.filter((group) => group.spotNumber).map((group) => group.spotNumber)).toEqual([1, 2, 3]);
  });

  it("keeps a single-spot plant as one full group", () => {
    const one = mapSpotOrder([nearClub], { permissionGranted: false, device: null });
    const listed = groupPhotosForList({
      photos: photos.filter((photo) => photo.locationId === "c"),
      spots: one,
      permissionGranted: false,
    });
    expect(listed.groups).toHaveLength(1);
    expect(listed.groups[0]?.preview).toHaveLength(4);
    expect(listed.groups[0]?.moreLabel).toBeNull();
    expect(listed.mapLabel).toBeNull();
  });
});

describe("catalog spot links", () => {
  it("names a spot without a road Spot N and keeps the survey note for details", () => {
    const plants = adaptCatalog(JSON.parse(readFileSync("catalog/plants.json", "utf8")) as unknown[]);
    const yucca = plants.find((plant) => plant.id === "red-yucca");
    const ordered = mapSpotOrder(yucca?.locations ?? [], { permissionGranted: false, device: null });
    const spot = ordered.find((item) => item.id === "red-yucca-3");
    expect(spot?.pathName).toBeUndefined();
    expect(spot?.note).toContain("2026-11-02");
    expect(spot?.place).toBe("");
    expect(spot?.place).not.toBe(`Spot ${spot?.number}`);
    expect(spot?.place).not.toContain("Quail Creek");
    const miles = spotMiles(spot!.meters, false);
    const longMiles = spotMiles(spot!.meters, true);
    expect(spotPinAccessLabel("Red Yucca", spot!, false)).toBe(`Red Yucca spot ${spot!.number}, ${longMiles}`);
    expect(spotPinAccessLabel("Red Yucca", spot!, false)).not.toContain("near");
    const selected = spotSheetModel({
      plantName: "Red Yucca",
      spots: ordered,
      selected: spot!.number,
      listOpen: false,
      fontScale: 1,
      photoCounts: { [spot!.number]: 2 },
    });
    expect(selected.summary).toBe(`Spot ${spot!.number} · ${miles} away`);
    expect(selected.openButton).toBe("See photos");
    expect(selected.summary).not.toContain("along");
    const list = spotSheetModel({
      plantName: "Red Yucca",
      spots: ordered,
      selected: null,
      listOpen: true,
      fontScale: 1,
      photoCounts: {},
    });
    const row = list.rows.find((item) => item.number === spot!.number);
    expect(row?.label).toBe(`Spot ${spot!.number} · ${miles}`);
    expect(row?.label).not.toContain("near");
    expect(cameFromLabel(spot!)).toBe(`You came from Spot ${spot!.number}`);
  });

  it("maps location id onto the photo and the spot", () => {
    const plant = adaptPlant({
      id: "ocotillo",
      common_name: "Ocotillo",
      photos: [
        { file: "ocotillo_1_habit.jpg", caption: "Habit", location_id: "ocotillo-1", sort_order: 1 },
        { file: "ocotillo_4_yellow-leaves.jpg", caption: "Loose", location_id: null },
      ],
      locations: [
        { id: "ocotillo-1", lat: 31.89, lon: -110.94, status: "approved", pathName: "East Quail Crossing Boulevard" },
        { id: "ocotillo-pending", lat: 31.1, lon: -110.1, status: "pending", note: "Not yet" },
      ],
    });
    expect(plant?.locations.map((spot) => spot.id)).toEqual(["ocotillo-1"]);
    expect(plant?.photos[0]).toMatchObject({ file: "ocotillo_1_habit.jpg", locationId: "ocotillo-1", sortOrder: 1 });
    expect(plant?.photos[1]?.locationId).toBeUndefined();
    expect(JSON.stringify(plant)).not.toContain("ocotillo-pending");
    expect(JSON.stringify(plant)).not.toContain("Not yet");
  });

  it("links bundled photos the way the public spots describe, and leaves five unlinked", () => {
    const plants = JSON.parse(readFileSync("catalog/plants.json", "utf8")) as {
      id: string;
      photos?: { file: string; location_id?: string | null }[];
      locations?: { id?: string }[];
    }[];
    const unlinked = new Set([
      "ocotillo_4_yellow-leaves.jpg",
      "ocotillo_5_flowers.jpg",
      "ocotillo_6_flowers.jpg",
      "ocotillo_10_yellow-leaves.jpg",
      "palo-verde_6_yellow-leaves.jpg",
    ]);
    let linked = 0;
    let loose = 0;
    for (const plant of plants) {
      const spotIds = new Set((plant.locations ?? []).map((spot) => spot.id));
      for (const photo of plant.photos ?? []) {
        if (unlinked.has(photo.file)) {
          expect(photo.location_id ?? null).toBeNull();
          loose += 1;
          continue;
        }
        expect(spotIds.has(photo.location_id ?? "")).toBe(true);
        linked += 1;
        if ((plant.locations ?? []).length === 1) {
          expect(photo.location_id).toBe(plant.locations?.[0]?.id);
        }
      }
    }
    expect(linked).toBe(195);
    expect(loose).toBe(5);
    const migration = readFileSync("supabase/migrations/20261102180000_photo_spots.sql", "utf8");
    expect(migration).toContain("location_id text");
    expect(migration).toContain("references public.plant_locations (id) on delete set null");
    expect(migration).toContain("status = 'approved'");
    expect(migration).toContain("private_yard = false");
    expect(migration).toContain("grant select (id, plant_id, file, caption, sort_order)");
    expect(migration).not.toContain("grant select on table public.photos");
  });
});

function distanceToClub(spot: { latitude: number; longitude: number }): number {
  const ordered = mapSpotOrder([{ ...nearClub, id: "club" }, { ...spot, id: "spot", pathName: "x", status: "approved" }], {
    permissionGranted: false,
    device: null,
  });
  return ordered.find((item) => item.id === "spot")?.meters ?? 0;
}

void CLUBHOUSE;
