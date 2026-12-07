import * as SQLite from "expo-sqlite";

export interface CachedMember {
  id: string;
  member_code: string;
  full_name: string;
  phone: string;
  photo_path: string | null;
  photo_local_uri: string | null;
  plan_name: string | null;
  effective_end_date: string | null;
  updated_at: string;
}

export interface CachedPlan {
  id: string;
  name: string;
  duration_days: number;
  price_birr: number;
}

export interface CachedGymSettings {
  id: string;
  name: string;
  slug: string;
  logo_url: string | null;
  timezone: string;
  clock_style: "standard" | "ethiopian";
  expiring_threshold_days: number;
  grace_days: number;
  duplicate_scan_window_mins: number;
}

const SCHEMA_VERSION = 1;

let dbPromise: Promise<SQLite.SQLiteDatabase> | null = null;

/** One SQLite file per gym so switching gyms never mixes cached members. */
function dbNameForGym(gymId: string): string {
  return `gympass_${gymId.replace(/-/g, "")}.db`;
}

let openGymId: string | null = null;

export async function getGymDb(gymId: string): Promise<SQLite.SQLiteDatabase> {
  if (dbPromise && openGymId === gymId) {
    return dbPromise;
  }
  if (dbPromise && openGymId !== gymId) {
    const previous = await dbPromise;
    await previous.closeAsync();
  }
  openGymId = gymId;
  dbPromise = SQLite.openDatabaseAsync(dbNameForGym(gymId)).then(async (db) => {
    await migrate(db);
    return db;
  });
  return dbPromise;
}

async function migrate(db: SQLite.SQLiteDatabase): Promise<void> {
  await db.execAsync("PRAGMA journal_mode = WAL;");
  const row = await db.getFirstAsync<{ user_version: number }>("PRAGMA user_version;");
  const current = row?.user_version ?? 0;
  if (current >= SCHEMA_VERSION) {
    return;
  }

  await db.execAsync(`
    CREATE TABLE IF NOT EXISTS members (
      id TEXT PRIMARY KEY NOT NULL,
      member_code TEXT NOT NULL,
      full_name TEXT NOT NULL,
      phone TEXT NOT NULL,
      photo_path TEXT,
      photo_local_uri TEXT,
      plan_name TEXT,
      effective_end_date TEXT,
      updated_at TEXT NOT NULL
    );
    CREATE UNIQUE INDEX IF NOT EXISTS members_member_code_idx ON members (member_code);
    CREATE INDEX IF NOT EXISTS members_full_name_idx ON members (full_name);
    CREATE INDEX IF NOT EXISTS members_phone_idx ON members (phone);

    CREATE TABLE IF NOT EXISTS plans (
      id TEXT PRIMARY KEY NOT NULL,
      name TEXT NOT NULL,
      duration_days INTEGER NOT NULL,
      price_birr REAL NOT NULL
    );

    CREATE TABLE IF NOT EXISTS gym_settings (
      id TEXT PRIMARY KEY NOT NULL,
      json TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sync_meta (
      key TEXT PRIMARY KEY NOT NULL,
      value TEXT NOT NULL
    );

    -- Offline check-in queue (written by F13 scan, flushed by F14 sync).
    CREATE TABLE IF NOT EXISTS unsynced_check_ins (
      client_id TEXT PRIMARY KEY NOT NULL,
      member_code TEXT NOT NULL,
      checked_in_at TEXT NOT NULL,
      device_now TEXT NOT NULL,
      source TEXT NOT NULL,
      outcome TEXT NOT NULL,
      override_reason TEXT,
      client_status TEXT,
      device_id TEXT,
      created_at TEXT NOT NULL
    );

    PRAGMA user_version = ${SCHEMA_VERSION};
  `);
}

export async function getSyncMeta(
  db: SQLite.SQLiteDatabase,
  key: string,
): Promise<string | null> {
  const row = await db.getFirstAsync<{ value: string }>(
    "SELECT value FROM sync_meta WHERE key = ?;",
    key,
  );
  return row?.value ?? null;
}

export async function setSyncMeta(
  db: SQLite.SQLiteDatabase,
  key: string,
  value: string,
): Promise<void> {
  await db.runAsync(
    "INSERT INTO sync_meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value;",
    key,
    value,
  );
}

export async function getCachedGymSettings(
  db: SQLite.SQLiteDatabase,
): Promise<CachedGymSettings | null> {
  const row = await db.getFirstAsync<{ json: string }>(
    "SELECT json FROM gym_settings LIMIT 1;",
  );
  return row ? (JSON.parse(row.json) as CachedGymSettings) : null;
}

export async function countCachedMembers(db: SQLite.SQLiteDatabase): Promise<number> {
  const row = await db.getFirstAsync<{ n: number }>("SELECT count(*) AS n FROM members;");
  return row?.n ?? 0;
}
