// Read-only before/after capture of the vc45 catalog requests.
// Do not run this until Eric approves applying the community migration.
//
//   SUPABASE_URL=... SUPABASE_ANON_KEY=... node scripts/staging/community-groundwork-verify.mjs before
//   SUPABASE_URL=... SUPABASE_ANON_KEY=... node scripts/staging/community-groundwork-verify.mjs after
//   node scripts/staging/community-groundwork-verify.mjs diff
//
// Snapshots land in scripts/staging/community-groundwork-snapshots/<label>.json

import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";

const PLANT_COLUMNS = [
  "id",
  "common_name",
  "other_names",
  "scientific_name",
  "family",
  "native_status",
  "id_confidence",
  "id_notes",
  "bloom_season",
  "wildlife_value",
  "care_notes",
  "safety_notes",
  "fun_facts",
  "daily_facts",
  "description",
  "invasive_notes",
  "edibility_people",
  "toxicity_people",
  "toxicity_dogs",
  "seasonal_calendar",
  "life_cycle",
  "uses_human",
  "uses_wildlife",
  "history",
  "sources",
  "category",
  "life_cycle_type",
  "summary",
  "caution",
  "look_closer",
];
const PHOTO_COLUMNS = ["id", "plant_id", "file", "caption", "sort_order"];
const LOCATION_COLUMNS = [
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
];
const PHOTO_SPOT_COLUMNS = ["photo_id", "location_id"];

export function vc45Requests(origin) {
  const root = origin.replace(/\/$/, "");
  const table = (name, columns, order, extra) => {
    const url = new URL(`/rest/v1/${name}`, root);
    url.searchParams.set("select", columns.join(","));
    url.searchParams.set("order", order);
    if (extra) url.searchParams.set(extra[0], extra[1]);
    return url.toString();
  };
  return [
    ["plants", table("plants", PLANT_COLUMNS, "id.asc")],
    ["photos", table("photos", PHOTO_COLUMNS, "sort_order.asc")],
    ["plant_locations", table("plant_locations", LOCATION_COLUMNS, "id.asc", ["status", "eq.approved"])],
    ["photo_spots", table("photo_spots", PHOTO_SPOT_COLUMNS, "photo_id.asc")],
    ["catalog_settings", (() => {
      const url = new URL("/rest/v1/catalog_settings", root);
      url.searchParams.set("select", "catalog_revision");
      return url.toString();
    })()],
  ];
}

const snapshotDir = path.join(process.cwd(), "scripts/staging/community-groundwork-snapshots");

async function capture(label) {
  const origin = process.env.SUPABASE_URL;
  const anonKey = process.env.SUPABASE_ANON_KEY;
  if (!origin || !anonKey) throw new Error("Set SUPABASE_URL and SUPABASE_ANON_KEY. This script only reads.");
  const headers = { apikey: anonKey, Authorization: `Bearer ${anonKey}`, Accept: "application/json" };
  const body = {};
  for (const [name, url] of vc45Requests(origin)) {
    const response = await fetch(url, { headers });
    const text = await response.text();
    body[name] = { status: response.status, url, body: text };
    if (!response.ok) throw new Error(`${name} returned ${response.status}`);
  }
  await mkdir(snapshotDir, { recursive: true });
  await writeFile(path.join(snapshotDir, `${label}.json`), JSON.stringify(body, null, 2));
}

async function diff() {
  const before = JSON.parse(await readFile(path.join(snapshotDir, "before.json"), "utf8"));
  const after = JSON.parse(await readFile(path.join(snapshotDir, "after.json"), "utf8"));
  const changes = [];
  for (const name of Object.keys(before)) {
    if (before[name].body !== after[name]?.body || before[name].status !== after[name]?.status) {
      changes.push(name);
    }
  }
  if (changes.length) {
    console.error(`Catalog reads changed: ${changes.join(", ")}`);
    process.exitCode = 1;
    return;
  }
  console.log("Catalog reads match.");
}

const invoked = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (invoked) {
  const command = process.argv[2];
  if (command === "before" || command === "after") await capture(command);
  else if (command === "diff") await diff();
  else {
    console.error("Use before, after, or diff.");
    process.exitCode = 1;
  }
}
