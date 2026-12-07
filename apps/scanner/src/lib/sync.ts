import { supabase } from "./supabase";
import {
  countCachedMembers,
  getGymDb,
  getSyncMeta,
  setSyncMeta,
  type CachedGymSettings,
  type CachedPlan,
} from "./db";
import { deleteCachedPhoto, downloadMemberPhotos, type PhotoDownloadRequest } from "./photos";
import { SYNC_OVERLAP_SECONDS } from "./constants";

interface SyncMemberPayload {
  id: string;
  member_code: string;
  full_name: string;
  phone: string;
  photo_path: string | null;
  plan_name: string | null;
  effective_end_date: string | null;
  updated_at: string;
}

interface ScannerSyncPayload {
  server_now: string;
  gym: CachedGymSettings;
  plans: CachedPlan[];
  members: SyncMemberPayload[];
  removed_member_ids: string[];
}

export type SyncPhase = "fetching" | "saving" | "photos" | "done";

export interface SyncProgress {
  phase: SyncPhase;
  membersReceived?: number;
  photosDone?: number;
  photosTotal?: number;
}

export interface SyncResult {
  full: boolean;
  membersUpserted: number;
  membersRemoved: number;
  totalMembers: number;
  serverNow: string;
}

export const META_LAST_SERVER_NOW = "last_server_now";
export const META_LAST_SYNC_AT = "last_sync_at";

/**
 * Full sync on first run, incremental (by members.updated_at) afterwards.
 * Server data is authoritative; the local cache is only used for offline evaluation.
 */
export async function runScannerSync(
  gymId: string,
  onProgress?: (progress: SyncProgress) => void,
): Promise<SyncResult> {
  const db = await getGymDb(gymId);
  const lastServerNow = await getSyncMeta(db, META_LAST_SERVER_NOW);
  const since = lastServerNow
    ? new Date(new Date(lastServerNow).getTime() - SYNC_OVERLAP_SECONDS * 1000).toISOString()
    : null;

  onProgress?.({ phase: "fetching" });

  const { data, error } = await supabase.rpc("get_scanner_sync", {
    p_gym_id: gymId,
    p_since: since,
  });

  if (error) {
    throw new Error(error.message);
  }

  const payload = data as ScannerSyncPayload;
  onProgress?.({ phase: "saving", membersReceived: payload.members.length });

  const existingPhotoPaths = new Map<string, string | null>();
  const existingRows = await db.getAllAsync<{
    id: string;
    photo_path: string | null;
    photo_local_uri: string | null;
  }>("SELECT id, photo_path, photo_local_uri FROM members;");
  const existingLocalUri = new Map<string, string | null>();
  for (const row of existingRows) {
    existingPhotoPaths.set(row.id, row.photo_path);
    existingLocalUri.set(row.id, row.photo_local_uri);
  }

  const photoRequests: PhotoDownloadRequest[] = [];
  const clearedPhotoIds: string[] = [];

  await db.withExclusiveTransactionAsync(async (tx) => {
    await tx.runAsync("DELETE FROM gym_settings;");
    await tx.runAsync(
      "INSERT INTO gym_settings (id, json) VALUES (?, ?);",
      payload.gym.id,
      JSON.stringify(payload.gym),
    );

    await tx.runAsync("DELETE FROM plans;");
    for (const plan of payload.plans) {
      await tx.runAsync(
        "INSERT INTO plans (id, name, duration_days, price_birr) VALUES (?, ?, ?, ?);",
        plan.id,
        plan.name,
        plan.duration_days,
        Number(plan.price_birr),
      );
    }

    for (const member of payload.members) {
      const photoUnchanged =
        existingPhotoPaths.has(member.id) &&
        existingPhotoPaths.get(member.id) === member.photo_path;
      const keepLocalUri = photoUnchanged ? existingLocalUri.get(member.id) ?? null : null;

      if (member.photo_path && !keepLocalUri) {
        photoRequests.push({ memberId: member.id, photoPath: member.photo_path });
      }
      if (!member.photo_path && existingLocalUri.get(member.id)) {
        clearedPhotoIds.push(member.id);
      }

      // A member_code is globally unique, but drop any stale row holding it first.
      await tx.runAsync(
        "DELETE FROM members WHERE member_code = ? AND id <> ?;",
        member.member_code,
        member.id,
      );
      await tx.runAsync(
        `INSERT INTO members (id, member_code, full_name, phone, photo_path, photo_local_uri, plan_name, effective_end_date, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           member_code = excluded.member_code,
           full_name = excluded.full_name,
           phone = excluded.phone,
           photo_path = excluded.photo_path,
           photo_local_uri = excluded.photo_local_uri,
           plan_name = excluded.plan_name,
           effective_end_date = excluded.effective_end_date,
           updated_at = excluded.updated_at;`,
        member.id,
        member.member_code,
        member.full_name,
        member.phone,
        member.photo_path,
        keepLocalUri,
        member.plan_name,
        member.effective_end_date,
        member.updated_at,
      );
    }

    for (const removedId of payload.removed_member_ids) {
      await tx.runAsync("DELETE FROM members WHERE id = ?;", removedId);
    }
  });

  for (const removedId of payload.removed_member_ids) {
    deleteCachedPhoto(gymId, removedId);
  }
  for (const memberId of clearedPhotoIds) {
    deleteCachedPhoto(gymId, memberId);
  }

  if (photoRequests.length > 0) {
    onProgress?.({ phase: "photos", photosDone: 0, photosTotal: photoRequests.length });
    const downloaded = await downloadMemberPhotos(gymId, photoRequests, (done, total) =>
      onProgress?.({ phase: "photos", photosDone: done, photosTotal: total }),
    );
    for (const [memberId, uri] of downloaded) {
      await db.runAsync("UPDATE members SET photo_local_uri = ? WHERE id = ?;", uri, memberId);
    }
  }

  await setSyncMeta(db, META_LAST_SERVER_NOW, payload.server_now);
  await setSyncMeta(db, META_LAST_SYNC_AT, new Date().toISOString());

  const totalMembers = await countCachedMembers(db);
  onProgress?.({ phase: "done" });

  return {
    full: since === null,
    membersUpserted: payload.members.length,
    membersRemoved: payload.removed_member_ids.length,
    totalMembers,
    serverNow: payload.server_now,
  };
}

export async function getLastSyncAt(gymId: string): Promise<string | null> {
  const db = await getGymDb(gymId);
  return getSyncMeta(db, META_LAST_SYNC_AT);
}
