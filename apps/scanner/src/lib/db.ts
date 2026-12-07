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

const SCHEMA_VERSION = 3;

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

    -- Tracks recent admitted/override scans on this device for local duplicate window checks.
    CREATE TABLE IF NOT EXISTS local_recent_scans (
      member_code TEXT PRIMARY KEY NOT NULL,
      checked_in_at TEXT NOT NULL
    );

    -- Local history of admitted/override check-ins on this device for today's state & 10m undo.
    CREATE TABLE IF NOT EXISTS local_check_ins (
      client_id TEXT PRIMARY KEY NOT NULL,
      member_id TEXT NOT NULL,
      member_code TEXT NOT NULL,
      full_name TEXT NOT NULL,
      outcome TEXT NOT NULL,
      source TEXT NOT NULL,
      checked_in_at TEXT NOT NULL,
      checked_in_date TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS local_check_ins_member_date_idx
      ON local_check_ins (member_id, checked_in_date);
    CREATE INDEX IF NOT EXISTS local_check_ins_time_idx
      ON local_check_ins (checked_in_at DESC);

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

export async function findCachedMemberByCode(
  db: SQLite.SQLiteDatabase,
  memberCode: string,
): Promise<CachedMember | null> {
  return db.getFirstAsync<CachedMember>(
    "SELECT * FROM members WHERE member_code = ? LIMIT 1;",
    memberCode,
  );
}

export async function findCachedMemberById(
  db: SQLite.SQLiteDatabase,
  memberId: string,
): Promise<CachedMember | null> {
  return db.getFirstAsync<CachedMember>(
    "SELECT * FROM members WHERE id = ? LIMIT 1;",
    memberId,
  );
}

export async function searchCachedMembers(
  db: SQLite.SQLiteDatabase,
  query: string,
  limit = 40,
): Promise<CachedMember[]> {
  const trimmed = query.trim();
  if (!trimmed) {
    return db.getAllAsync<CachedMember>(
      "SELECT * FROM members ORDER BY full_name ASC LIMIT ?;",
      limit,
    );
  }
  const like = `%${trimmed}%`;
  return db.getAllAsync<CachedMember>(
    `SELECT * FROM members
     WHERE full_name LIKE ? COLLATE NOCASE
        OR phone LIKE ?
        OR member_code LIKE ? COLLATE NOCASE
     ORDER BY full_name ASC
     LIMIT ?;`,
    like,
    like,
    like,
    limit,
  );
}

export interface UnsyncedCheckInRow {
  client_id: string;
  member_code: string;
  checked_in_at: string;
  device_now: string;
  source: "scanner_app" | "manual";
  outcome: "admitted" | "override" | "denied";
  override_reason: string | null;
  client_status: string | null;
  device_id: string | null;
  created_at: string;
}

export async function enqueueCheckIn(
  db: SQLite.SQLiteDatabase,
  row: UnsyncedCheckInRow,
): Promise<void> {
  await db.runAsync(
    `INSERT OR IGNORE INTO unsynced_check_ins (
      client_id, member_code, checked_in_at, device_now,
      source, outcome, override_reason, client_status, device_id, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
    row.client_id,
    row.member_code,
    row.checked_in_at,
    row.device_now,
    row.source,
    row.outcome,
    row.override_reason,
    row.client_status,
    row.device_id,
    row.created_at,
  );
}

export async function deleteUnsyncedCheckIn(
  db: SQLite.SQLiteDatabase,
  clientId: string,
): Promise<void> {
  await db.runAsync("DELETE FROM unsynced_check_ins WHERE client_id = ?;", clientId);
}

export async function listUnsyncedCheckIns(
  db: SQLite.SQLiteDatabase,
): Promise<UnsyncedCheckInRow[]> {
  return db.getAllAsync<UnsyncedCheckInRow>(
    "SELECT * FROM unsynced_check_ins ORDER BY created_at ASC;",
  );
}

export async function countUnsyncedCheckIns(db: SQLite.SQLiteDatabase): Promise<number> {
  const row = await db.getFirstAsync<{ n: number }>(
    "SELECT count(*) AS n FROM unsynced_check_ins;",
  );
  return row?.n ?? 0;
}

export async function getLocalRecentScanAt(
  db: SQLite.SQLiteDatabase,
  memberCode: string,
): Promise<string | null> {
  const row = await db.getFirstAsync<{ checked_in_at: string }>(
    "SELECT checked_in_at FROM local_recent_scans WHERE member_code = ? LIMIT 1;",
    memberCode,
  );
  return row?.checked_in_at ?? null;
}

export async function upsertLocalRecentScan(
  db: SQLite.SQLiteDatabase,
  memberCode: string,
  checkedInAt: string,
): Promise<void> {
  await db.runAsync(
    `INSERT INTO local_recent_scans (member_code, checked_in_at)
     VALUES (?, ?)
     ON CONFLICT(member_code) DO UPDATE SET checked_in_at = excluded.checked_in_at;`,
    memberCode,
    checkedInAt,
  );
}

export interface LocalCheckInRecord {
  client_id: string;
  member_id: string;
  member_code: string;
  full_name: string;
  outcome: "admitted" | "override";
  source: "scanner_app" | "manual";
  checked_in_at: string;
  checked_in_date: string;
}

export async function recordLocalCheckInHistory(
  db: SQLite.SQLiteDatabase,
  row: LocalCheckInRecord,
): Promise<void> {
  await db.runAsync(
    `INSERT OR REPLACE INTO local_check_ins (
      client_id, member_id, member_code, full_name,
      outcome, source, checked_in_at, checked_in_date
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?);`,
    row.client_id,
    row.member_id,
    row.member_code,
    row.full_name,
    row.outcome,
    row.source,
    row.checked_in_at,
    row.checked_in_date,
  );
}

export async function getLastLocalCheckIn(
  db: SQLite.SQLiteDatabase,
): Promise<LocalCheckInRecord | null> {
  return db.getFirstAsync<LocalCheckInRecord>(
    "SELECT * FROM local_check_ins ORDER BY checked_in_at DESC LIMIT 1;",
  );
}

export async function getTodayMemberCheckInSummary(
  db: SQLite.SQLiteDatabase,
  memberId: string,
  todayIso: string,
): Promise<{
  countToday: number;
  lastTodayCheckIn: LocalCheckInRecord | null;
}> {
  const [countRow, lastRow] = await Promise.all([
    db.getFirstAsync<{ n: number }>(
      "SELECT count(*) AS n FROM local_check_ins WHERE member_id = ? AND checked_in_date = ?;",
      memberId,
      todayIso,
    ),
    db.getFirstAsync<LocalCheckInRecord>(
      "SELECT * FROM local_check_ins WHERE member_id = ? AND checked_in_date = ? ORDER BY checked_in_at DESC LIMIT 1;",
      memberId,
      todayIso,
    ),
  ]);
  return {
    countToday: countRow?.n ?? 0,
    lastTodayCheckIn: lastRow ?? null,
  };
}

export async function isCheckInUnsynced(
  db: SQLite.SQLiteDatabase,
  clientId: string,
): Promise<boolean> {
  const row = await db.getFirstAsync<{ n: number }>(
    "SELECT count(*) AS n FROM unsynced_check_ins WHERE client_id = ?;",
    clientId,
  );
  return (row?.n ?? 0) > 0;
}

export async function deleteLocalCheckInHistory(
  db: SQLite.SQLiteDatabase,
  clientId: string,
  memberCode: string,
): Promise<void> {
  await db.runAsync("DELETE FROM local_check_ins WHERE client_id = ?;", clientId);
  const previous = await db.getFirstAsync<{ checked_in_at: string }>(
    "SELECT checked_in_at FROM local_check_ins WHERE member_code = ? ORDER BY checked_in_at DESC LIMIT 1;",
    memberCode,
  );
  if (previous) {
    await upsertLocalRecentScan(db, memberCode, previous.checked_in_at);
  } else {
    await db.runAsync(
      "DELETE FROM local_recent_scans WHERE member_code = ?;",
      memberCode,
    );
  }
}

export async function listCachedPlans(
  db: SQLite.SQLiteDatabase,
): Promise<CachedPlan[]> {
  return db.getAllAsync<CachedPlan>("SELECT * FROM plans ORDER BY name ASC;");
}

export async function updateMemberRenewalCache(
  db: SQLite.SQLiteDatabase,
  params: {
    memberId: string;
    planName: string;
    effectiveEndDate: string;
    updatedAt: string;
  },
): Promise<void> {
  await db.runAsync(
    `UPDATE members
     SET plan_name = ?,
         effective_end_date = ?,
         updated_at = ?
     WHERE id = ?;`,
    params.planName,
    params.effectiveEndDate,
    params.updatedAt,
    params.memberId,
  );
}

export async function upsertRegisteredMemberCache(
  db: SQLite.SQLiteDatabase,
  params: {
    id: string;
    member_code: string;
    full_name: string;
    phone: string;
    plan_name: string;
    effective_end_date: string;
    updated_at: string;
  },
): Promise<void> {
  await db.runAsync(
    `INSERT INTO members (
      id, member_code, full_name, phone, photo_path, photo_local_uri,
      plan_name, effective_end_date, updated_at
    ) VALUES (?, ?, ?, ?, NULL, NULL, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      member_code = excluded.member_code,
      full_name = excluded.full_name,
      phone = excluded.phone,
      plan_name = excluded.plan_name,
      effective_end_date = excluded.effective_end_date,
      updated_at = excluded.updated_at;`,
    params.id,
    params.member_code,
    params.full_name,
    params.phone,
    params.plan_name,
    params.effective_end_date,
    params.updated_at,
  );
}
