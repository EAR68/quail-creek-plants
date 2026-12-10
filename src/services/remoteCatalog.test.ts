import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

import { describe, expect, it, vi } from "vitest";

import { adaptCatalog } from "@/data/adaptPlant";
import { plants as bundledPlants } from "@/data/catalog";
import { initialCatalogPublish, reduceCatalogPublish } from "@/data/catalogPublish";
import { choosePlantImage } from "@/services/plantImageSource";
import { planStagingRetry } from "@/services/catalogRetry";
import {
  LOCATION_COLUMNS,
  PHOTO_COLUMNS,
  PHOTO_SPOT_COLUMNS,
  PLANT_COLUMNS,
  SAVED_PLANTS_NOTE,
  loadRemoteCatalog,
  plantPhotoBucketPath,
  plantPhotoPublicUrl,
  readCatalogEnv,
  remoteSupabaseUrl,
  stagingFailureLine,
  remoteTableUrl,
  withRemotePhotos,
  type CatalogCache,
} from "@/services/remoteCatalog";
import catalog from "../../catalog/plants.json";

const publishableKey = "publishable-test-key";
const projectUrl = "https://hygtvkiwgcqxmzxjvpwl.supabase.co";
const productionProjectUrl = "https://uagcaktdfuydmthawjig.supabase.co";

/** Relative to the checkout, so a root like /home/dev/src/app does not look like source. */
export function catalogHostAllowed(root: string, file: string, host: string): boolean {
  const relative = path.relative(root, file).split(path.sep).join("/");
  const inSource = relative === "src" || relative.startsWith("src/") || relative === "scripts" || relative.startsWith("scripts/");
  if (inSource) return false;
  if (host === productionProjectUrl) return true;
  return relative === "eas.json" && host === projectUrl;
}

const bundled = [
  {
    id: "bundled-ocotillo",
    common_name: "Bundled Ocotillo",
    locations: [{ lat: 31.89, lon: -110.94, note: "Bundled pin" }],
    photos: [{ file: "ocotillo_1_habit.jpg", caption: "Habit" }],
  },
];

function quotedStrings(source: string): string[] {
  const withoutComments = source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
  return [...withoutComments.matchAll(/`(?:\\[\s\S]|[^`])*`|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/g)].map(
    (match) => match[0],
  );
}

/** Copy a person can read: screen text, plus catalog errors written to the log. */
function userFacingStagingHits(): string[] {
  const hits: string[] = [];
  const screens: string[] = [];
  const walk = (dir: string) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name.endsWith(".tsx") && !entry.name.includes(".test.")) screens.push(full);
    }
  };
  walk(path.join(process.cwd(), "src/app"));
  walk(path.join(process.cwd(), "src/components"));
  for (const file of screens) {
    for (const literal of quotedStrings(readFileSync(file, "utf8"))) {
      if (/staging/i.test(literal)) hits.push(`${path.relative(process.cwd(), file)}: ${literal}`);
    }
  }
  for (const relative of ["src/services/remoteCatalog.ts", "src/state/CatalogProvider.tsx"]) {
    const source = readFileSync(path.join(process.cwd(), relative), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    for (const match of source.matchAll(/new Error\(\s*(`(?:\\[\s\S]|[^`])*`|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')/g)) {
      if (/staging/i.test(match[1] ?? "")) hits.push(`${relative}: ${match[1]}`);
    }
    const fallback = source.match(/typeof error === "string" \? error : ("(?:\\.|[^"\\])*")/);
    if (fallback?.[1] && /staging/i.test(fallback[1])) hits.push(`${relative}: ${fallback[1]}`);
  }
  return hits;
}

function memoryCache(initial: string | null = null): CatalogCache & { text: () => string | null; writes: string[] } {
  let value = initial;
  const writes: string[] = [];
  return {
    writes,
    text: () => value,
    async read() {
      return value;
    },
    async write(text: string) {
      value = text;
      writes.push(text);
    },
  };
}

