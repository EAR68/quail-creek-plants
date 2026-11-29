import path from "node:path";
import { pathToFileURL } from "node:url";

import { describe, expect, it } from "vitest";

describe("production migration rehearsal", () => {
  it("applies migrations 1 through 5 and undoes them on a production-like database", async () => {
    const scriptPath = path.join(process.cwd(), "scripts/staging/prod-migration-rehearsal.mjs");
    const mod = await import(pathToFileURL(scriptPath).href);
    const result = await mod.rehearse();
    expect(result.revisionAdded).toBe(true);
    expect(result.replacedExistingView).toBe(true);
    expect(result.keptLocationId).toBe(true);
    expect(result.alteredEmptyReleases).toBe(true);
    expect(result.before).toEqual({ plants: 1, photos: 1, approvedLocations: 1 });
    expect(result.restored).toMatchObject({
      photos_id: "uuid",
      plants_id: "text",
      locations_id: "text",
      field_admin: null,
      photo_spots: null,
      revision: null,
    });
  });
});
