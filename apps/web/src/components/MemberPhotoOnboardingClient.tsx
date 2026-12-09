"use client";

import { useRef, useState, type ChangeEvent } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { buildGymThemeStyle } from "@/lib/gym-theme";
import { MemberSignOutButton } from "@/components/MemberSignOutButton";

interface MemberPhotoOnboardingClientProps {
  gymId: string;
  gymName: string;
  gymLogoUrl: string | null;
  gymPrimaryColor?: string | null;
  memberId: string;
  memberName: string;
  memberCode: string;
}

const MAX_PHOTO_PX = 512;

async function compressToSquareJpeg(file: File): Promise<{
  blob: Blob;
  previewUrl: string;
}> {
  const imageUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Could not read selected image."));
      el.src = imageUrl;
    });

    const side = Math.min(img.naturalWidth, img.naturalHeight);
    const sx = Math.floor((img.naturalWidth - side) / 2);
    const sy = Math.floor((img.naturalHeight - side) / 2);
    const target = Math.min(MAX_PHOTO_PX, side);

    const canvas = document.createElement("canvas");
    canvas.width = target;
    canvas.height = target;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error("Image processing is unavailable in this browser.");
    }
    ctx.drawImage(img, sx, sy, side, side, 0, 0, target, target);

    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error("Image compression failed."))),
        "image/jpeg",
        0.85,
      );
    });

    const previewUrl = URL.createObjectURL(blob);
    return { blob, previewUrl };
  } finally {
    URL.revokeObjectURL(imageUrl);
  }
}

