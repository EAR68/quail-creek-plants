import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { importCatalog, parseImportArgs } from "./importCatalog.ts";

const databaseUrl = process.env.DATABASE_URL?.trim();
if (!databaseUrl) {
  console.error(
    "There is no database yet. Set DATABASE_URL when a Postgres database is ready. Nothing is downloaded or deployed.",
  );
  process.exit(1);
}

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const args = parseImportArgs(process.argv.slice(2), path.join(root, "catalog", "plants.json"));
const catalog = JSON.parse(readFileSync(args.source, "utf8"));
const client = new pg.Client({ connectionString: databaseUrl });
await client.connect();
try {
  const counts = await importCatalog(client, catalog, {
    statusWhenMissing: "pending",
    approveIds: args.approve,
    approveAllNonYard: args.approveAllNonYard,
    clearYardIds: args.clearYard,
  });
  console.log(
    `Imported ${counts.plants} plants, ${counts.photos} photos, and ${counts.locations} spots.`,
  );
} finally {
  await client.end();
}