function remoteRows(name = "Staging Ocotillo") {
  return {
    plants: [
      {
        id: "ocotillo",
        common_name: name,
        created_at: "2026-10-21T00:00:00Z",
        updated_at: "2026-10-21T00:00:00Z",
        summary: "A staging plant",
      },
    ],
    photos: [
      {
        id: "11111111-1111-1111-1111-111111111111",
        plant_id: "ocotillo",
        file: "ocotillo_1_habit.jpg",
        caption: "The whole plant",
        sort_order: 1,
      },
    ],
    locations: [
      {
        id: "ocotillo-1",
        plant_id: "ocotillo",
        lat: "31.893680",
        lon: "-110.943424",
        status: "approved",
        private_yard: true,
        public_note: "Quail Creek",
        path_name: "A private drive",
        path_name_note: "Owner's note about the path",
        recorded_on: "2026-10-10",
        private_note: "do not keep",
        owner_ok_by: "Casey",
      },
      {
        id: "ocotillo-pending",
        plant_id: "ocotillo",
        lat: "31.100000",
        lon: "-110.100000",
        status: "pending",
        private_yard: false,
      },
    ],
  };
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function fetchRoutes(
  routes: Record<"plants" | "photos" | "locations", Response | Error> & { spots?: Response | Error },
  seen: { url: string; headers: Record<string, string> }[] = [],
) {
  return vi.fn(async (url: string, init?: { headers?: Record<string, string> }) => {
    seen.push({ url, headers: init?.headers ?? {} });
    const key = url.includes("/photo_spots")
      ? "spots"
      : url.includes("/plant_locations")
        ? "locations"
        : url.includes("/photos")
          ? "photos"
          : "plants";
    const route = key === "spots" ? (routes.spots ?? jsonResponse([])) : routes[key];
    if (route instanceof Error) throw route;
    return route;
  });
}

describe("staging catalog", () => {
  it("reads the Supabase URL from the build setting and falls back when it is not a valid https host", async () => {
    const production = "https://uagcaktdfuydmthawjig.supabase.co";
    expect(remoteSupabaseUrl(production)).toBe(production);
    expect(remoteSupabaseUrl("https://hygtvkiwgcqxmzxjvpwl.supabase.co/")).toBe(
      "https://hygtvkiwgcqxmzxjvpwl.supabase.co",
    );
    for (const invalid of [
      undefined,
      "",
      "not a url",
      "http://uagcaktdfuydmthawjig.supabase.co",
      "https://supabase.co",
      "https://evil.example/supabase.co",
      "https://uagcaktdfuydmthawjig.supabase.co.evil.test",
      "https://user:pass@uagcaktdfuydmthawjig.supabase.co",
    ]) {
      expect(remoteSupabaseUrl(invalid)).toBeNull();
    }

    const configured = readCatalogEnv({
      EXPO_PUBLIC_CATALOG_SOURCE: "remote",
      EXPO_PUBLIC_SUPABASE_URL: production,
      EXPO_PUBLIC_SUPABASE_ANON_KEY: publishableKey,
      SUPABASE_SERVICE_ROLE_KEY: "secret-service-key",
    });
    expect(configured).toEqual({ remote: true, anonKey: publishableKey, supabaseUrl: production });

    const fetcher = vi.fn();
    const result = await loadRemoteCatalog({
      remote: true,
      supabaseUrl: remoteSupabaseUrl("http://insecure.supabase.co"),
      anonKey: publishableKey,
      online: true,
      fetcher,
      cache: memoryCache(),
      bundled,
    });
    expect(fetcher).not.toHaveBeenCalled();
    expect(result).toMatchObject({ origin: "bundle", savedNote: true, failure: "validation", records: bundled });

    const missing = await loadRemoteCatalog({
      remote: true,
      supabaseUrl: null,
      anonKey: publishableKey,
      online: true,
      fetcher,
      cache: memoryCache(),
      bundled,
    });
    expect(missing.savedNote).toBe(true);
    expect(missing.records).toEqual(bundled);
  });

  it("shows a cached catalog immediately and keeps the deadline on the network check, fetch, and parse", async () => {
    const shown: string[] = [];
    let releaseOnline: (online: boolean) => void = () => undefined;
    const onlineGate = new Promise<boolean>((resolve) => {
      releaseOnline = resolve;
    });
    const hanging = loadRemoteCatalog({
      remote: true,
      supabaseUrl: projectUrl,
      anonKey: publishableKey,
      online: true,
      resolveOnline: () => onlineGate,
      fetcher: fetchRoutes({
        plants: jsonResponse(remoteRows().plants),
        photos: jsonResponse(remoteRows().photos),
        locations: jsonResponse(remoteRows().locations),
      }),
      cache: memoryCache(currentCache(adaptReady("Cached Ocotillo"))),
      bundled,
      timeoutMs: 400,
      onCache: (records) => {
        shown.push(adaptCatalog(records)[0]?.commonName ?? "");
      },
    });
    await vi.waitFor(() => {
      expect(shown).toEqual(["Cached Ocotillo"]);
    });
    releaseOnline(false);
    const offline = await hanging;
    expect(offline.origin).toBe("cache");
    expect(offline.savedNote).toBe(true);

    let onlineAt = 0;
    let cacheDoneAt = 0;
    const started = Date.now();
    const fresh = await loadRemoteCatalog({
      remote: true,
      supabaseUrl: projectUrl,
      anonKey: publishableKey,
      online: true,
      resolveOnline: async () => {
        onlineAt = Date.now();
        return true;
      },
      fetcher: fetchRoutes({
        plants: jsonResponse(remoteRows("Fresh Ocotillo").plants),
        photos: jsonResponse(remoteRows().photos),
        locations: jsonResponse(remoteRows().locations),
      }),
      cache: {
        async read() {
          await new Promise((resolve) => setTimeout(resolve, 80));
          cacheDoneAt = Date.now();
          return JSON.stringify(adaptReady("Cached Ocotillo"));
        },
        async write() {},
      },
      bundled,
      timeoutMs: 40,
      onCache: () => undefined,
    });
    expect(fresh.origin).toBe("remote");
    expect(adaptCatalog(fresh.records)[0]?.commonName).toBe("Fresh Ocotillo");
    expect(onlineAt - started).toBeLessThan(40);
    await vi.waitFor(() => {
      expect(cacheDoneAt).toBeGreaterThan(onlineAt);
    });

    const source = readFileSync("src/services/remoteCatalog.ts", "utf8");
    expect(source).toContain("network check, fetch, and parse");
    expect(source).not.toContain("network check, cache, fetch");
    const provider = readFileSync("src/state/CatalogProvider.tsx", "utf8");
    expect(provider).toContain("onCache");
  });

  it("stops a stalled body read and a stalled network check within one attempt deadline", async () => {
    const stalledBody = vi.fn(async () => {
      return {
        ok: true,
        status: 200,
        json: () => new Promise(() => undefined),
      } as Response;
    });
    const started = Date.now();
    const body = await loadRemoteCatalog({
      remote: true,
      supabaseUrl: projectUrl,
      anonKey: publishableKey,
      online: true,
      fetcher: stalledBody,
      cache: memoryCache(),
      bundled,
      timeoutMs: 40,
      attempt: 1,
    });
    expect(Date.now() - started).toBeLessThan(1000);
    expect(body.failure).toBe("network");
    expect(body.savedNote).toBe(true);
    expect(body.origin).toBe("bundle");
    expect(planStagingRetry({ kind: "network", failures: 1, trigger: "failure" })).toEqual({
      retry: true,
      delayMs: 5_000,
    });

    const checkFetcher = vi.fn();
    const stalledCheck = await loadRemoteCatalog({
      remote: true,
      supabaseUrl: projectUrl,
      anonKey: publishableKey,
      online: true,
      resolveOnline: () => new Promise(() => undefined),
      fetcher: checkFetcher,
      cache: memoryCache(),
      bundled,
      timeoutMs: 40,
    });
    expect(stalledCheck.failure).toBe("network");
    expect(checkFetcher).not.toHaveBeenCalled();
  });

  it("aborts a hung table request and lets the 5 second retry run", async () => {
    const fetcher = vi.fn((_url: string, init?: { signal?: AbortSignal }) => {
      return new Promise<Response>((resolve, reject) => {
        const signal = init?.signal;
        if (!signal) {
          resolve(jsonResponse([]));
          return;
        }
        const fail = () => reject(Object.assign(new Error("The operation was aborted."), { name: "AbortError" }));
        if (signal.aborted) fail();
        else signal.addEventListener("abort", fail, { once: true });
      });
    });
    const result = await loadRemoteCatalog({
      remote: true,
      supabaseUrl: projectUrl,
      anonKey: publishableKey,
      online: true,
      fetcher,
      cache: memoryCache(),
      bundled,
      timeoutMs: 20,
      attempt: 1,
    });
    expect(result.failure).toBe("network");
    expect(result.savedNote).toBe(true);
    expect(result.origin).toBe("bundle");
    expect(planStagingRetry({ kind: "network", failures: 1, trigger: "failure" })).toEqual({
      retry: true,
      delayMs: 5_000,
    });
    expect(planStagingRetry({ kind: result.failure ?? "validation", failures: 2, trigger: "failure" }).delayMs).toBe(15_000);
    expect(planStagingRetry({ kind: "network", failures: 3, trigger: "failure" }).delayMs).toBe(45_000);
  });

  it("keeps the P2-04 test that treats a missing spot status as pending", () => {
    const test = readFileSync("src/services/exportPlantPhotos.test.ts", "utf8");
    expect(test).toContain('it("P2-04 treats a missing spot status as pending, never approved"');
    expect(test).toContain('expect(spotStatus({})).toBe("pending")');
    expect(test).not.toContain('expect(spotStatus({})).toBe("approved")');
  });

  it("reads a configured project and only the publishable key", () => {
    expect(readCatalogEnv({})).toEqual({ remote: false, anonKey: "", supabaseUrl: null });
    expect(readCatalogEnv({ EXPO_PUBLIC_CATALOG_SOURCE: "bundled" })).toMatchObject({
      remote: false,
      supabaseUrl: null,
    });
    expect(
      readCatalogEnv({
        EXPO_PUBLIC_CATALOG_SOURCE: "staging",
        EXPO_PUBLIC_SUPABASE_URL: projectUrl,
        EXPO_PUBLIC_SUPABASE_ANON_KEY: publishableKey,
        SUPABASE_SERVICE_ROLE_KEY: "secret-service-key",
      }),
    ).toEqual({ remote: true, supabaseUrl: projectUrl, anonKey: publishableKey });

    for (const table of ["plants", "photos", "plant_locations"] as const) {
      const columns = table === "plants" ? PLANT_COLUMNS : table === "photos" ? PHOTO_COLUMNS : LOCATION_COLUMNS;
      const url = new URL(remoteTableUrl(projectUrl, table, columns));
      expect(url.origin).toBe(projectUrl);
      expect(url.pathname).toBe(`/rest/v1/${table}`);
      expect(url.searchParams.get("select")).toBe(columns.join(","));
      expect(url.search).not.toContain("*");
    }
    expect(PLANT_COLUMNS).not.toEqual(expect.arrayContaining(["created_at", "updated_at"]));
    expect(LOCATION_COLUMNS).not.toEqual(
      expect.arrayContaining(["private_note", "owner_ok_at", "owner_ok_by", "created_at", "updated_at"]),
    );
    expect(plantPhotoBucketPath("ocotillo", "ocotillo_1_habit.jpg")).toBe("ocotillo/ocotillo_1_habit.jpg");
    expect(plantPhotoPublicUrl(projectUrl, "ocotillo", "ocotillo_1_habit.jpg")).toBe(
      `${projectUrl}/storage/v1/object/public/plant-photos/ocotillo/ocotillo_1_habit.jpg`,
    );
  });

  it("selects only the documented public columns, and maps photo_id onto the photo", async () => {
    const publicSchema = {
      photos: ["id", "plant_id", "file", "caption", "sort_order"],
      photo_spots: ["photo_id", "plant_id", "location_id"],
    } as const;
    expect([...PHOTO_COLUMNS]).toEqual([...publicSchema.photos]);
    expect([...PHOTO_SPOT_COLUMNS]).toEqual(["photo_id", "location_id"]);
    for (const column of PHOTO_SPOT_COLUMNS) {
      expect(publicSchema.photo_spots).toContain(column);
    }
    const source = readFileSync("src/services/remoteCatalog.ts", "utf8");
    expect(source).not.toMatch(/select=\*/);
    expect(source).not.toContain('"*"' );
    const seen: { url: string; headers: Record<string, string> }[] = [];
    const photoId = "11111111-1111-1111-1111-111111111111";
    const result = await loadRemoteCatalog({
      remote: true,
      supabaseUrl: projectUrl,
      anonKey: publishableKey,
      online: true,
      fetcher: fetchRoutes(
        {
          plants: jsonResponse(remoteRows().plants),
          photos: jsonResponse(remoteRows().photos),
          locations: jsonResponse(remoteRows().locations),
          spots: jsonResponse([{ photo_id: photoId, plant_id: "ocotillo", location_id: "ocotillo-1" }]),
        },
        seen,
      ),
      cache: memoryCache(),
      bundled,
    });
    const selects = seen.map((request) => new URL(request.url).searchParams.get("select"));
    expect(selects).toContain(publicSchema.photos.join(","));
    expect(selects).toContain("photo_id,location_id");
    expect(selects.every((select) => select && select !== "*" && !select.includes("*"))).toBe(true);
    const columnsFor = {
      plants: [...PLANT_COLUMNS],
      photos: [...publicSchema.photos],
      plant_locations: [...LOCATION_COLUMNS],
      photo_spots: [...publicSchema.photo_spots],
    } as const;
    for (const request of seen) {
      const url = new URL(request.url);
      const table = url.pathname.split("/").pop() as keyof typeof columnsFor;
      const columns = columnsFor[table];
      expect(columns, table).toBeTruthy();
      const select = url.searchParams.get("select")?.split(",") ?? [];
      expect(select).toEqual(select.filter((column) => (columns as readonly string[]).includes(column)));
      expect(select.join(",")).not.toBe("*");
      const order = url.searchParams.get("order") ?? "";
      const orderColumn = order.replace(/\.asc$/, "");
      expect(order.endsWith(".asc")).toBe(true);
      expect(columns as readonly string[]).toContain(orderColumn);
      if (table === "photo_spots") expect(order).toBe("photo_id.asc");
      if (table === "photos") expect(order).toBe("sort_order.asc");
      for (const [key] of url.searchParams) {
        if (key === "select" || key === "order") continue;
        expect(columns as readonly string[]).toContain(key);
      }
    }
    expect(result.origin).toBe("remote");
    expect(adaptCatalog(result.records)[0]?.photos[0]).toMatchObject({
      file: "ocotillo_1_habit.jpg",
      locationId: "ocotillo-1",
    });
  });

  it("uses the bundled catalog when a vc31 cache is older than the bundle", async () => {
    const bundledPlants = Array.from({ length: 42 }, (_, index) => ({
      id: `plant-${index}`,
      common_name: `Plant ${index}`,
      photos: [{ file: `plant-${index}.jpg`, caption: "A photo" }],
      locations: [{ id: `plant-${index}-1`, lat: 31.89, lon: -110.94 }],
    }));
    const vc31 = Array.from({ length: 28 }, (_, index) => ({
      id: `old-${index}`,
      common_name: `Old ${index}`,
      photos: [{ file: `old-${index}.jpg`, caption: "Cached" }],
      locations: [{ id: `old-${index}-1`, lat: 31.89, lon: -110.94 }],
    }));
    const failed = await loadRemoteCatalog({
      remote: true,
      supabaseUrl: projectUrl,
      anonKey: publishableKey,
      online: true,
      fetcher: async () => {
        throw new Error("network down");
      },
      cache: memoryCache(JSON.stringify(vc31)),
      bundled: bundledPlants,
    });
    expect(failed.origin).toBe("bundle");
    expect(failed.savedNote).toBe(true);
    expect(failed.records).toHaveLength(42);
    expect(adaptCatalog(failed.records)[0]?.id).toBe("plant-0");

    const newer = await loadRemoteCatalog({
      remote: true,
      supabaseUrl: projectUrl,
      anonKey: publishableKey,
      online: true,
      fetcher: async () => {
        throw new Error("network down");
      },
      cache: memoryCache(JSON.stringify({ format: 2, records: bundledPlants })),
      bundled: vc31,
    });
    expect(newer.origin).toBe("cache");
    expect(newer.records).toHaveLength(42);
  });

  it("ignores a vc31 cache that matches the bundle counts but has no spot links", async () => {
    const bundledPlants = [
      {
        id: "red-yucca",
        common_name: "Red Yucca",
        photos: [
          { file: "red-yucca_11_planting.jpg", caption: "A planting", location_id: "red-yucca-3" },
          { file: "red-yucca_12_leaves.jpg", caption: "Leaves", location_id: "red-yucca-3" },
        ],
        locations: [
          { id: "red-yucca-3", lat: 31.89, lon: -110.95, note: "Quail Creek survey" },
          { id: "red-yucca-4", lat: 31.88, lon: -110.95 },
        ],
      },
    ];
    const vc31 = [
      {
        id: "red-yucca",
        common_name: "Red Yucca",
        photos: [
          { file: "red-yucca_11_planting.jpg", caption: "A planting" },
          { file: "red-yucca_12_leaves.jpg", caption: "Leaves" },
        ],
        locations: [
          { id: "red-yucca-3", lat: 31.89, lon: -110.95, note: "Quail Creek survey" },
          { id: "red-yucca-4", lat: 31.88, lon: -110.95 },
        ],
      },
    ];
    const cache = memoryCache(JSON.stringify(vc31));
    const failed = await loadRemoteCatalog({
      remote: true,
      supabaseUrl: projectUrl,
      anonKey: publishableKey,
      online: true,
      fetcher: async () => {
        throw new Error("network down");
      },
      cache,
      bundled: bundledPlants,
    });
    expect(failed.origin).toBe("bundle");
    expect(adaptCatalog(failed.records)[0]?.photos.map((photo) => photo.locationId)).toEqual([
      "red-yucca-3",
      "red-yucca-3",
    ]);
    expect(cache.writes).toEqual([]);

    const refreshed = await loadRemoteCatalog({
      remote: true,
      supabaseUrl: projectUrl,
      anonKey: publishableKey,
      online: true,
      fetcher: fetchRoutes({
        plants: jsonResponse([{ id: "red-yucca", common_name: "Red Yucca" }]),
        photos: jsonResponse([
          {
            id: "photo-11",
            plant_id: "red-yucca",
            file: "red-yucca_11_planting.jpg",
            caption: "A planting",
            sort_order: 1,
          },
          {
            id: "photo-12",
            plant_id: "red-yucca",
            file: "red-yucca_12_leaves.jpg",
            caption: "Leaves",
            sort_order: 2,
          },
        ]),
        locations: jsonResponse([
          {
            id: "red-yucca-3",
            plant_id: "red-yucca",
            lat: "31.89",
            lon: "-110.95",
            status: "approved",
            public_note: "Quail Creek survey",
          },
          {
            id: "red-yucca-4",
            plant_id: "red-yucca",
            lat: "31.88",
            lon: "-110.95",
            status: "approved",
          },
        ]),
        spots: jsonResponse([
          { photo_id: "photo-11", plant_id: "red-yucca", location_id: "red-yucca-3" },
          { photo_id: "photo-12", plant_id: "red-yucca", location_id: "red-yucca-3" },
        ]),
      }),
      cache,
      bundled: bundledPlants,
    });
    expect(refreshed.origin).toBe("remote");
    const stored = JSON.parse(cache.writes.at(-1) ?? "{}") as { format?: number; records?: unknown[] };
    expect(stored.format).toBeGreaterThan(0);
    expect(adaptCatalog(stored.records ?? [])[0]?.photos[0]?.locationId).toBe("red-yucca-3");

    const after = await loadRemoteCatalog({
      remote: true,
      supabaseUrl: projectUrl,
      anonKey: publishableKey,
      online: true,
      fetcher: async () => {
        throw new Error("network down");
      },
      cache,
      bundled: bundledPlants,
    });
    expect(after.origin).toBe("cache");
    expect(adaptCatalog(after.records)[0]?.photos[0]?.locationId).toBe("red-yucca-3");
  });

  it("fetches a valid catalog and keeps the yard chip", async () => {
    const seen: { url: string; headers: Record<string, string> }[] = [];
    const cache = memoryCache();
    const fetcher = fetchRoutes(
      {
        plants: jsonResponse(remoteRows().plants),
        photos: jsonResponse(remoteRows().photos),
        locations: jsonResponse(remoteRows().locations),
      },
      seen,
    );
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const result = await loadRemoteCatalog({
      remote: true,
      supabaseUrl: projectUrl,
      anonKey: publishableKey,
      online: true,
      fetcher,
      cache,
      bundled,
    });

    expect(warn).toHaveBeenCalledWith("QC.Catalog attempt=1 origin=remote");
    warn.mockRestore();
    expect(result.origin).toBe("remote");
    expect(result.savedNote).toBe(false);
    expect(cache.writes).toHaveLength(1);
    expect(cache.writes[0]).not.toContain("created_at");
    expect(cache.writes[0]).not.toContain("private_note");
    expect(cache.writes[0]).not.toContain("owner_ok_by");
    expect(seen).toHaveLength(4);
    for (const request of seen) {
      expect(request.headers).toEqual({
        apikey: publishableKey,
        Authorization: `Bearer ${publishableKey}`,
        Accept: "application/json",
      });
      expect(request.url.startsWith(projectUrl)).toBe(true);
    }
    const plants = adaptCatalog(result.records);
    expect(plants.map((plant) => plant.id)).toEqual(["ocotillo"]);
    expect(plants[0]?.locations).toEqual([
      expect.objectContaining({
        latitude: 31.89368,
        longitude: -110.943424,
        privateYard: true,
        note: "Quail Creek",
        pathName: "A private drive",
      }),
    ]);
    expect(plants[0]?.photos[0]?.file).toBe("ocotillo_1_habit.jpg");
  });

  it("asks the server for approved spots and public location columns only", async () => {
    const seen: { url: string; headers: Record<string, string> }[] = [];
    const fetcher = fetchRoutes(
      {
        plants: jsonResponse(remoteRows().plants),
        photos: jsonResponse(remoteRows().photos),
        locations: jsonResponse(remoteRows().locations),
      },
      seen,
    );
    const result = await loadRemoteCatalog({
      remote: true,
      supabaseUrl: projectUrl,
      anonKey: publishableKey,
      online: true,
      fetcher,
      cache: memoryCache(),
      bundled,
    });
    const locations = seen.map((request) => new URL(request.url)).find((url) => url.pathname.endsWith("/plant_locations"));
    expect(locations).toBeTruthy();
    expect(locations?.searchParams.get("status")).toBe("eq.approved");
    const select = locations?.searchParams.get("select") ?? "";
    const columns = select.split(",");
    expect(select).not.toBe("*");
    expect(columns).toEqual([
      "id",
      "plant_id",
      "lat",
      "lon",
      "accuracy",
      "recorded_on",
      "path_name",
      "path_name_note",
      "status",
      "private_yard",
      "species_unconfirmed",
      "public_note",
    ]);
    expect(columns).not.toEqual(expect.arrayContaining(["private_note", "owner_ok_by", "owner_ok_at"]));
    expect(adaptCatalog(result.records)[0]?.locations).toHaveLength(1);
  });

  it("uses the cache when the phone is offline and does not wipe it", async () => {
    const saved = currentCache(adaptReady("Cached Ocotillo"));
    const cache = memoryCache(saved);
    const fetcher = vi.fn();
    const result = await loadRemoteCatalog({
      remote: true,
      supabaseUrl: projectUrl,
      anonKey: publishableKey,
      online: false,
      fetcher,
      cache,
      bundled,
    });
    expect(fetcher).not.toHaveBeenCalled();
    expect(cache.writes).toEqual([]);
    expect(cache.text()).toBe(saved);
    expect(result.origin).toBe("cache");
    expect(result.savedNote).toBe(true);
    expect(adaptCatalog(result.records)[0]?.commonName).toBe("Cached Ocotillo");
    expect(adaptCatalog(result.records)[0]?.locations).toHaveLength(1);
  });

  it("names the on-phone list without saying saved, and hides that note after staging arrives", () => {
    expect(SAVED_PLANTS_NOTE).toBe("Showing plants stored on this phone");
    expect(SAVED_PLANTS_NOTE.toLowerCase()).not.toContain("saved");
    const note = readFileSync(path.join(process.cwd(), "src/components/SavedPlantsNote.tsx"), "utf8");
    expect(note).toContain("accessibilityLabel={SAVED_PLANTS_NOTE}");
    expect(note).not.toMatch(/Showing saved/i);
    const screens = ["index.tsx", "browse.tsx", "favorites.tsx", "map.tsx", "plant/[id].tsx"];
    for (const screen of screens) {
      const file = screen.startsWith("plant/")
        ? path.join(process.cwd(), "src/app", screen)
        : path.join(process.cwd(), "src/app/(tabs)", screen);
      expect(readFileSync(file, "utf8")).not.toMatch(/Showing saved/i);
    }

    const waiting = reduceCatalogPublish(initialCatalogPublish(true, bundledPlants), { type: "timeout" });
    expect(waiting.savedNote).toBe(true);
    expect(waiting.plants.map((plant) => plant.id)).toEqual(bundledPlants.map((plant) => plant.id));
    const staging = bundledPlants.map((plant) =>
      plant.id === "ocotillo" ? { ...plant, commonName: "Staging Ocotillo" } : plant,
    );
    const arrived = reduceCatalogPublish(waiting, { type: "resolved", plants: staging, savedNote: false });
    expect(arrived.savedNote).toBe(false);
    expect(arrived.plants.find((plant) => plant.id === "ocotillo")?.commonName).toBe("Staging Ocotillo");
  });

  it("does not put the word staging in any user-facing string", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      await loadRemoteCatalog({
        remote: true,
        supabaseUrl: projectUrl,
        anonKey: publishableKey,
        online: false,
        fetcher: vi.fn(),
        cache: memoryCache(null),
        bundled,
      });
      expect(warn).toHaveBeenCalled();
      const line = String(warn.mock.calls[0]?.[0]);
      expect(line.toLowerCase()).not.toContain("staging");
      expect(line).toContain(SAVED_PLANTS_NOTE);
    } finally {
      warn.mockRestore();
    }
    expect(userFacingStagingHits()).toEqual([]);
  });

  it("logs a staging failure without keys or secret URLs", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const secret = ["sb", "_", "sec", "ret", "_do_not_log"].join("");
    try {
      const result = await loadRemoteCatalog({
        remote: true,
      supabaseUrl: projectUrl,
        anonKey: publishableKey,
        online: true,
        fetcher: fetchRoutes({
          plants: new Error(`get ${projectUrl}/rest/v1/plants?apikey=${secret} failed`),
          photos: jsonResponse([]),
          locations: jsonResponse([]),
        }),
        cache: memoryCache(null),
        bundled,
      });
      expect(result.savedNote).toBe(true);
      expect(result.origin).toBe("bundle");
      expect(warn).toHaveBeenCalledTimes(1);
      const line = String(warn.mock.calls[0]?.[0]);
      expect(line).toContain("QC.Catalog");
      expect(line).toContain("timeout=false");
      expect(line).toContain("Error:");
      expect(line).not.toContain(secret);
      expect(line).not.toContain("supabase.co");
      expect(line).not.toContain(publishableKey);
    } finally {
      warn.mockRestore();
    }
  });

  it("keeps Desert Thorn-apple when a location says species_unconfirmed", async () => {
    const result = await loadRemoteCatalog({
      remote: true,
      supabaseUrl: projectUrl,
      anonKey: publishableKey,
      online: true,
      fetcher: fetchRoutes({
        plants: jsonResponse([
          {
            id: "sacred-datura",
            common_name: "Desert Thorn-apple",
            caution: "DANGER: All parts are poisonous.",
            daily_facts: ["A desert fact."],
          },
        ]),
        photos: jsonResponse([
          {
            id: "photo-1",
            plant_id: "sacred-datura",
            file: "sacred-datura_2_flower.jpg",
            caption: "Desert Thorn-apple: a close look at the flowers",
            sort_order: 0,
          },
        ]),
        locations: jsonResponse([
          {
            id: "sacred-datura-1",
            plant_id: "sacred-datura",
            lat: "31.891514",
            lon: "-110.957778",
            status: "approved",
            species_unconfirmed: false,
          },
          {
            id: "lantana-1",
            plant_id: "missing-plant",
            lat: "31.1",
            lon: "-110.1",
            status: "approved",
            species_unconfirmed: true,
          },
        ]),
      }),
      cache: memoryCache(null),
      bundled,
    });
    expect(result.origin).toBe("remote");
    const plants = adaptCatalog(result.records);
    expect(plants.map((plant) => plant.id)).toEqual(["sacred-datura"]);
    expect(plants[0]?.commonName).toBe("Desert Thorn-apple");
    expect(plants[0]?.caution?.level).toBe("danger");
  });

  it("keeps the cache when the fetch fails", async () => {
    const saved = currentCache(adaptReady("Cached Ocotillo"));
    const cache = memoryCache(saved);
    const result = await loadRemoteCatalog({
      remote: true,
      supabaseUrl: projectUrl,
      anonKey: publishableKey,
      online: true,
      fetcher: fetchRoutes({
        plants: new Error("network down"),
        photos: jsonResponse([]),
        locations: jsonResponse([]),
      }),
      cache,
      bundled,
    });
    expect(result.origin).toBe("cache");
    expect(result.savedNote).toBe(true);
    expect(cache.writes).toEqual([]);
    expect(adaptCatalog(result.records)[0]?.commonName).toBe("Cached Ocotillo");
  });

  it("keeps the cache when the payload is malformed", async () => {
    const saved = currentCache(adaptReady("Cached Ocotillo"));
    const cache = memoryCache(saved);
    const result = await loadRemoteCatalog({
      remote: true,
      supabaseUrl: projectUrl,
      anonKey: publishableKey,
      online: true,
      fetcher: fetchRoutes({
        plants: jsonResponse([{ id: "ocotillo" }]),
        photos: jsonResponse(remoteRows().photos),
        locations: jsonResponse(remoteRows().locations),
      }),
      cache,
      bundled,
    });
    expect(result.origin).toBe("cache");
    expect(cache.writes).toEqual([]);
    expect(adaptCatalog(result.records)[0]?.locations).toHaveLength(1);
  });

  it("keeps the cache when a table comes back partial", async () => {
    const saved = currentCache(adaptReady("Cached Ocotillo"));
    const cache = memoryCache(saved);
    const result = await loadRemoteCatalog({
      remote: true,
      supabaseUrl: projectUrl,
      anonKey: publishableKey,
      online: true,
      fetcher: fetchRoutes({
        plants: jsonResponse(remoteRows().plants),
        photos: jsonResponse(remoteRows().photos),
        locations: jsonResponse({ message: "truncated" }),
      }),
      cache,
      bundled,
    });
    expect(result.origin).toBe("cache");
    expect(result.savedNote).toBe(true);
    expect(cache.writes).toEqual([]);
    expect(cache.text()).toBe(saved);
    expect(adaptCatalog(result.records)[0]?.locations[0]?.latitude).toBe(31.2);
  });

  it("uses the bundled catalog when there is no cache", async () => {
    const cache = memoryCache(null);
    const result = await loadRemoteCatalog({
      remote: true,
      supabaseUrl: projectUrl,
      anonKey: "",
      online: true,
      fetcher: vi.fn(),
      cache,
      bundled,
    });
    expect(result.origin).toBe("bundle");
    expect(result.savedNote).toBe(true);
    expect(cache.writes).toEqual([]);
    const plants = adaptCatalog(result.records);
    expect(plants[0]?.id).toBe("bundled-ocotillo");
    expect(plants[0]?.locations).toHaveLength(1);
  });

  it("leaves the bundled catalog in place when staging is off", async () => {
    const cache = memoryCache(JSON.stringify(adaptReady("Cached Ocotillo")));
    const fetcher = vi.fn();
    const result = await loadRemoteCatalog({
      remote: false,
      supabaseUrl: projectUrl,
      anonKey: publishableKey,
      online: true,
      fetcher,
      cache,
      bundled,
    });
    expect(fetcher).not.toHaveBeenCalled();
    expect(cache.writes).toEqual([]);
    expect(result.savedNote).toBe(false);
    expect(result.origin).toBe("bundle");
    expect(adaptCatalog(result.records)[0]?.id).toBe("bundled-ocotillo");
  });

  it("requests the bundled sacred-datura photo by its id during a staging list", () => {
    const datura = withRemotePhotos(adaptCatalog(catalog), projectUrl).find((plant) => plant.id === "sacred-datura");
    expect(datura?.commonName).toBe("Desert Thorn-apple");
    expect(datura?.photos[0]?.file).toBe("sacred-datura_2_flower.jpg");
    expect(datura?.photos[0]?.remoteUri).toBe(
      plantPhotoPublicUrl(projectUrl, "sacred-datura", "sacred-datura_2_flower.jpg"),
    );
    expect(datura?.photos[0]?.remoteUri).not.toContain("thorn-apple");
    const row = readFileSync(path.join(process.cwd(), "src/components/PlantRow.tsx"), "utf8");
    expect(row).toContain("const photo = plant.photos[0]");
    expect(row).toContain("remoteUri={photo.remoteUri}");
  });

  it("logs a timeout separately from a fetch error", () => {
    const line = stagingFailureLine(true, new Error("Staging catalog was still loading."));
    expect(line).toContain("QC.Catalog");
    expect(line).toContain("timeout=true");
    expect(line).toContain("Error:");
    expect(line).toContain("Staging catalog was still loading.");
  });

  it("falls back from a remote photo to a bundled file", () => {
    expect(choosePlantImage({ remoteUri: "https://example.test/a.jpg", remoteFailed: false, bundled: true })).toBe(
      "remote",
    );
    expect(choosePlantImage({ remoteUri: "https://example.test/a.jpg", remoteFailed: true, bundled: true })).toBe(
      "bundled",
    );
    expect(choosePlantImage({ remoteUri: undefined, remoteFailed: false, bundled: true })).toBe("bundled");
    expect(choosePlantImage({ remoteUri: "https://example.test/a.jpg", remoteFailed: true, bundled: false })).toBe(
      "missing",
    );
  });

  it("allows the public staging URL in eas.json even when the checkout path contains /src/", () => {
    const root = "/home/dev/src/quail-creek-plants";
    const easFile = path.join(root, "eas.json");
    expect(easFile.includes(`${path.sep}src${path.sep}`)).toBe(true);
    expect(catalogHostAllowed(root, easFile, projectUrl)).toBe(true);
    expect(catalogHostAllowed(root, easFile, productionProjectUrl)).toBe(true);
    expect(catalogHostAllowed(root, path.join(root, "src", "app.json"), projectUrl)).toBe(false);
    expect(catalogHostAllowed(root, path.join(root, "scripts", "seed.sql"), productionProjectUrl)).toBe(false);
    expect(catalogHostAllowed(root, path.join(root, "package.json"), projectUrl)).toBe(false);
  });

  it("keeps service keys and production projects out of the app", () => {
    const roots = ["src", "scripts", "app.json", "eas.json", "package.json"].map((name) =>
      path.join(process.cwd(), name),
    );
    const offenders: string[] = [];
    for (const file of filesIn(roots)) {
      if (file.endsWith(".test.ts")) continue;
      const text = readFileSync(file, "utf8");
      const secretWord = ["sb", "_", "sec", "ret"].join("");
      if (text.includes(secretWord) || /service_role|SUPABASE_SERVICE_ROLE/.test(text)) offenders.push(file);
      const hosts = text.match(/https:\/\/[a-z0-9]+\.supabase\.co/g) ?? [];
      for (const host of hosts) {
        if (!catalogHostAllowed(process.cwd(), file, host)) offenders.push(`${file} ${host}`);
      }
    }
    expect(offenders).toEqual([]);
    const scrubber = readFileSync(path.join(process.cwd(), "src/services/remoteCatalog.ts"), "utf8");
    expect(scrubber.includes(["sb", "_", "sec", "ret"].join(""))).toBe(false);
    expect(scrubber).toContain('.join("")');
    expect(scrubber).not.toContain("hygtvkiwgcqxmzxjvpwl");

    const easText = readFileSync(path.join(process.cwd(), "eas.json"), "utf8");
    const eas = JSON.parse(easText.replace(/^\s*\/\/.*$/gm, "")) as {
      build: {
        staging: { environment?: string; env?: Record<string, string> };
        "staging-ios"?: { environment?: string; env?: Record<string, string> };
        production?: { env?: Record<string, string> };
        "ios-store"?: { environment?: string; env?: Record<string, string> };
        "play-store"?: {
          distribution?: string;
          environment?: string;
          android?: { buildType?: string };
          env?: Record<string, string>;
        };
      };
    };
    const stagingProject = "https://hygtvkiwgcqxmzxjvpwl.supabase.co";
    const productionProject = "https://uagcaktdfuydmthawjig.supabase.co";
    const stagingCatalog = readCatalogEnv({
      EXPO_PUBLIC_CATALOG_SOURCE: eas.build.staging.env?.EXPO_PUBLIC_CATALOG_SOURCE,
      EXPO_PUBLIC_SUPABASE_URL: eas.build.staging.env?.EXPO_PUBLIC_SUPABASE_URL,
      EXPO_PUBLIC_SUPABASE_ANON_KEY: "publishable-from-eas-environment",
    });
    expect(eas.build.staging.environment).toBe("preview");
    expect(eas.build.staging.env).toEqual({
      EXPO_PUBLIC_CATALOG_SOURCE: "staging",
      EXPO_PUBLIC_SUPABASE_URL: stagingProject,
      ORG_GRADLE_PROJECT_reactNativeArchitectures: "armeabi-v7a,arm64-v8a,x86,x86_64",
    });
    expect(eas.build["staging-ios"]?.env?.ORG_GRADLE_PROJECT_reactNativeArchitectures).toBeUndefined();
    expect(stagingCatalog).toEqual({
      remote: true,
      supabaseUrl: stagingProject,
      anonKey: "publishable-from-eas-environment",
    });
    expect(eas.build["staging-ios"]?.environment).toBe("preview");
    expect(eas.build["staging-ios"]?.env).toEqual({
      EXPO_PUBLIC_CATALOG_SOURCE: "staging",
      EXPO_PUBLIC_SUPABASE_URL: stagingProject,
    });
    expect(JSON.stringify(eas)).not.toContain("EXPO_PUBLIC_SUPABASE_ANON_KEY");
    expect(JSON.stringify(eas.build.production)).not.toContain(stagingProject);
    expect(JSON.stringify(eas.build["ios-store"])).not.toContain(stagingProject);
    expect(JSON.stringify(eas.build["play-store"])).not.toContain(stagingProject);
    expect(eas.build.production?.env?.EXPO_PUBLIC_CATALOG_SOURCE).not.toBe("staging");
    expect(eas.build.production?.env?.EXPO_PUBLIC_SUPABASE_URL).toBeUndefined();
    expect(eas.build["ios-store"]?.environment).toBe("production");
    expect(eas.build["ios-store"]?.env?.EXPO_PUBLIC_CATALOG_SOURCE).toBe("remote");
    expect(eas.build["ios-store"]?.env?.EXPO_PUBLIC_SUPABASE_URL).toBe(productionProject);
    expect(eas.build["play-store"]).toEqual({
      distribution: "store",
      environment: "production",
      env: {
        EXPO_PUBLIC_CATALOG_SOURCE: "remote",
        EXPO_PUBLIC_SUPABASE_URL: "https://uagcaktdfuydmthawjig.supabase.co",
      },
      android: { buildType: "app-bundle" },
    });
    const script = JSON.parse(readFileSync(path.join(process.cwd(), "package.json"), "utf8")) as {
      scripts: Record<string, string>;
    };
    expect(script.scripts["export-photos"]).toContain("scripts/export-photos.mjs");
  });
});

