import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { buildPublicCatalog } from "./publishCatalog";

const photoBytes = new Map<string, Uint8Array>([
  ["ocotillo_1_habit.jpg", Buffer.from("ocotillo-photo")],
  ["yard_1.jpg", Buffer.from("yard-photo")],
]);

function location(overrides: Record<string, unknown>) {
  return {
    plantId: "ocotillo",
    lat: "31.893680",
    lon: "-110.943424",
    status: "approved" as const,
    privateYard: false,
    ownerOkAt: null,
    ownerOkBy: null,
    accuracy: "photo GPS",
    recordedOn: "2026-10-10",
    note: "On the path",
    pathName: "North Oak Hill Lane",
    pathNameNote: "Nearest named road",
    ...overrides,
  };
}

const plants = [
  {
    id: "ocotillo",
    common_name: "Ocotillo",
    other_names: ["Coachwhip"],
    scientific_name: "Fouquieria splendens",
    family: null,
    native_status: null,
    id_confidence: null,
    id_notes: null,
    bloom_season: null,
    wildlife_value: null,
    care_notes: null,
    safety_notes: null,
    fun_facts: [],
    daily_facts: ["A tall desert plant."],
    description: null,
    invasive_notes: null,
    edibility_people: null,
    toxicity_people: null,
    toxicity_dogs: null,
    seasonal_calendar: null,
    life_cycle: null,
    uses_human: null,
    uses_wildlife: null,
    history: null,
    sources: [],
    category: "shrub",
    life_cycle_type: null,
    summary: "Tall whips with red flowers.",
    caution: null,
    look_closer: [{ months: [4], prompt: "Look for red tips." }],
  },
  {
    id: "yard-plant",
    common_name: "Yard Plant",
    other_names: [],
    scientific_name: null,
    family: null,
    native_status: null,
    id_confidence: null,
    id_notes: null,
    bloom_season: null,
    wildlife_value: null,
    care_notes: null,
    safety_notes: null,
    fun_facts: [],
    daily_facts: [],
    description: null,
    invasive_notes: null,
    edibility_people: null,
    toxicity_people: null,
    toxicity_dogs: null,
    seasonal_calendar: null,
    life_cycle: null,
    uses_human: null,
    uses_wildlife: null,
    history: null,
    sources: [],
    category: null,
    life_cycle_type: null,
    summary: null,
    caution: null,
    look_closer: [],
  },
];

const locations = [
  location({ plantId: "ocotillo" }),
  location({
    plantId: "yard-plant",
    lat: "31.111111",
    lon: "-110.222222",
    status: "pending",
    note: "Waiting for Eric",
    pathName: "Pending Lane",
  }),
  location({
    plantId: "yard-plant",
    lat: "31.500000",
    lon: "-110.500000",
    privateYard: true,
    ownerOkAt: "2026-10-21T15:00:00.000Z",
    ownerOkBy: "Casey Owner",
    note: "By the private patio",
    pathName: "North Yard Lane",
    pathNameNote: "View from the path",
    accuracy: "photo GPS",
  }),
];

function publish() {
  return buildPublicCatalog({
    plants,
    photos: [
      { plantId: "ocotillo", file: "ocotillo_1_habit.jpg", caption: "The plant", sortOrder: 0 },
      { plantId: "yard-plant", file: "yard_1.jpg", caption: "A flower", sortOrder: 0 },
    ],
    locations,
    photoBytes,
    version: 3,
    publishedAt: "2026-10-21T12:00:00.000Z",
    publishedBy: "Eric Rosenberg",
  });
}

describe("buildPublicCatalog", () => {
  it("publishes approved yards at the exact spot and drops pending spots", () => {
    const release = publish();
    const published = JSON.parse(release.plantsJson) as Array<Record<string, unknown>>;
    const ocotillo = published.find((plant) => plant.id === "ocotillo");
    const yard = published.find((plant) => plant.id === "yard-plant");
    const spots = ocotillo?.locations as Array<Record<string, unknown>>;
    const yardSpots = yard?.locations as Array<Record<string, unknown>>;

    expect(spots).toEqual([
      {
        lat: 31.89368,
        lon: -110.943424,
        approximate: false,
        accuracy: "photo GPS",
        date: "2026-10-10",
        pathName: "North Oak Hill Lane",
        pathName_note: "Nearest named road",
        private_yard: false,
      },
    ]);
    expect(yardSpots).toEqual([
      {
        lat: 31.5,
        lon: -110.5,
        approximate: false,
        accuracy: "photo GPS",
        date: "2026-10-10",
        pathName: "North Yard Lane",
        pathName_note: "View from the path",
        private_yard: true,
      },
    ]);
    expect(release.plantsJson).not.toContain("31.111111");
    expect(release.plantsJson).not.toContain("-110.222222");
    expect(release.plantsJson).not.toContain("On the path");
    expect(release.plantsJson).not.toContain("private patio");
    expect(release.plantsJson).not.toContain("Casey Owner");
    expect(release.plantsJson).not.toContain("owner_ok");
    expect(release.plantsJson).not.toContain("Pending Lane");
    expect(release.plantsJson).not.toContain("Waiting for Eric");
    expect(release.plantsJson).not.toMatch(/Approximate/);
  });

  it("refuses to publish a private yard until the owner has agreed", () => {
    expect(() =>
      buildPublicCatalog({
        plants,
        photos: [],
        locations: [
          location({
            plantId: "yard-plant",
            lat: "31.400000",
            lon: "-110.400000",
            privateYard: true,
            ownerOkAt: null,
            ownerOkBy: "Casey Owner",
            note: "By the private patio",
          }),
        ],
        photoBytes,
        version: 1,
        publishedAt: "2026-10-21T12:00:00.000Z",
        publishedBy: "Eric Rosenberg",
      }),
    ).toThrow(/owner/i);
  });

  it("writes a versioned manifest with photo fingerprints", () => {
    const release = publish();
    const manifest = JSON.parse(release.manifestJson) as {
      version: number;
      publishedAt: string;
      publishedBy: string;
      onlineCatalog: boolean;
      plants: { path: string; sha256: string; bytes: number };
      photos: Array<{ path: string; file: string; sha256: string; bytes: number }>;
    };
    const plantsHash = createHash("sha256").update(release.plantsJson).digest("hex");
    const photoHash = createHash("sha256").update(photoBytes.get("ocotillo_1_habit.jpg")!).digest("hex");

    expect(manifest).toMatchObject({
      version: 3,
      publishedAt: "2026-10-21T12:00:00.000Z",
      publishedBy: "Eric Rosenberg",
      onlineCatalog: true,
    });
    expect(manifest.plants).toEqual({
      path: "plants.json",
      sha256: plantsHash,
      bytes: Buffer.byteLength(release.plantsJson),
    });
    expect(manifest.photos).toContainEqual({
      path: "photos/ocotillo_1_habit.jpg",
      file: "ocotillo_1_habit.jpg",
      sha256: photoHash,
      bytes: photoBytes.get("ocotillo_1_habit.jpg")!.byteLength,
    });
    expect(release.photoFiles.get("photos/ocotillo_1_habit.jpg")).toEqual(
      photoBytes.get("ocotillo_1_habit.jpg"),
    );
  });

  it("requires a publisher name", () => {
    expect(() =>
      buildPublicCatalog({
        plants: [],
        photos: [],
        locations: [],
        photoBytes,
        version: 1,
        publishedAt: "2026-10-21T12:00:00.000Z",
        publishedBy: "  ",
      }),
    ).toThrow(/published/i);
  });
});
