"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  MEMBER_CODE_REGEX,
  calculateMembershipStatus,
  formatTime,
  getEffectiveEndDate,
  todayInGymTz,
  type MemberAccessStatus,
  type MembershipInterval,
} from "@gympass/shared";
import { createClient } from "@/lib/supabase/client";
import { formatEthiopianDate, getInitials } from "@/lib/ethiopian-format";

/** ASSUMPTION A14: Max inter-key interval for USB/Bluetooth HID scanner bursts. */
export const USB_SCANNER_MAX_KEY_GAP_MS = 80;

/** Auto-reset duration for resolved Green/Orange/Blue/Gray panels (spec 6A). */
export const AUTO_RESET_SECONDS = 2.5;

/** ASSUMPTION A13: Unresolved Red (expired) screen timeout before recording denied. */
export const CHECKIN_EXPIRED_TIMEOUT_SECONDS = 20;

/** ASSUMPTION A16: Interval to retry flushing queued offline check-ins when online. */
export const OFFLINE_FLUSH_INTERVAL_MS = 15_000;

export interface CachedMemberSnapshot {
  id: string;
  full_name: string;
  member_code: string;
  phone: string;
  effective_end_date: string | null;
  plan_name: string | null;
}

export interface QueuedCheckIn {
  client_id: string;
  gym_id: string;
  member_code: string;
  member_name: string;
  checked_in_at: string;
  device_now: string;
  source: "usb_scanner" | "manual";
  outcome: "admitted" | "override" | "denied";
  override_reason: string | null;
  client_status: MemberAccessStatus;
  days_left_at_scan: number | null;
}

export interface RecentScanItem {
  id: string;
  member_name: string;
  member_code: string;
  outcome: "admitted" | "override" | "denied";
  status_at_scan: MemberAccessStatus;
  days_left_at_scan: number | null;
  checked_in_at: string;
}

interface CheckInClientProps {
  gymId: string;
  gymName: string;
  timezone: string;
  clockStyle: "standard" | "ethiopian";
  expiringThresholdDays: number;
  duplicateWindowMins: number;
  cachedMembers: CachedMemberSnapshot[];
  initialRecentScans: RecentScanItem[];
}

type PanelState =
  | { kind: "idle" }
  | {
      kind: "green" | "orange";
      memberId: string;
      memberName: string;
      memberCode: string;
      phone: string;
      planName: string | null;
      effectiveEndDate: string | null;
      daysLeft: number | null;
      isLastDay: boolean;
      checkedInAt: string;
    }
  | {
      kind: "red";
      memberId: string;
      memberName: string;
      memberCode: string;
      phone: string;
      planName: string | null;
      effectiveEndDate: string | null;
      daysLeft: number | null;
      source: "usb_scanner" | "manual";
    }
  | {
      kind: "blue";
      memberName: string;
      memberCode: string;
      duplicateAt: string;
    }
  | {
      kind: "gray";
      scannedCode: string;
    };

function playBeep(
  kind: "success" | "warning" | "error" | "info",
  muted: boolean,
) {
  if (muted || typeof window === "undefined") return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);

    if (kind === "success") {
      osc.type = "sine";
      osc.frequency.setValueAtTime(880, ctx.currentTime);
      gain.gain.setValueAtTime(0.15, ctx.currentTime);
      osc.start();
      osc.stop(ctx.currentTime + 0.14);
    } else if (kind === "warning") {
      osc.type = "triangle";
      osc.frequency.setValueAtTime(660, ctx.currentTime);
      gain.gain.setValueAtTime(0.16, ctx.currentTime);
      osc.start();
      osc.stop(ctx.currentTime + 0.22);
    } else if (kind === "error") {
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(240, ctx.currentTime);
      gain.gain.setValueAtTime(0.14, ctx.currentTime);
      osc.start();
      osc.stop(ctx.currentTime + 0.3);
    } else {
      osc.type = "sine";
      osc.frequency.setValueAtTime(520, ctx.currentTime);
      gain.gain.setValueAtTime(0.12, ctx.currentTime);
      osc.start();
      osc.stop(ctx.currentTime + 0.12);
    }

    osc.onended = () => {
      void ctx.close();
    };
  } catch {
    // Ignore audio context errors
  }
}

function isLikelyNetworkError(err: unknown): boolean {
  if (typeof navigator !== "undefined" && !navigator.onLine) return true;
  if (!(err instanceof Error)) return false;
  const msg = err.message.toLowerCase();
  return (
    err instanceof TypeError ||
    msg.includes("failed to fetch") ||
    msg.includes("network") ||
    msg.includes("fetch")
  );
}

