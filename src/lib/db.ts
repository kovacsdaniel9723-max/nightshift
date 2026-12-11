import "server-only";
import { readdir, readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import pg from "pg";
import type { Db, Sql } from "./sql-types";

const databaseUrl = process.env.DATABASE_URL?.trim() ?? "";
// The platform sets CURSOR_APP_ID wherever the app is published, and nowhere else.
const published = (process.env.CURSOR_APP_ID?.trim() ?? "") !== "";
// On globalThis, not in module variables: dev servers such as Next.js load this
// module more than once and reload it on edits, and each copy must share one database.
const cache = globalThis as unknown as { dbPool?: pg.Pool; dbLocal?: Promise<PGlite> };

function isBuilding(): boolean {
  return process.env.npm_lifecycle_event === "build" || process.env.NEXT_PHASE === "phase-production-build";
}

function pool(): pg.Pool {
  if (!cache.dbPool) {
    const next = new pg.Pool({ connectionString: databaseUrl, max: 5 });
    next.on("error", () => {
      console.error("nightshift database pool error");
    });
    cache.dbPool = next;
  }
  return cache.dbPool;
}

async function localDb(): Promise<PGlite> {
  cache.dbLocal ??= startLocal().catch((error: unknown) => {
    cache.dbLocal = undefined;
    throw error;
  });
  return cache.dbLocal;
}

export async function sql<T = Record<string, unknown>>(text: string, params: unknown[] = []): Promise<T[]> {
  if (databaseUrl !== "") {
    return (await pool().query(text, params as never[])).rows as T[];
  }
  // A build on the host can briefly run without DATABASE_URL, and the platform builds
  // it again, so only the published server refuses.
  if (published && !isBuilding()) {
    throw new Error("DATABASE_URL is not set: declare the database in cursor-app.json and publish again");
  }
  return (await (await localDb()).query<T>(text, params)).rows;
}

async function transaction<T>(fn: (q: Sql) => Promise<T>): Promise<T> {
  if (databaseUrl !== "") {
    const client = await pool().connect();
    try {
      await client.query("begin");
      const q: Sql = async <R>(text: string, params: unknown[] = []) =>
        (await client.query(text, params as never[])).rows as R[];
      const result = await fn(q);
      await client.query("commit");
      return result;
    } catch (error) {
      await client.query("rollback").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }
  if (published && !isBuilding()) {
    throw new Error("DATABASE_URL is not set: declare the database in cursor-app.json and publish again");
  }
  const local = await localDb();
  return local.transaction(async (tx) => {
    const q: Sql = async <R>(text: string, params: unknown[] = []) => (await tx.query<R>(text, params)).rows;
    return fn(q);
  });
}

export function getDb(): Db {
  return { sql, transaction };
}

async function startLocal(): Promise<PGlite> {
  // Two processes writing one PGlite folder corrupt it, and production builds run
  // several workers, so production builds and servers get a fresh in-memory database.
  const db = new PGlite(process.env.NODE_ENV === "production" ? undefined : ".pglite");
  try {
    await db.exec("create table if not exists schema_migrations (name text primary key)");
    const done = new Set(
      (await db.query<{ name: string }>("select name from schema_migrations")).rows.map((row) => row.name),
    );
    const files = (await readdir("migrations").catch(() => [])).filter((file) => file.endsWith(".sql")).sort();
    for (const file of files.filter((name) => !done.has(name))) {
      const migration = await readFile(`migrations/${file}`, "utf8");
      await db.transaction(async (tx) => {
        await tx.exec(migration);
        await tx.query("insert into schema_migrations (name) values ($1)", [file]);
      });
    }
    return db;
  } catch (error) {
    // Close it so the next query's retry is the only PGlite open on the folder.
    await db.close().catch(() => undefined);
    throw error;
  }
}
