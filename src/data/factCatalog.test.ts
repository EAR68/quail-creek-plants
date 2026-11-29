import { createRequire, Module } from "node:module";

import { describe, expect, it, vi } from "vitest";

import { openPlantDetails, plantDetailsHref } from "@/components/plantDetails";
import { adaptCatalog } from "@/data/adaptPlant";
import { dailyFactEntries, factOfTheDay } from "@/data/dailyFact";
import { plantNamedOnCard } from "@/data/factCardOpen";
import catalog from "../../catalog/plants.json";

const { push } = vi.hoisted(() => ({ push: vi.fn() }));

vi.mock("expo-router", () => ({
  router: { push },
}));

const plants = adaptCatalog(catalog);
const facts = dailyFactEntries(plants);

describe("bundled facts and See this plant", () => {
  it("fails if any fact references a plant that is missing or renamed", () => {
    const missing = facts.flatMap((fact) => {
      const plant = plants.find((item) => item.id === fact.plantId);
      if (plant && plant.commonName === fact.commonName) return [];
      return [`${fact.plantId} | ${fact.commonName}`];
    });
    expect(missing).toEqual([]);
    expect(plants.map((plant) => plant.id).sort()).toEqual([
      "autumn-sage",
      "baja-fairy-duster",
      "beaked-yucca",
      "blue-grama",
      "bottlebrush",
      "buffelgrass",
      "chain-fruit-cholla",
      "creosote-bush",
      "date-palm",
      "desert-broom",
      "desert-ironwood",
      "elephant-bush",
      "engelmann-prickly-pear",
      "fishhook-barrel",
      "hopbush",
      "jojoba",
      "juniper",
      "lantana",
      "live-oak",
      "mediterranean-fan-palm",
      "mexican-bird-of-paradise",
      "mexican-fan-palm",
      "mulga",
      "ocotillo",
      "olive",
      "palo-verde",
      "parrys-agave",
      "pencil-cholla",
      "pink-muhly",
      "purple-leaf-plum",
      "red-bird-of-paradise",
      "red-yucca",
      "resin-spurge",
      "rosemary",
      "sacred-datura",
      "saguaro",
      "santa-rita-prickly-pear",
      "slipper-plant",
      "tecoma-orange-jubilee",
      "texas-ebony",
      "texas-olive",
      "texas-sage",
      "threadleaf-groundsel",
      "velvet-mesquite",
    ]);
  });

  it("resolves every real fact to that plant and keeps its id in the route", () => {
    const today = factOfTheDay(plants, new Date("2026-10-25T19:00:00.000Z"));
    expect(today?.plantId).toBe("bottlebrush");
    expect(today?.commonName).toBe("Bottlebrush");
    expect(today?.text).toBe(
      "Bottlebrush flowers are mostly long red stamens, which is what makes them look like a brush.",
    );

    for (const fact of facts) {
      const opened = plantNamedOnCard(fact, plants);
      expect(opened?.id).toBe(fact.plantId);
      expect(opened?.commonName).toBe(fact.commonName);

      push.mockClear();
      openPlantDetails(fact.plantId, fact.commonName);
      const href = push.mock.calls[0]?.[0];
      expect(typeof href).toBe("string");
      expect(href).toContain(`/plant/${fact.plantId}`);
      expect(String(href)).not.toMatch(/[()]/);
    }
  });

  it("does not open Lantana, or any other plant, when the fact's plant is absent", () => {
    const fact = facts.find((item) => item.text.includes("plebeian sphinx moth"));
    expect(fact?.plantId).toBe("tecoma-orange-jubilee");
    const without = plants.filter((plant) => plant.id !== fact?.plantId);
    expect(plantNamedOnCard(fact!, without)).toBeUndefined();
    expect(plantNamedOnCard({ plantId: fact!.plantId, commonName: "Lantana" }, plants)).toBeUndefined();
    expect(plantNamedOnCard({ plantId: "lantana", commonName: fact!.commonName }, plants)).toBeUndefined();

    push.mockClear();
    openPlantDetails(fact!.plantId, fact!.commonName);
    const href = String(push.mock.calls[0]?.[0]);
    expect(href).not.toContain("lantana");
  });

  it("keeps every real fact id in the route expo-router stores", () => {
    const loaded = loadRouter();
    for (const fact of facts) {
      const href = plantDetailsHref(fact.plantId, fact.commonName);
      const state = loaded.getStateFromPath(href, loaded.nav);
      const focused = focusRoute(state);
      expect(focused?.params?.id).toBe(fact.plantId);
      expect(focused?.params?.name).toBe(fact.commonName);
      expect(focused?.path).toContain(`/plant/${fact.plantId}`);
      const again = loaded.getStateFromPath(focused?.path ?? "", loaded.nav);
      expect(focusRoute(again)?.params?.id).toBe(fact.plantId);
    }

    const broken = `/plant/tecoma-orange-jubilee?name=${encodeURIComponent("Orange Jubilee (Orange Bells)")}`;
    const stripped = loaded.getStateFromPath(broken, loaded.nav);
    expect(focusRoute(stripped)?.path).toBe("/plant");
    expect(focusRoute(loaded.getStateFromPath("/plant", loaded.nav))?.name).toBe("+not-found");
  });
});

type RouteState = {
  routes: { name: string; path?: string; params?: { id?: string; name?: string }; state?: RouteState }[];
  index?: number;
};

function focusRoute(state: RouteState | undefined): { name: string; path?: string; params?: { id?: string; name?: string } } | undefined {
  if (!state) return undefined;
  const route = state.routes[state.index ?? state.routes.length - 1];
  if (!route) return undefined;
  return route.state ? focusRoute(route.state) : route;
}

function loadRouter(): {
  getStateFromPath: (path: string, options: unknown) => RouteState | undefined;
  nav: unknown;
} {
  const require = createRequire(import.meta.url);
  const runtime = Module as unknown as { _load: (request: string, parent: unknown, isMain: boolean) => unknown };
  const original = runtime._load;
  runtime._load = function (request: string, parent: unknown, isMain: boolean) {
    if (request === "react-native") {
      return { Platform: { OS: "android", select: (options: { android?: unknown }) => options.android } };
    }
    return original(request, parent, isMain);
  };
  try {
    const { getRoutes } = require("expo-router/build/getRoutes") as {
      getRoutes: (context: { keys: () => string[] }, options: unknown) => unknown;
    };
    const { getReactNavigationConfig } = require("expo-router/build/getReactNavigationConfig") as {
      getReactNavigationConfig: (routes: unknown, metaOnly: boolean) => object;
    };
    const { getStateFromPath } = require("expo-router/build/fork/getStateFromPath") as {
      getStateFromPath: (path: string, options: unknown) => RouteState | undefined;
    };
    const keys = [
      "./(tabs)/_layout.tsx",
      "./(tabs)/browse.tsx",
      "./(tabs)/favorites.tsx",
      "./(tabs)/index.tsx",
      "./(tabs)/map.tsx",
      "./_layout.tsx",
      "./about.tsx",
      "./plant/[id].tsx",
    ];
    const context = Object.assign(() => ({ default: () => null }), { keys: () => keys });
    const routes = getRoutes(context, {
      ignoreRequireErrors: true,
      internal_stripLoadRoute: true,
      ignoreEntryPoints: true,
    });
    const inner = getReactNavigationConfig(routes, true);
    return { getStateFromPath, nav: { screens: { __root: { path: "", ...inner } } } };
  } finally {
    runtime._load = original;
  }
}