export function MemberPhotoOnboardingClient({
  gymId,
  gymName,
  gymLogoUrl,
  gymPrimaryColor,
  memberId,
  memberName,
  memberCode,
}: MemberPhotoOnboardingClientProps) {
  const router = useRouter();
  const selfieInputRef = useRef<HTMLInputElement | null>(null);
  const uploadInputRef = useRef<HTMLInputElement | null>(null);

  const [blob, setBlob] = useState<Blob | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [processing, setProcessing] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  async function handleFileChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    setErrorMsg(null);
    setProcessing(true);
    try {
      const compressed = await compressToSquareJpeg(file);
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      setBlob(compressed.blob);
      setPreviewUrl(compressed.previewUrl);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Could not process photo.",
      );
    } finally {
      setProcessing(false);
    }
  }

  async function handleSavePhoto() {
    if (!blob || uploading) return;
    setErrorMsg(null);
    setUploading(true);
    try {
      const supabase = createClient();
      const path = `${gymId}/${memberId}/avatar-${Date.now()}.jpg`;

      const { error: uploadError } = await supabase.storage
        .from("member-photos")
        .upload(path, blob, {
          contentType: "image/jpeg",
          upsert: true,
        });

      if (uploadError) {
        setErrorMsg(`Photo upload failed: ${uploadError.message}`);
        return;
      }

      const { data: rpcData, error: rpcError } = await supabase.rpc(
        "set_own_member_photo",
        {
          p_member_id: memberId,
          p_photo_path: path,
        },
      );

      const savedPhotoPath = (
        rpcData as { photo_path?: string | null } | null
      )?.photo_path;

      if (rpcError || !savedPhotoPath) {
        await supabase.storage
          .from("member-photos")
          .remove([path])
          .catch(() => {});
        setErrorMsg(
          rpcError
            ? `Could not save photo to your profile: ${rpcError.message}`
            : "Could not confirm photo was saved. Please try again.",
        );
        return;
      }

      router.refresh();
    } catch {
      setErrorMsg("Unable to save photo. Please check your connection.");
    } finally {
      setUploading(false);
    }
  }

  return (
    <main
      style={buildGymThemeStyle(gymPrimaryColor)}
      className="min-h-screen bg-[var(--gym-bg)] flex flex-col justify-center px-4 py-8"
    >
      <div className="w-full max-w-md mx-auto bg-white rounded-2xl shadow-[0_1px_6px_rgba(15,23,42,0.08)] border border-[#e3eae7] p-6 flex flex-col gap-5">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            {gymLogoUrl ? (
              <img
                src={gymLogoUrl}
                alt={gymName}
                className="w-10 h-10 rounded-xl object-cover bg-[var(--gym-tint)] shrink-0"
              />
            ) : (
              <div className="w-10 h-10 rounded-xl bg-[var(--gym-primary)] text-[var(--gym-on-primary)] flex items-center justify-center shrink-0">
                <span className="material-symbols-outlined text-[20px]">
                  fitness_center
                </span>
              </div>
            )}
            <div className="min-w-0">
              <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--gym-primary)]">
                Required Step
              </p>
              <h1 className="text-[20px] font-extrabold text-[#161d1c] truncate">
                Add Your Profile Photo
              </h1>
            </div>
          </div>
          <MemberSignOutButton />
        </div>

        <p className="text-[14px] leading-relaxed text-[#3c4947]">
          Hi <strong>{memberName}</strong> ({memberCode}), take a quick selfie
          or upload a clear face photo so front-desk staff can verify your{" "}
          <strong>{gymName}</strong> pass at check-in.
        </p>

        {/* Preview circle/square */}
        <div className="flex justify-center py-2">
          {previewUrl ? (
            <img
              src={previewUrl}
              alt="Profile photo preview"
              className="w-40 h-40 rounded-2xl object-cover border-2 border-[var(--gym-primary)] shadow-sm"
            />
          ) : (
            <div className="w-40 h-40 rounded-2xl bg-[var(--gym-tint)] border-2 border-dashed border-[var(--gym-border)] flex flex-col items-center justify-center text-[#6c7a77] gap-1">
              <span className="material-symbols-outlined text-[40px]">
                photo_camera
              </span>
              <span className="text-[12px] font-semibold">No photo yet</span>
            </div>
          )}
        </div>

        {errorMsg ? (
          <div className="rounded-xl bg-[#ffdad6] text-[#93000a] px-4 py-3 text-[13px] font-semibold">
            {errorMsg}
          </div>
        ) : null}

        {/* Hidden inputs */}
        <input
          ref={selfieInputRef}
          type="file"
          accept="image/*"
          capture="user"
          onChange={handleFileChange}
          className="hidden"
        />
        <input
          ref={uploadInputRef}
          type="file"
          accept="image/*"
          onChange={handleFileChange}
          className="hidden"
        />

        <div className="flex flex-col gap-2.5">
          {blob ? (
            <button
              type="button"
              onClick={() => void handleSavePhoto()}
              disabled={uploading}
              className="min-h-[52px] px-5 rounded-2xl bg-[var(--gym-primary)] hover:bg-[var(--gym-primary-hover)] text-[var(--gym-on-primary)] font-bold text-[15px] transition-colors disabled:opacity-50"
            >
              {uploading ? "Saving photo..." : "Save Photo & Unlock Pass"}
            </button>
          ) : null}

          <button
            type="button"
            onClick={() => selfieInputRef.current?.click()}
            disabled={processing || uploading}
            className={`min-h-[52px] px-5 rounded-2xl font-bold text-[15px] inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-50 ${
              blob
                ? "bg-[var(--gym-tint)] hover:opacity-90 text-[#161d1c]"
                : "bg-[var(--gym-primary)] hover:bg-[var(--gym-primary-hover)] text-[var(--gym-on-primary)]"
            }`}
          >
            <span className="material-symbols-outlined text-[20px]">
              photo_camera
            </span>
            <span>
              {processing
                ? "Processing..."
                : blob
                  ? "Retake Live Selfie"
                  : "Take Live Selfie"}
            </span>
          </button>

          <button
            type="button"
            onClick={() => uploadInputRef.current?.click()}
            disabled={processing || uploading}
            className="min-h-[48px] px-5 rounded-2xl border border-[var(--gym-border)] bg-white hover:bg-[var(--gym-tint)] text-[#161d1c] font-semibold text-[14px] inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
          >
            <span className="material-symbols-outlined text-[18px]">
              upload
            </span>
            <span>Upload Photo</span>
          </button>
        </div>
      </div>
    </main>
  );
}