export function CheckInClient({
  gymId,
  gymName,
  timezone,
  clockStyle,
  expiringThresholdDays,
  duplicateWindowMins,
  cachedMembers,
  initialRecentScans,
}: CheckInClientProps) {
  const router = useRouter();
  const cacheStorageKey = `gympass_checkin_cache_${gymId}`;
  const queueStorageKey = `gympass_checkin_queue_${gymId}`;

  const [snapshot, setSnapshot] =
    useState<CachedMemberSnapshot[]>(cachedMembers);
  const [queue, setQueue] = useState<QueuedCheckIn[]>([]);
  const [flushing, setFlushing] = useState(false);

  const [panel, setPanel] = useState<PanelState>({ kind: "idle" });
  const [recentScans, setRecentScans] =
    useState<RecentScanItem[]>(initialRecentScans);
  const [manualInput, setManualInput] = useState("");
  const [overrideOpen, setOverrideOpen] = useState(false);
  const [overrideReason, setOverrideReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [muted, setMuted] = useState(false);
  const [isOnline, setIsOnline] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [redCountdown, setRedCountdown] = useState(
    CHECKIN_EXPIRED_TIMEOUT_SECONDS,
  );

  // Burst detection & concurrency refs
  const burstBufferRef = useRef("");
  const lastKeyTimeRef = useRef(0);
  const processingRef = useRef(false);
  const flushingRef = useRef(false);

  // Sync member snapshot to localStorage when online, or hydrate from localStorage
  useEffect(() => {
    try {
      if (cachedMembers.length > 0) {
        localStorage.setItem(cacheStorageKey, JSON.stringify(cachedMembers));
        setSnapshot(cachedMembers);
      } else {
        const raw = localStorage.getItem(cacheStorageKey);
        if (raw) {
          setSnapshot(JSON.parse(raw) as CachedMemberSnapshot[]);
        }
      }
    } catch {
      // Ignore storage errors
    }
  }, [cacheStorageKey, cachedMembers]);

  // Hydrate offline queue from localStorage
  useEffect(() => {
    try {
      const raw = localStorage.getItem(queueStorageKey);
      if (raw) {
        setQueue(JSON.parse(raw) as QueuedCheckIn[]);
      }
    } catch {
      // Ignore storage errors
    }
  }, [queueStorageKey]);

  const persistQueue = useCallback(
    (next: QueuedCheckIn[]) => {
      setQueue(next);
      try {
        localStorage.setItem(queueStorageKey, JSON.stringify(next));
      } catch {
        // Ignore storage errors
      }
    },
    [queueStorageKey],
  );

  const pushRecentScan = useCallback((item: RecentScanItem) => {
    setRecentScans((prev) => [item, ...prev].slice(0, 5));
  }, []);

  const flushQueue = useCallback(async () => {
    if (
      flushingRef.current ||
      queue.length === 0 ||
      (typeof navigator !== "undefined" && !navigator.onLine)
    ) {
      return;
    }

    flushingRef.current = true;
    setFlushing(true);

    try {
      const supabase = createClient();
      const remaining = [...queue];
      let flushedCount = 0;

      while (remaining.length > 0) {
        const item = remaining[0]!;
        const { error } = await supabase.rpc("record_check_in", {
          p_gym_id: item.gym_id,
          p_client_id: item.client_id,
          p_member_code: item.member_code,
          p_checked_in_at: item.checked_in_at,
          p_device_now: item.device_now,
          p_source: item.source,
          p_section: null,
          p_outcome: item.outcome,
          p_override_reason: item.override_reason,
          p_client_status: item.client_status,
          p_device_id: "web-checkin-offline",
        });

        if (error) {
          break;
        }

        remaining.shift();
        flushedCount += 1;
      }

      if (flushedCount > 0) {
        persistQueue(remaining);
        router.refresh();
      }
    } catch {
      // Keep remaining items in queue for next retry
    } finally {
      flushingRef.current = false;
      setFlushing(false);
    }
  }, [persistQueue, queue, router]);

  // Network listeners + periodic auto-flush
  useEffect(() => {
    setIsOnline(navigator.onLine);
    const onOnline = () => {
      setIsOnline(true);
      void flushQueue();
    };
    const onOffline = () => setIsOnline(false);

    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, [flushQueue]);

  useEffect(() => {
    if (!isOnline || queue.length === 0) return;
    void flushQueue();
    const timer = setInterval(() => {
      void flushQueue();
    }, OFFLINE_FLUSH_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [flushQueue, isOnline, queue.length]);

  const resetToIdle = useCallback(() => {
    setPanel({ kind: "idle" });
    setOverrideOpen(false);
    setOverrideReason("");
    setErrorMsg(null);
  }, []);

  const enqueueOfflineScan = useCallback(
    (item: QueuedCheckIn) => {
      const next = [...queue, item];
      persistQueue(next);
      pushRecentScan({
        id: item.client_id,
        member_name: item.member_name,
        member_code: item.member_code,
        outcome: item.outcome,
        status_at_scan: item.client_status,
        days_left_at_scan: item.days_left_at_scan,
        checked_in_at: item.checked_in_at,
      });
    },
    [persistQueue, pushRecentScan, queue],
  );

  const findLocalDuplicateAt = useCallback(
    (memberCode: string, nowMs: number): string | null => {
      const cutoffMs = nowMs - duplicateWindowMins * 60_000;
      const matchingTimes: number[] = [];

      for (const q of queue) {
        if (q.member_code === memberCode && q.outcome !== "denied") {
          const ts = Date.parse(q.checked_in_at);
          if (!Number.isNaN(ts) && ts >= cutoffMs && ts <= nowMs) {
            matchingTimes.push(ts);
          }
        }
      }

      for (const r of recentScans) {
        if (r.member_code === memberCode && r.outcome !== "denied") {
          const ts = Date.parse(r.checked_in_at);
          if (!Number.isNaN(ts) && ts >= cutoffMs && ts <= nowMs) {
            matchingTimes.push(ts);
          }
        }
      }

      if (matchingTimes.length === 0) return null;
      return new Date(Math.max(...matchingTimes)).toISOString();
    },
    [duplicateWindowMins, queue, recentScans],
  );

  const submitCheckInRpc = useCallback(
    async (params: {
      memberCode: string;
      memberName: string;
      source: "usb_scanner" | "manual";
      outcome: "admitted" | "override" | "denied";
      overrideReason?: string;
      clientStatus: MemberAccessStatus;
      daysLeftAtScan: number | null;
    }) => {
      const nowIso = new Date().toISOString();
      const clientId = crypto.randomUUID();

      if (typeof navigator !== "undefined" && !navigator.onLine) {
        setIsOnline(false);
        enqueueOfflineScan({
          client_id: clientId,
          gym_id: gymId,
          member_code: params.memberCode,
          member_name: params.memberName,
          checked_in_at: nowIso,
          device_now: nowIso,
          source: params.source,
          outcome: params.outcome,
          override_reason: params.overrideReason ?? null,
          client_status: params.clientStatus,
          days_left_at_scan: params.daysLeftAtScan,
        });
        return {
          result: "recorded" as const,
          check_in_id: clientId,
          status_at_scan: params.clientStatus,
          days_left_at_scan: params.daysLeftAtScan,
          checked_in_at: nowIso,
        };
      }

      try {
        const supabase = createClient();
        const { data, error } = await supabase.rpc("record_check_in", {
          p_gym_id: gymId,
          p_client_id: clientId,
          p_member_code: params.memberCode,
          p_checked_in_at: nowIso,
          p_device_now: nowIso,
          p_source: params.source,
          p_section: null,
          p_outcome: params.outcome,
          p_override_reason: params.overrideReason ?? null,
          p_client_status: params.clientStatus,
          p_device_id: "web-checkin",
        });

        if (error) {
          throw new Error(error.message);
        }

        const res = data as {
          result: "recorded" | "duplicate" | "unknown" | "rejected";
          check_in_id?: string;
          status_at_scan?: MemberAccessStatus;
          days_left_at_scan?: number | null;
          checked_in_at?: string;
        };

        if (res.result === "recorded") {
          pushRecentScan({
            id: res.check_in_id ?? clientId,
            member_name: params.memberName,
            member_code: params.memberCode,
            outcome: params.outcome,
            status_at_scan: res.status_at_scan ?? params.clientStatus,
            days_left_at_scan: res.days_left_at_scan ?? null,
            checked_in_at: res.checked_in_at ?? nowIso,
          });
          router.refresh();
        }

        return res;
      } catch (err) {
        if (isLikelyNetworkError(err)) {
          setIsOnline(false);
          enqueueOfflineScan({
            client_id: clientId,
            gym_id: gymId,
            member_code: params.memberCode,
            member_name: params.memberName,
            checked_in_at: nowIso,
            device_now: nowIso,
            source: params.source,
            outcome: params.outcome,
            override_reason: params.overrideReason ?? null,
            client_status: params.clientStatus,
            days_left_at_scan: params.daysLeftAtScan,
          });
          return {
            result: "recorded" as const,
            check_in_id: clientId,
            status_at_scan: params.clientStatus,
            days_left_at_scan: params.daysLeftAtScan,
            checked_in_at: nowIso,
          };
        }
        throw err;
      }
    },
    [enqueueOfflineScan, gymId, pushRecentScan, router],
  );

  const evaluateOffline = useCallback(
    (code: string, source: "usb_scanner" | "manual") => {
      const member = snapshot.find((m) => m.member_code === code);
      if (!member) {
        playBeep("info", muted);
        setPanel({ kind: "gray", scannedCode: code });
        return;
      }

      const todayIso = todayInGymTz(timezone);
      const statusRes = calculateMembershipStatus({
        effectiveEndDate: member.effective_end_date,
        today: todayIso,
        expiringThresholdDays,
        graceDays: 0,
      });

      const nowMs = Date.now();
      const nowIso = new Date(nowMs).toISOString();

      if (statusRes.status !== "expired") {
        const dupAt = findLocalDuplicateAt(member.member_code, nowMs);
        if (dupAt) {
          playBeep("info", muted);
          setPanel({
            kind: "blue",
            memberName: member.full_name,
            memberCode: member.member_code,
            duplicateAt: dupAt,
          });
          return;
        }
      }

      if (statusRes.status === "expired") {
        playBeep("error", muted);
        setRedCountdown(CHECKIN_EXPIRED_TIMEOUT_SECONDS);
        setPanel({
          kind: "red",
          memberId: member.id,
          memberName: member.full_name,
          memberCode: member.member_code,
          phone: member.phone,
          planName: member.plan_name,
          effectiveEndDate: member.effective_end_date,
          daysLeft: statusRes.daysLeft,
          source,
        });
        return;
      }

      enqueueOfflineScan({
        client_id: crypto.randomUUID(),
        gym_id: gymId,
        member_code: member.member_code,
        member_name: member.full_name,
        checked_in_at: nowIso,
        device_now: nowIso,
        source,
        outcome: "admitted",
        override_reason: null,
        client_status: statusRes.status,
        days_left_at_scan: statusRes.daysLeft,
      });

      const isWarning = statusRes.status === "expiring";
      playBeep(isWarning ? "warning" : "success", muted);
      setPanel({
        kind: isWarning ? "orange" : "green",
        memberId: member.id,
        memberName: member.full_name,
        memberCode: member.member_code,
        phone: member.phone,
        planName: member.plan_name,
        effectiveEndDate: member.effective_end_date,
        daysLeft: statusRes.daysLeft,
        isLastDay: statusRes.isLastDay,
        checkedInAt: nowIso,
      });
    },
    [
      enqueueOfflineScan,
      expiringThresholdDays,
      findLocalDuplicateAt,
      gymId,
      muted,
      snapshot,
      timezone,
    ],
  );

  const evaluateCode = useCallback(
    async (rawCode: string, source: "usb_scanner" | "manual") => {
      const code = rawCode.trim().toUpperCase();
      if (!code || processingRef.current) return;

      processingRef.current = true;
      setBusy(true);
      setErrorMsg(null);
      setOverrideOpen(false);
      setOverrideReason("");

      try {
        if (!navigator.onLine) {
          setIsOnline(false);
          evaluateOffline(code, source);
          return;
        }

        const supabase = createClient();
        const { data: member, error: memberError } = await supabase
          .from("members")
          .select("id, full_name, member_code, phone")
          .eq("gym_id", gymId)
          .eq("member_code", code)
          .is("anonymized_at", null)
          .maybeSingle();

        if (memberError) {
          throw new Error(memberError.message);
        }

        if (!member) {
          playBeep("info", muted);
          setPanel({ kind: "gray", scannedCode: code });
          return;
        }

        const [
          { data: msRows, error: msError },
          { data: recentRows, error: ciError },
        ] = await Promise.all([
          supabase
            .from("memberships")
            .select("end_date, status, plan:plans(name)")
            .eq("gym_id", gymId)
            .eq("member_id", member.id)
            .order("end_date", { ascending: false }),
          supabase
            .from("check_ins")
            .select("checked_in_at")
            .eq("gym_id", gymId)
            .eq("member_id", member.id)
            .eq("status", "valid")
            .in("outcome", ["admitted", "override"])
            .gte(
              "checked_in_at",
              new Date(
                Date.now() - duplicateWindowMins * 60_000,
              ).toISOString(),
            )
            .order("checked_in_at", { ascending: false })
            .limit(1),
        ]);

        if (msError) throw new Error(msError.message);
        if (ciError) throw new Error(ciError.message);

        const intervals: MembershipInterval[] = (msRows ?? []).map((r) => ({
          status: r.status as "valid" | "voided",
          endDate: r.end_date,
        }));
        const effectiveEndDate = getEffectiveEndDate(intervals);
        const todayIso = todayInGymTz(timezone);
        const statusRes = calculateMembershipStatus({
          effectiveEndDate,
          today: todayIso,
          expiringThresholdDays,
          graceDays: 0,
        });

        const latestValidMs = (msRows ?? []).find((r) => r.status === "valid");
        const rawPlan = latestValidMs?.plan as
          | { name: string }
          | Array<{ name: string }>
          | null
          | undefined;
        const planName = Array.isArray(rawPlan)
          ? (rawPlan[0]?.name ?? null)
          : (rawPlan?.name ?? null);

        const latestCi = recentRows?.[0]?.checked_in_at;
        if (statusRes.status !== "expired" && latestCi) {
          playBeep("info", muted);
          setPanel({
            kind: "blue",
            memberName: member.full_name,
            memberCode: member.member_code,
            duplicateAt: latestCi,
          });
          return;
        }

        if (statusRes.status === "expired") {
          playBeep("error", muted);
          setRedCountdown(CHECKIN_EXPIRED_TIMEOUT_SECONDS);
          setPanel({
            kind: "red",
            memberId: member.id,
            memberName: member.full_name,
            memberCode: member.member_code,
            phone: member.phone ?? "",
            planName,
            effectiveEndDate,
            daysLeft: statusRes.daysLeft,
            source,
          });
          return;
        }

        const rpcRes = await submitCheckInRpc({
          memberCode: member.member_code,
          memberName: member.full_name,
          source,
          outcome: "admitted",
          clientStatus: statusRes.status,
          daysLeftAtScan: statusRes.daysLeft,
        });

        if (rpcRes.result === "duplicate") {
          playBeep("info", muted);
          setPanel({
            kind: "blue",
            memberName: member.full_name,
            memberCode: member.member_code,
            duplicateAt: rpcRes.checked_in_at ?? new Date().toISOString(),
          });
          return;
        }

        if (rpcRes.result === "unknown") {
          playBeep("info", muted);
          setPanel({ kind: "gray", scannedCode: code });
          return;
        }

        if (rpcRes.result === "rejected") {
          playBeep("error", muted);
          setRedCountdown(CHECKIN_EXPIRED_TIMEOUT_SECONDS);
          setPanel({
            kind: "red",
            memberId: member.id,
            memberName: member.full_name,
            memberCode: member.member_code,
            phone: member.phone ?? "",
            planName,
            effectiveEndDate,
            daysLeft: statusRes.daysLeft,
            source,
          });
          return;
        }

        const isWarning = statusRes.status === "expiring";
        playBeep(isWarning ? "warning" : "success", muted);
        setPanel({
          kind: isWarning ? "orange" : "green",
          memberId: member.id,
          memberName: member.full_name,
          memberCode: member.member_code,
          phone: member.phone ?? "",
          planName,
          effectiveEndDate,
          daysLeft: statusRes.daysLeft,
          isLastDay: statusRes.isLastDay,
          checkedInAt: rpcRes.checked_in_at ?? new Date().toISOString(),
        });
      } catch (err) {
        if (isLikelyNetworkError(err)) {
          setIsOnline(false);
          evaluateOffline(code, source);
          return;
        }
        setErrorMsg(
          err instanceof Error ? err.message : "Unable to process check-in.",
        );
        playBeep("error", muted);
      } finally {
        processingRef.current = false;
        setBusy(false);
      }
    },
    [
      duplicateWindowMins,
      evaluateOffline,
      expiringThresholdDays,
      gymId,
      muted,
      submitCheckInRpc,
      timezone,
    ],
  );

  // Global focus-independent USB/Bluetooth HID scanner keydown listener
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      const isEditable =
        tag === "input" ||
        tag === "textarea" ||
        tag === "select" ||
        target?.isContentEditable;

      if (isEditable) {
        return;
      }

      if (e.key === "Escape" || e.key === " ") {
        if (panel.kind !== "idle" && panel.kind !== "red") {
          e.preventDefault();
          resetToIdle();
        }
        burstBufferRef.current = "";
        return;
      }

      const now = performance.now();

      if (e.key === "Enter") {
        const candidate = burstBufferRef.current.trim().toUpperCase();
        burstBufferRef.current = "";
        lastKeyTimeRef.current = 0;

        if (MEMBER_CODE_REGEX.test(candidate)) {
          e.preventDefault();
          void evaluateCode(candidate, "usb_scanner");
        }
        return;
      }

      if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
        if (now - lastKeyTimeRef.current > USB_SCANNER_MAX_KEY_GAP_MS) {
          burstBufferRef.current = e.key;
        } else {
          burstBufferRef.current += e.key;
        }
        lastKeyTimeRef.current = now;
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [evaluateCode, panel.kind, resetToIdle]);

  // Auto-reset timer for Green, Orange, Blue, Gray panels (2.5s)
  useEffect(() => {
    if (
      panel.kind !== "green" &&
      panel.kind !== "orange" &&
      panel.kind !== "blue" &&
      panel.kind !== "gray"
    ) {
      return;
    }
    const timer = setTimeout(() => {
      resetToIdle();
    }, AUTO_RESET_SECONDS * 1000);
    return () => clearTimeout(timer);
  }, [panel, resetToIdle]);

  const handleResolveDenied = useCallback(async () => {
    if (panel.kind !== "red" || processingRef.current) return;
    processingRef.current = true;
    setBusy(true);
    try {
      await submitCheckInRpc({
        memberCode: panel.memberCode,
        memberName: panel.memberName,
        source: panel.source,
        outcome: "denied",
        clientStatus: "expired",
        daysLeftAtScan: panel.daysLeft,
      });
      resetToIdle();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Failed to record denied scan.",
      );
    } finally {
      processingRef.current = false;
      setBusy(false);
    }
  }, [panel, resetToIdle, submitCheckInRpc]);

  // Red (expired) 20-second countdown -> auto-record denied on timeout
  useEffect(() => {
    if (panel.kind !== "red") return;

    const interval = setInterval(() => {
      setRedCountdown((prev) => {
        if (prev <= 1) {
          clearInterval(interval);
          void handleResolveDenied();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(interval);
  }, [handleResolveDenied, panel]);

  async function handleResolveOverride(e: FormEvent) {
    e.preventDefault();
    if (panel.kind !== "red" || processingRef.current) return;

    const reason = overrideReason.trim();
    if (!reason) {
      setErrorMsg("Enter a reason before allowing a one-time entry.");
      return;
    }

    processingRef.current = true;
    setBusy(true);
    setErrorMsg(null);
    try {
      await submitCheckInRpc({
        memberCode: panel.memberCode,
        memberName: panel.memberName,
        source: panel.source,
        outcome: "override",
        overrideReason: reason,
        clientStatus: "expired",
        daysLeftAtScan: panel.daysLeft,
      });
      playBeep("warning", muted);
      resetToIdle();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Failed to record override.",
      );
    } finally {
      processingRef.current = false;
      setBusy(false);
    }
  }

  function handleManualSubmit(e: FormEvent) {
    e.preventDefault();
    const candidate = manualInput.trim().toUpperCase();
    if (!candidate) return;
    if (MEMBER_CODE_REGEX.test(candidate)) {
      setManualInput("");
      void evaluateCode(candidate, "manual");
      return;
    }
    if (searchMatches.length === 1 && searchMatches[0]) {
      setManualInput("");
      void evaluateCode(searchMatches[0].member_code, "manual");
    }
  }

  const searchMatches = useMemo(() => {
    const q = manualInput.trim().toLowerCase();
    if (!q) return [];
    const qDigits = q.replace(/\D/g, "");
    return snapshot
      .filter(
        (m) =>
          m.full_name.toLowerCase().includes(q) ||
          m.member_code.toLowerCase().includes(q) ||
          (qDigits.length >= 3 && m.phone.replace(/\D/g, "").includes(qDigits)),
      )
      .slice(0, 5);
  }, [manualInput, snapshot]);

  return (
    <div className="flex flex-col w-full p-4 sm:p-6 gap-6 max-w-7xl mx-auto">
      {/* Top Diagnostics Strip */}
      <div className="w-full bg-surface-container-lowest rounded-xl shadow-sm p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3 min-w-0">
          <div className="flex items-center gap-2.5 bg-surface-container-low px-3.5 py-2 rounded-lg">
            <span className="relative flex h-2.5 w-2.5">
              <span
                className={`absolute inline-flex h-full w-full rounded-full opacity-75 ${
                  isOnline ? "bg-[#16a34a] animate-ping" : "bg-[#f59e0b]"
                }`}
              />
              <span
                className={`relative inline-flex rounded-full h-2.5 w-2.5 ${
                  isOnline ? "bg-[#16a34a]" : "bg-[#f59e0b]"
                }`}
              />
            </span>
            <div className="flex flex-col">
              <span className="text-[11px] text-on-surface font-bold tracking-wider uppercase">
                USB / Keyboard Scanner Ready
              </span>
              <span className="text-[11px] text-on-surface-variant">
                {isOnline
                  ? `Online \u2022 ${snapshot.length} members cached`
                  : `Offline \u2014 ${queue.length} ${queue.length === 1 ? "scan" : "scans"} queued`}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 bg-surface-container-low px-3.5 py-2 rounded-lg">
            <span className="material-symbols-outlined text-[18px] text-primary">
              groups
            </span>
            <div className="flex flex-col">
              <span className="text-[11px] text-on-surface font-bold tracking-wider uppercase">
                {gymName}
              </span>
              <span className="text-[11px] text-on-surface-variant">
                Duplicate window: {duplicateWindowMins} mins
              </span>
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setMuted((m) => !m)}
          className="flex items-center gap-1.5 bg-surface-container-low hover:bg-surface-container-high text-on-surface px-3.5 py-2 rounded-lg transition-colors cursor-pointer"
        >
          <span className="material-symbols-outlined text-[18px] text-primary">
            {muted ? "volume_off" : "volume_up"}
          </span>
          <span className="text-[11px] font-bold uppercase tracking-wider">
            {muted ? "Chime Muted" : "Chime Active"}
          </span>
        </button>
      </div>

      {(!isOnline || queue.length > 0) && (
        <div
          role="status"
          className={`rounded-xl px-4 py-3 text-[13px] font-bold flex items-center justify-between gap-3 flex-wrap ${
            !isOnline
              ? "bg-[#fef3c7] text-[#b45309]"
              : "bg-[#dbeafe] text-[#1d4ed8]"
          }`}
        >
          <div className="flex items-center gap-2">
            <span className="material-symbols-outlined text-[20px]">
              {!isOnline ? "wifi_off" : "cloud_upload"}
            </span>
            <span>
              {!isOnline
                ? `Offline \u2014 ${queue.length} ${queue.length === 1 ? "scan" : "scans"} queued (evaluating against ${snapshot.length} cached members)`
                : `${queue.length} queued offline ${queue.length === 1 ? "scan" : "scans"} syncing...`}
            </span>
          </div>
          {isOnline && queue.length > 0 && (
            <button
              type="button"
              disabled={flushing}
              onClick={() => void flushQueue()}
              className="px-3 py-1 rounded-lg bg-[#1d4ed8] text-white text-[12px] font-bold cursor-pointer disabled:opacity-60"
            >
              {flushing ? "Syncing..." : "Sync Now"}
            </button>
          )}
        </div>
      )}

      {errorMsg && (
        <div
          role="alert"
          className="rounded-xl bg-error-container text-on-error-container px-4 py-3 text-[13px] font-semibold flex items-center gap-2"
        >
          <span className="material-symbols-outlined text-[18px]">error</span>
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Central Split Scanner Terminal */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Left: Result Panel (7 cols) */}
        <div className="lg:col-span-7 bg-surface-container-lowest rounded-xl shadow-md p-6 sm:p-8 flex flex-col justify-between min-h-[380px] relative overflow-hidden">
          {panel.kind === "idle" && (
            <div className="flex-1 flex flex-col items-center justify-center text-center gap-4 py-8">
              <div className="w-20 h-20 rounded-2xl bg-primary-fixed/40 text-primary flex items-center justify-center">
                <span className="material-symbols-outlined text-[42px]">
                  qr_code_scanner
                </span>
              </div>
              <div className="flex flex-col gap-1 max-w-md">
                <h1 className="text-[24px] font-extrabold text-on-surface">
                  Ready for Member Scan
                </h1>
                <p className="text-[14px] text-on-surface-variant">
                  Scan a member QR pass with the USB scanner or enter a code /
                  name on the right for manual check-in.
                </p>
              </div>
            </div>
          )}

          {(panel.kind === "green" || panel.kind === "orange") && (
            <>
              <div className="flex flex-col gap-6">
                <div className="flex items-center justify-between gap-3 flex-wrap">
                  <div
                    className={`inline-flex items-center gap-2 px-4 py-1.5 rounded-full font-extrabold text-[13px] uppercase tracking-wider ${
                      panel.kind === "green"
                        ? "bg-[#dcfce7] text-[#15803d]"
                        : "bg-[#fef3c7] text-[#b45309]"
                    }`}
                  >
                    <span className="material-symbols-outlined text-[20px]">
                      {panel.kind === "green" ? "verified" : "warning"}
                    </span>
                    <span>
                      {panel.kind === "green"
                        ? "Access Granted"
                        : panel.isLastDay
                          ? "Expiring — Last Day"
                          : `Expiring — ${panel.daysLeft}d Left`}
                    </span>
                  </div>
                  <span className="text-[12px] font-bold text-on-surface-variant uppercase tracking-wider">
                    {formatTime(panel.checkedInAt, clockStyle, { timezone })}
                  </span>
                </div>

                <div className="flex flex-col sm:flex-row items-center sm:items-start gap-5">
                  <div
                    className={`w-24 h-24 rounded-2xl font-extrabold text-[28px] flex items-center justify-center flex-shrink-0 ${
                      panel.kind === "green"
                        ? "bg-[#dcfce7] text-[#15803d]"
                        : "bg-[#fef3c7] text-[#b45309]"
                    }`}
                  >
                    {getInitials(panel.memberName)}
                  </div>
                  <div className="flex flex-col gap-1.5 text-center sm:text-left">
                    <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2">
                      <h2 className="text-[30px] font-extrabold text-on-surface leading-tight">
                        {panel.memberName}
                      </h2>
                      <span className="bg-surface-container-high text-on-surface-variant font-mono text-[12px] px-2.5 py-0.5 rounded-md font-bold">
                        {panel.memberCode}
                      </span>
                    </div>
                    <p className="text-[16px] font-bold text-primary">
                      {panel.planName ?? "Membership"}
                    </p>
                    <p className="text-[14px] text-on-surface-variant">
                      Valid through:{" "}
                      <strong className="text-on-surface">
                        {panel.effectiveEndDate
                          ? formatEthiopianDate(panel.effectiveEndDate)
                          : "—"}
                      </strong>{" "}
                      &bull; {panel.phone}
                    </p>
                    {panel.kind === "orange" && (
                      <div className="flex items-center gap-3 pt-2 flex-wrap">
                        <p className="text-[13px] font-bold text-[#b45309]">
                          Remind member to renew at the front desk.
                        </p>
                        <Link
                          href={`/members/${panel.memberId}?renew=1`}
                          className="h-9 px-3.5 rounded-lg bg-primary-container hover:bg-primary text-on-primary text-[12px] font-bold inline-flex items-center gap-1"
                        >
                          <span className="material-symbols-outlined text-[16px]">
                            autorenew
                          </span>
                          <span>Record renewal</span>
                        </Link>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              <div className="mt-6 pt-4 bg-surface-container-low px-4 py-3 rounded-xl flex items-center justify-between">
                <span className="text-[13px] font-semibold text-on-surface">
                  Auto-resetting in {AUTO_RESET_SECONDS}s
                </span>
                <button
                  type="button"
                  onClick={resetToIdle}
                  className="px-2.5 py-1 rounded bg-surface-container-highest text-on-surface text-[11px] font-bold uppercase cursor-pointer"
                >
                  Space / Esc to Clear
                </button>
              </div>
            </>
          )}

          {panel.kind === "red" && (
            <>
              <div className="flex flex-col gap-5">
                <div className="flex items-center justify-between gap-3 flex-wrap">
                  <div className="inline-flex items-center gap-2 bg-error-container text-on-error-container px-4 py-1.5 rounded-full font-extrabold text-[13px] uppercase tracking-wider">
                    <span className="material-symbols-outlined text-[20px]">
                      block
                    </span>
                    <span>Membership Expired</span>
                  </div>
                  <span className="text-[12px] font-bold text-error uppercase tracking-wider">
                    Auto-denying in {redCountdown}s
                  </span>
                </div>

                <div className="flex flex-col sm:flex-row items-center sm:items-start gap-5">
                  <div className="w-24 h-24 rounded-2xl bg-error-container text-on-error-container font-extrabold text-[28px] flex items-center justify-center flex-shrink-0">
                    {getInitials(panel.memberName)}
                  </div>
                  <div className="flex flex-col gap-1.5 text-center sm:text-left">
                    <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2">
                      <h2 className="text-[30px] font-extrabold text-on-surface leading-tight">
                        {panel.memberName}
                      </h2>
                      <span className="bg-surface-container-high text-on-surface-variant font-mono text-[12px] px-2.5 py-0.5 rounded-md font-bold">
                        {panel.memberCode}
                      </span>
                    </div>
                    <p className="text-[14px] text-error font-bold">
                      {panel.effectiveEndDate
                        ? `Expired on ${formatEthiopianDate(panel.effectiveEndDate)} (${Math.abs(panel.daysLeft ?? 0)}d ago)`
                        : "No valid membership found"}
                    </p>
                    <p className="text-[13px] text-on-surface-variant">
                      Renew at the front desk &bull; {panel.phone}
                    </p>
                  </div>
                </div>

                {overrideOpen && (
                  <form
                    onSubmit={handleResolveOverride}
                    className="bg-surface-container-low p-4 rounded-xl flex flex-col gap-3"
                  >
                    <label
                      htmlFor="override-reason"
                      className="text-[12px] font-bold uppercase tracking-wider text-on-surface-variant"
                    >
                      Allow Once Reason (Required)
                    </label>
                    <input
                      id="override-reason"
                      type="text"
                      autoFocus
                      required
                      value={overrideReason}
                      onChange={(e) => setOverrideReason(e.target.value)}
                      placeholder="e.g. Forgot wallet, paying tomorrow"
                      className="w-full h-11 px-3.5 rounded-xl bg-surface-container-lowest text-on-surface font-semibold text-[14px] border border-outline-variant/60 focus:outline-none focus:border-primary"
                    />
                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setOverrideOpen(false)}
                        className="h-10 px-4 rounded-xl bg-surface-container-high text-on-surface font-semibold text-[13px] cursor-pointer"
                      >
                        Back
                      </button>
                      <button
                        type="submit"
                        disabled={busy}
                        className="h-10 px-4 rounded-xl bg-[#b45309] text-white font-semibold text-[13px] cursor-pointer disabled:opacity-60"
                      >
                        {busy ? "Saving..." : "Confirm Allow Once"}
                      </button>
                    </div>
                  </form>
                )}
              </div>

              {!overrideOpen && (
                <div className="mt-6 pt-4 flex items-center gap-3 flex-wrap">
                  <Link
                    href={`/members/${panel.memberId}?renew=1`}
                    className="h-11 px-5 rounded-xl bg-primary-container hover:bg-primary text-on-primary font-bold text-[13px] inline-flex items-center gap-1.5"
                  >
                    <span className="material-symbols-outlined text-[18px]">
                      autorenew
                    </span>
                    <span>Record renewal</span>
                  </Link>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setOverrideOpen(true)}
                    className="h-11 px-5 rounded-xl bg-[#fef3c7] hover:bg-[#fde68a] text-[#b45309] font-bold text-[13px] cursor-pointer"
                  >
                    Allow Once (Override)
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleResolveDenied()}
                    className="h-11 px-5 rounded-xl bg-error text-on-error font-bold text-[13px] cursor-pointer disabled:opacity-60"
                  >
                    {busy ? "Recording..." : "Cancel (Deny Entry)"}
                  </button>
                </div>
              )}
            </>
          )}

          {panel.kind === "blue" && (
            <>
              <div className="flex-1 flex flex-col items-center justify-center text-center gap-4 py-6">
                <div className="w-16 h-16 rounded-2xl bg-[#dbeafe] text-[#2563eb] flex items-center justify-center">
                  <span className="material-symbols-outlined text-[36px]">
                    info
                  </span>
                </div>
                <div className="flex flex-col gap-1">
                  <span className="text-[12px] font-extrabold uppercase tracking-wider text-[#2563eb]">
                    Duplicate Scan
                  </span>
                  <h2 className="text-[26px] font-extrabold text-on-surface">
                    {panel.memberName}
                  </h2>
                  <p className="text-[15px] font-bold text-[#2563eb]">
                    Already checked in at{" "}
                    {formatTime(panel.duplicateAt, clockStyle, { timezone })}
                  </p>
                  <p className="text-[12px] text-on-surface-variant font-mono">
                    {panel.memberCode} &bull; No duplicate row created
                  </p>
                </div>
              </div>
              <div className="mt-4 bg-surface-container-low px-4 py-3 rounded-xl flex items-center justify-between">
                <span className="text-[13px] font-semibold text-on-surface">
                  Auto-resetting in {AUTO_RESET_SECONDS}s
                </span>
                <button
                  type="button"
                  onClick={resetToIdle}
                  className="px-2.5 py-1 rounded bg-surface-container-highest text-on-surface text-[11px] font-bold uppercase cursor-pointer"
                >
                  Clear
                </button>
              </div>
            </>
          )}

          {panel.kind === "gray" && (
            <>
              <div className="flex-1 flex flex-col items-center justify-center text-center gap-4 py-6">
                <div className="w-16 h-16 rounded-2xl bg-surface-container-high text-on-surface-variant flex items-center justify-center">
                  <span className="material-symbols-outlined text-[36px]">
                    help_outline
                  </span>
                </div>
                <div className="flex flex-col gap-1">
                  <span className="text-[12px] font-extrabold uppercase tracking-wider text-on-surface-variant">
                    Unknown Code
                  </span>
                  <h2 className="text-[24px] font-extrabold text-on-surface font-mono">
                    {panel.scannedCode}
                  </h2>
                  <p className="text-[14px] text-on-surface-variant">
                    This member code is not registered at {gymName}.
                  </p>
                </div>
              </div>
              <div className="mt-4 bg-surface-container-low px-4 py-3 rounded-xl flex items-center justify-between">
                <span className="text-[13px] font-semibold text-on-surface">
                  Auto-resetting in {AUTO_RESET_SECONDS}s
                </span>
                <button
                  type="button"
                  onClick={resetToIdle}
                  className="px-2.5 py-1 rounded bg-surface-container-highest text-on-surface text-[11px] font-bold uppercase cursor-pointer"
                >
                  Clear
                </button>
              </div>
            </>
          )}
        </div>

        {/* Right: Manual Check-In & Quick Lookup (5 cols) */}
        <div className="lg:col-span-5 bg-surface-container-lowest rounded-xl shadow-md p-6 flex flex-col justify-between gap-5">
          <div className="flex flex-col gap-4">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-primary tracking-widest uppercase flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-primary animate-pulse" />
                Manual Check-In / Code Entry
              </span>
            </div>

            <form onSubmit={handleManualSubmit} className="relative">
              <span className="material-symbols-outlined absolute left-3.5 top-1/2 -translate-y-1/2 text-primary text-[22px]">
                qr_code_scanner
              </span>
              <input
                type="text"
                value={manualInput}
                onChange={(e) => setManualInput(e.target.value)}
                placeholder="Type M-XXXXXXX, name, or +251..."
                className="w-full h-14 pl-11 pr-20 rounded-xl bg-surface-container-low text-on-surface font-semibold text-[14px] border border-outline-variant/50 focus:bg-surface-container-lowest focus:border-primary focus:outline-none"
              />
              <button
                type="submit"
                disabled={busy}
                className="absolute right-2 top-1/2 -translate-y-1/2 h-10 px-3 rounded-lg bg-primary-container hover:bg-primary text-on-primary text-[12px] font-bold uppercase cursor-pointer disabled:opacity-50"
              >
                Check In
              </button>
            </form>

            {searchMatches.length > 0 && (
              <div className="flex flex-col gap-1.5 bg-surface-container-low rounded-xl p-2">
                {searchMatches.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      setManualInput("");
                      void evaluateCode(m.member_code, "manual");
                    }}
                    className="w-full p-2.5 rounded-lg bg-surface-container-lowest hover:bg-secondary-container/40 text-left flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <div className="flex flex-col min-w-0">
                      <span className="text-[13px] font-bold text-on-surface truncate">
                        {m.full_name}
                      </span>
                      <span className="text-[11px] text-on-surface-variant font-mono">
                        {m.member_code} &bull; {m.phone}
                      </span>
                    </div>
                    <span className="text-[11px] font-bold text-primary">
                      Select
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="bg-surface-container-low rounded-xl p-4 flex flex-col gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-on-surface-variant">
              Desk Shortcuts
            </span>
            <div className="grid grid-cols-2 gap-2 text-[12px] text-on-surface">
              <div className="flex items-center gap-2">
                <kbd className="px-1.5 py-0.5 rounded bg-surface-container-highest font-bold text-[11px]">
                  SPACE
                </kbd>
                <span>Clear result</span>
              </div>
              <div className="flex items-center gap-2">
                <kbd className="px-1.5 py-0.5 rounded bg-surface-container-highest font-bold text-[11px]">
                  ESC
                </kbd>
                <span>Reset screen</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Strip: Last 5 Scans */}
      <div className="w-full flex flex-col gap-3">
        <div className="flex items-center gap-2">
          <h2 className="text-[18px] font-bold text-on-surface">
            Recent Check-In Activity
          </h2>
          <span className="bg-surface-container-high text-on-surface-variant text-[11px] px-2.5 py-0.5 rounded-full font-bold">
            Last 5 Scans
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-4">
          {recentScans.length === 0 ? (
            <div className="col-span-full bg-surface-container-lowest rounded-xl p-5 text-[13px] text-on-surface-variant shadow-sm">
              No check-ins recorded yet today.
            </div>
          ) : (
            recentScans.map((scan) => (
              <div
                key={scan.id}
                className="bg-surface-container-lowest rounded-xl p-4 shadow-sm flex flex-col justify-between gap-3"
              >
                <div className="flex items-center gap-2.5">
                  <div className="w-10 h-10 rounded-xl bg-surface-container-high text-on-surface font-bold text-[13px] flex items-center justify-center flex-shrink-0">
                    {getInitials(scan.member_name)}
                  </div>
                  <div className="flex flex-col min-w-0">
                    <span className="text-[13px] font-bold text-on-surface truncate">
                      {scan.member_name}
                    </span>
                    <span className="text-[11px] text-on-surface-variant font-mono truncate">
                      {scan.member_code}
                    </span>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold ${
                      scan.outcome === "denied"
                        ? "bg-error-container text-on-error-container"
                        : scan.outcome === "override" ||
                            scan.status_at_scan === "expiring" ||
                            scan.status_at_scan === "grace"
                          ? "bg-[#fef3c7] text-[#b45309]"
                          : "bg-[#dcfce7] text-[#15803d]"
                    }`}
                  >
                    {scan.outcome === "denied"
                      ? "Denied"
                      : scan.outcome === "override"
                        ? "Override"
                        : scan.status_at_scan === "expiring"
                          ? "Expiring"
                          : "Admitted"}
                  </span>
                  <span className="text-[11px] text-on-surface-variant font-medium">
                    {formatTime(scan.checked_in_at, clockStyle, { timezone })}
                  </span>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
