import { Directory, File, Paths } from "expo-file-system";
import { supabase } from "./supabase";
import {
  MEMBER_PHOTOS_BUCKET,
  PHOTO_DOWNLOAD_CONCURRENCY,
  PHOTO_SIGNED_URL_TTL_SECONDS,
} from "./constants";

function gymPhotoDir(gymId: string): Directory {
  const dir = new Directory(Paths.document, "member-photos", gymId);
  if (!dir.exists) {
    dir.create({ intermediates: true, idempotent: true });
  }
  return dir;
}

function photoFile(gymId: string, memberId: string): File {
  return new File(gymPhotoDir(gymId), `${memberId}.img`);
}

export function deleteCachedPhoto(gymId: string, memberId: string): void {
  try {
    const file = photoFile(gymId, memberId);
    if (file.exists) {
      file.delete();
    }
  } catch {
    // Best-effort cleanup
  }
}

export interface PhotoDownloadRequest {
  memberId: string;
  photoPath: string;
}

/**
 * Downloads private member photos through the authenticated Supabase client
 * (short-lived signed URLs) into the app's document directory.
 * Returns memberId -> local file URI for every successful download.
 */
export async function downloadMemberPhotos(
  gymId: string,
  requests: PhotoDownloadRequest[],
  onProgress?: (done: number, total: number) => void,
): Promise<Map<string, string>> {
  const results = new Map<string, string>();
  if (requests.length === 0) {
    return results;
  }

  const { data: signed, error } = await supabase.storage
    .from(MEMBER_PHOTOS_BUCKET)
    .createSignedUrls(
      requests.map((r) => r.photoPath),
      PHOTO_SIGNED_URL_TTL_SECONDS,
    );

  if (error || !signed) {
    return results;
  }

  const urlByPath = new Map<string, string>();
  for (const entry of signed) {
    if (entry.path && entry.signedUrl && !entry.error) {
      urlByPath.set(entry.path, entry.signedUrl);
    }
  }

  let done = 0;
  let cursor = 0;

  async function worker(): Promise<void> {
    while (cursor < requests.length) {
      const request = requests[cursor++];
      if (!request) break;
      const url = urlByPath.get(request.photoPath);
      if (url) {
        try {
          const file = await File.downloadFileAsync(
            url,
            photoFile(gymId, request.memberId),
            { idempotent: true },
          );
          results.set(request.memberId, file.uri);
        } catch {
          // Skip failed photo; the member still syncs without a thumbnail.
        }
      }
      done += 1;
      onProgress?.(done, requests.length);
    }
  }

  await Promise.all(
    Array.from(
      { length: Math.min(PHOTO_DOWNLOAD_CONCURRENCY, requests.length) },
      () => worker(),
    ),
  );

  return results;
}