describe("catalog revision", () => {
  it("keeps a cached catalog when the server revision matches, even if a pin moved and the counts did not", async () => {
    const records = [
      {
        id: "ocotillo",
        common_name: "Ocotillo",
        photos: [{ file: "ocotillo.jpg", caption: "Habit" }],
        locations: [{ id: "spot-1", lat: 31.891, lon: -110.94 }],
      },
    ];
    const cache = memoryCache(JSON.stringify({ format: 2, revision: 4, records }));
    const seen: string[] = [];
    const result = await loadRemoteCatalog({
      remote: true,
      supabaseUrl: projectUrl,
      anonKey: publishableKey,
      online: true,
      fetcher: async (url) => {
        seen.push(new URL(url).pathname);
        if (url.includes("catalog_settings")) {
          return new Response(JSON.stringify([{ catalog_revision: 4 }]), { status: 200 });
        }
        throw new Error("full catalog should not be downloaded");
      },
      cache,
      bundled: [
        {
          id: "ocotillo",
          common_name: "Ocotillo",
          photos: [{ file: "ocotillo.jpg", caption: "Habit" }],
          locations: [{ id: "spot-1", lat: 31.89, lon: -110.94 }],
        },
      ],
    });
    expect(result.origin).toBe("remote");
    expect(result.savedNote).toBe(false);
    expect(adaptCatalog(result.records)[0]?.locations[0]?.latitude).toBeCloseTo(31.891, 5);
    expect(seen.some((path) => path.endsWith("/plant_locations"))).toBe(false);
    expect(cache.writes).toEqual([]);
  });

  it("downloads again when the revision changes and the plant and photo counts do not", async () => {
    const cached = [
      {
        id: "ocotillo",
        common_name: "Ocotillo",
        photos: [{ file: "ocotillo.jpg", caption: "Habit" }],
        locations: [{ id: "spot-1", lat: 31.89, lon: -110.94 }],
      },
    ];
    const cache = memoryCache(JSON.stringify({ format: 2, revision: 4, records: cached }));
    const result = await loadRemoteCatalog({
      remote: true,
      supabaseUrl: projectUrl,
      anonKey: publishableKey,
      online: true,
      fetcher: async (url) => {
        if (url.includes("catalog_settings")) {
          return new Response(JSON.stringify([{ catalog_revision: 5 }]), { status: 200 });
        }
        if (url.includes("/plants")) return new Response(JSON.stringify([{ id: "ocotillo", common_name: "Ocotillo" }]), { status: 200 });
        if (url.includes("/photos")) {
          return new Response(JSON.stringify([{ id: "photo-1", plant_id: "ocotillo", file: "ocotillo.jpg", caption: "Habit", sort_order: 1 }]), { status: 200 });
        }
        if (url.includes("/plant_locations")) {
          return new Response(
            JSON.stringify([{ id: "spot-1", plant_id: "ocotillo", lat: "31.891", lon: "-110.94", status: "approved" }]),
            { status: 200 },
          );
        }
        return new Response(JSON.stringify([]), { status: 200 });
      },
      cache,
      bundled: cached,
    });
    expect(result.origin).toBe("remote");
    expect(adaptCatalog(result.records)[0]?.locations[0]?.latitude).toBeCloseTo(31.891, 5);
    const stored = JSON.parse(cache.writes.at(-1) ?? "{}") as { revision?: number };
    expect(stored.revision).toBe(5);
  });

  it("keeps a revisioned cache offline when the bundle still has the old pin", async () => {
    const cached = [
      {
        id: "ocotillo",
        common_name: "Ocotillo",
        photos: [{ file: "ocotillo.jpg", caption: "Habit" }],
        locations: [{ id: "spot-1", lat: 31.891, lon: -110.94 }],
      },
    ];
    const bundledOld = [
      {
        id: "ocotillo",
        common_name: "Ocotillo",
        photos: [{ file: "ocotillo.jpg", caption: "Habit" }],
        locations: [{ id: "spot-1", lat: 31.89, lon: -110.94 }],
      },
    ];
    const result = await loadRemoteCatalog({
      remote: true,
      supabaseUrl: projectUrl,
      anonKey: publishableKey,
      online: true,
      fetcher: async () => {
        throw new Error("offline");
      },
      cache: memoryCache(JSON.stringify({ format: 2, revision: 5, records: cached })),
      bundled: bundledOld,
    });
    expect(result.origin).toBe("cache");
    expect(adaptCatalog(result.records)[0]?.locations[0]?.latitude).toBeCloseTo(31.891, 5);
  });
});

function currentCache(records: unknown[]) {
  return JSON.stringify({ format: 2, records });
}

function adaptReady(name: string) {
  return [
    {
      id: "cached-plant",
      common_name: name,
      locations: [{ lat: 31.2, lon: -110.2, private_yard: false }],
      photos: [{ file: "ocotillo_1_habit.jpg", caption: "Habit" }],
    },
  ];
}

function filesIn(entries: string[]): string[] {
  const files: string[] = [];
  for (const entry of entries) {
    const info = statSync(entry);
    if (info.isFile()) {
      files.push(entry);
      continue;
    }
    for (const name of readdirSync(entry)) {
      if (name === "node_modules" || name === ".expo") continue;
      files.push(...filesIn([path.join(entry, name)]));
    }
  }
  return files;
}
