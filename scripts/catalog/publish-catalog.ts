import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { publishCatalog } from "./publishCatalog.ts";

const databaseUrl = process.env.DATABASE_URL?.trim();
if (!databaseUrl) {
  console.error(
    "There is no database yet. Set DATABASE_URL when a Postgres database is ready. Nothing is downloaded or deployed.",
  );
  process.exit(1);
}

const byFlag = process.argv.find((arg) => arg.startsWith("--by="));
const publishedBy = byFlag ? byFlag.slice("--by=".length) : process.env.CATALOG_PUBLISHED_BY ?? "";
if (!publishedBy.trim()) {
  console.error('Add your name, for example: --by="Eric Rosenberg"');
  process.exit(1);
}

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const outFlag = process.argv.find((arg) => arg.startsWith("--out="));
const photoFlag = process.argv.find((arg) => arg.startsWith("--photos="));
const outDir = outFlag ? outFlag.slice("--out=".length) : path.join(root, "catalog", "releases");
const photoRoot = photoFlag ? photoFlag.slice("--photos=".length) : path.join(root, "assets", "photos");

const client = new pg.Client({ connectionString: databaseUrl });
await client.connect();
try {
  const release = await publishCatalog(client, {
    outDir,
    publishedBy,
    readPhoto: (file) => readFileSync(path.join(photoRoot, file)),
  });
  console.log(`Wrote public catalog version ${release.version} to ${release.outDir}.`);
} finally {
  await client.end();
}
