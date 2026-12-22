import fs from "node:fs";
import { configureCategorySkuCodes, type CategorySkuProposal } from "../services/categorySkuConfiguration";
import * as sqliteSchema from "../db/schema.sqlite";
import * as postgresSchema from "../db/schema.postgres";
import { getDatabaseConfig } from "../db/config";
import Database from "better-sqlite3";
import { drizzle as sqliteDrizzle } from "drizzle-orm/better-sqlite3";
import { drizzle as postgresDrizzle } from "drizzle-orm/node-postgres";
import pg from "pg";

async function main() {
  const args = process.argv.slice(2);
  if (args.length < 1 || args.length > 2 || (args[1] !== undefined && args[1] !== "--apply")) throw new Error("Usage: configureCategorySkuCodes <reviewed-proposal.json> [--apply]");
  const proposal = JSON.parse(fs.readFileSync(args[0], "utf8")) as CategorySkuProposal;
  // Explicit invocation only. No startup hook, automatic seed, or Product write.
  // Deliberately do not use createDatabaseRuntime: its SQLite startup migrations/backfills
  // must never be a hidden side effect of this dry-run/import tool.
  const config = getDatabaseConfig();
  if (config.driver === "sqlite") {
    const sqlite = new Database(config.sqliteUrl, { fileMustExist: true });
    try { console.log(JSON.stringify(await configureCategorySkuCodes(sqliteDrizzle(sqlite, { schema: sqliteSchema }), sqliteSchema, "sqlite", proposal, args[1] === "--apply"))); }
    finally { sqlite.close(); }
  } else {
    const connectionString = config.driver === "supabase-postgres" ? process.env.SUPABASE_DATABASE_URL : process.env.DATABASE_URL;
    if (!connectionString) throw new Error("Database configuration required");
    const pool = new pg.Pool({ connectionString, max: 1, connectionTimeoutMillis: 5000 });
    try { console.log(JSON.stringify(await configureCategorySkuCodes(postgresDrizzle(pool, { schema: postgresSchema }), postgresSchema, config.driver, proposal, args[1] === "--apply"))); }
    finally { await pool.end(); }
  }
}
main().catch(() => { console.error("CATEGORY_SKU_CONFIGURATION_BLOCKED: verify the approved proposal, database migrations, identities and existing mappings. No automatic retry."); process.exitCode = 1; });
