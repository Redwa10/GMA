"use client";

import { useMemo, useRef, useState, type ChangeEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  calculateEndDate,
  daysInEthiopianMonth,
  ETHIOPIAN_PHONE_REGEX,
  fromEthiopian,
  toEthiopian,
} from "@gympass/shared";
import { createClient } from "@/lib/supabase/client";
import { formatEthiopianDate } from "@/lib/ethiopian-format";

export interface ImportPlanOption {
  id: string;
  name: string;
  duration_days: number;
  price_birr: number;
}

interface ImportMembersClientProps {
  gymId: string;
  gymName: string;
  gymSlug: string;
  todayIso: string;
  plans: ImportPlanOption[];
  existingPhoneDigits: string[];
}

interface ParsedCsvRow {
  rowNumber: number;
  fullName: string;
  rawPhone: string;
  normalizedPhone: string;
  planName: string;
  plan: ImportPlanOption | null;
  startDateEc: string;
  startDateIso: string | null;
  endDateEc: string;
  endDateIso: string | null;
  amountBirr: string;
  paymentMethod: string;
  errors: string[];
}

interface ServerImportError {
  row_number: number;
  field: string;
  message: string;
}

type PreviewFilter = "all" | "valid" | "errors";

function normalizePhone(raw: string): string {
  const digits = raw.replace(/[^\d+]/g, "");
  if (digits.startsWith("+")) return digits;
  if (digits.startsWith("251")) return `+${digits}`;
  if (digits.startsWith("0")) return `+251${digits.slice(1)}`;
  if (/^[79]\d{8}$/.test(digits)) return `+251${digits}`;
  return digits;
}

function parseEthiopianDateString(
  raw: string,
): { iso: string | null; error: string | null } {
  const cleaned = raw.trim();
  const match = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(cleaned);
  if (!match) {
    return { iso: null, error: "Expected YYYY-MM-DD (Ethiopian calendar)" };
  }
  const year = Number.parseInt(match[1], 10);
  const month = Number.parseInt(match[2], 10);
  const day = Number.parseInt(match[3], 10);

  if (year < 2000 || year > 2100) {
    return { iso: null, error: "Ethiopian year must be between 2000 and 2100" };
  }
  if (month < 1 || month > 13) {
    return { iso: null, error: "Ethiopian month must be between 1 and 13" };
  }
  const maxDays = daysInEthiopianMonth(year, month);
  if (day < 1 || day > maxDays) {
    return {
      iso: null,
      error: `Day must be 1..${maxDays} for Ethiopian month ${month}`,
    };
  }
  return { iso: fromEthiopian(year, month, day), error: null };
}

/**
 * RFC-4180 compliant CSV parser (handles quoted cells, escaped quotes, CRLF/LF, UTF-8 BOM).
 */
function parseCsvText(rawText: string): string[][] {
  const text = rawText.replace(/^\uFEFF/, "");
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\r" || ch === "\n") {
      if (ch === "\r" && text[i + 1] === "\n") {
        i += 1;
      }
      row.push(field);
      if (row.some((cell) => cell.trim() !== "")) {
        rows.push(row);
      }
      row = [];
      field = "";
    } else {
      field += ch;
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field);
    if (row.some((cell) => cell.trim() !== "")) {
      rows.push(row);
    }
  }

  return rows;
}

export function ImportMembersClient({
  gymId,
  gymName,
  gymSlug,
  todayIso,
  plans,
  existingPhoneDigits,
}: ImportMembersClientProps) {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [fileName, setFileName] = useState<string | null>(null);
  const [parsedRows, setParsedRows] = useState<ParsedCsvRow[]>([]);
  const [parseError, setParseError] = useState<string | null>(null);
  const [filter, setFilter] = useState<PreviewFilter>("all");

  const [requestId, setRequestId] = useState<string>(() => crypto.randomUUID());
  const [importing, setImporting] = useState(false);
  const [serverErrors, setServerErrors] = useState<ServerImportError[]>([]);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [importSummary, setImportSummary] = useState<{
    importedCount: number;
    paymentsCount: number;
  } | null>(null);

  const existingPhoneSet = useMemo(
    () => new Set(existingPhoneDigits),
    [existingPhoneDigits],
  );

  const plansByLowerName = useMemo(() => {
    const map = new Map<string, ImportPlanOption>();
    for (const p of plans) {
      map.set(p.name.trim().toLowerCase(), p);
    }
    return map;
  }, [plans]);

  const stats = useMemo(() => {
    let valid = 0;
    let invalid = 0;
    let withPayment = 0;
    for (const r of parsedRows) {
      if (r.errors.length === 0) {
        valid += 1;
        if (r.amountBirr && r.paymentMethod) withPayment += 1;
      } else {
        invalid += 1;
      }
    }
    return { total: parsedRows.length, valid, invalid, withPayment };
  }, [parsedRows]);

  const visibleRows = useMemo(() => {
    if (filter === "valid") return parsedRows.filter((r) => r.errors.length === 0);
    if (filter === "errors") return parsedRows.filter((r) => r.errors.length > 0);
    return parsedRows;
  }, [filter, parsedRows]);

  function handleDownloadTemplate() {
    const todayEth = toEthiopian(todayIso);
    const sampleStartEc = `${todayEth.year}-${String(todayEth.month).padStart(2, "0")}-${String(todayEth.day).padStart(2, "0")}`;
    const samplePlan = plans[0]?.name ?? "Monthly";
    const samplePrice = plans[0]?.price_birr ?? 1500;

    const lines = [
      "full_name,phone,plan_name,start_date_ec,end_date_ec,amount_birr,payment_method",
      `"Abebe Bikila",+251911223344,"${samplePlan}",${sampleStartEc},,,`,
      `"Sara Tadesse",+251911223355,"${samplePlan}",${sampleStartEc},,${samplePrice},cash`,
    ];

    const blob = new Blob([lines.join("\n")], {
      type: "text/csv;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${gymSlug}-members-import-template.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  async function handleFileSelect(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    setParseError(null);
    setSubmitError(null);
    setServerErrors([]);
    setImportSummary(null);
    setRequestId(crypto.randomUUID());

    try {
      const text = await file.text();
      const matrix = parseCsvText(text);
      if (matrix.length < 2) {
        setFileName(file.name);
        setParsedRows([]);
        setParseError(
          "CSV must contain a header row and at least one member row.",
        );
        return;
      }

      const headers = matrix[0].map((h) => h.trim().toLowerCase());
      const colIndex = (name: string) => headers.indexOf(name);

      const idxName = colIndex("full_name");
      const idxPhone = colIndex("phone");
      const idxPlan = colIndex("plan_name");
      const idxStart = colIndex("start_date_ec");
      const idxEnd = colIndex("end_date_ec");
      const idxAmount = colIndex("amount_birr");
      const idxMethod = colIndex("payment_method");

      const missingRequired = [
        idxName === -1 ? "full_name" : null,
        idxPhone === -1 ? "phone" : null,
        idxPlan === -1 ? "plan_name" : null,
        idxStart === -1 ? "start_date_ec" : null,
      ].filter((x): x is string => Boolean(x));

      if (missingRequired.length > 0) {
        setFileName(file.name);
        setParsedRows([]);
        setParseError(
          `Missing required CSV column(s): ${missingRequired.join(", ")}. Download the template for exact headers.`,
        );
        return;
      }

      const seenPhones = new Set<string>();
      const rows: ParsedCsvRow[] = [];

      for (let i = 1; i < matrix.length; i++) {
        const cols = matrix[i];
        const cell = (idx: number) => (idx >= 0 ? (cols[idx] ?? "").trim() : "");

        const fullName = cell(idxName);
        const rawPhone = cell(idxPhone);
        const normalizedPhone = normalizePhone(rawPhone);
        const planName = cell(idxPlan);
        const startDateEc = cell(idxStart);
        const endDateEc = cell(idxEnd);
        const amountBirr = cell(idxAmount);
        const paymentMethod = cell(idxMethod).toLowerCase();

        const errors: string[] = [];

        if (!fullName) {
          errors.push("full_name is required");
        }

        if (!ETHIOPIAN_PHONE_REGEX.test(normalizedPhone)) {
          errors.push("phone must be +2519XXXXXXXX or +2517XXXXXXXX");
        } else {
          const digits = normalizedPhone.replace(/\D/g, "");
          if (seenPhones.has(digits)) {
            errors.push("duplicate phone inside CSV");
          } else {
            seenPhones.add(digits);
            if (existingPhoneSet.has(digits)) {
              errors.push("phone already registered in this gym");
            }
          }
        }

        const plan = plansByLowerName.get(planName.toLowerCase()) ?? null;
        if (!plan) {
          errors.push(
            planName
              ? `unknown or inactive plan "${planName}"`
              : "plan_name is required",
          );
        }

        let startDateIso: string | null = null;
        if (!startDateEc) {
          errors.push("start_date_ec is required");
        } else {
          const parsedStart = parseEthiopianDateString(startDateEc);
          if (parsedStart.error) {
            errors.push(`start_date_ec: ${parsedStart.error}`);
          } else {
            startDateIso = parsedStart.iso;
          }
        }

        let endDateIso: string | null = null;
        if (endDateEc) {
          const parsedEnd = parseEthiopianDateString(endDateEc);
          if (parsedEnd.error) {
            errors.push(`end_date_ec: ${parsedEnd.error}`);
          } else {
            endDateIso = parsedEnd.iso;
            if (startDateIso && endDateIso && endDateIso < startDateIso) {
              errors.push("end_date_ec cannot be before start_date_ec");
            }
          }
        } else if (startDateIso && plan) {
          endDateIso = calculateEndDate(startDateIso, plan.duration_days);
        }

        if (
          (amountBirr && !paymentMethod) ||
          (!amountBirr && paymentMethod)
        ) {
          errors.push(
            "provide both amount_birr and payment_method, or leave both blank",
          );
        } else if (amountBirr && paymentMethod) {
          const num = Number(amountBirr);
          if (!Number.isFinite(num) || num <= 0) {
            errors.push("amount_birr must be > 0");
          }
          if (
            paymentMethod !== "cash" &&
            paymentMethod !== "mobile_money" &&
            paymentMethod !== "bank_transfer"
          ) {
            errors.push(
              "payment_method must be cash, mobile_money, or bank_transfer",
            );
          }
        }

        rows.push({
          rowNumber: i,
          fullName,
          rawPhone,
          normalizedPhone,
          planName,
          plan,
          startDateEc,
          startDateIso,
          endDateEc,
          endDateIso,
          amountBirr,
          paymentMethod,
          errors,
        });
      }

      if (rows.length > 1000) {
        setParseError(
          `CSV has ${rows.length} rows. Please split into batches of at most 1,000 rows.`,
        );
      }

      setFileName(file.name);
      setParsedRows(rows);
      setFilter("all");
    } catch {
      setParseError("Could not read the selected CSV file.");
    }
  }

  async function handleCommitImport() {
    if (importing || stats.total === 0 || stats.invalid > 0 || stats.total > 1000) {
      return;
    }

    setImporting(true);
    setSubmitError(null);
    setServerErrors([]);
    try {
      const payload = parsedRows.map((r) => ({
        full_name: r.fullName,
        phone: r.normalizedPhone,
        plan_id: r.plan?.id ?? "",
        start_date: r.startDateIso ?? "",
        end_date: r.endDateEc ? r.endDateIso : null,
        amount_birr: r.amountBirr || null,
        payment_method: r.paymentMethod || null,
      }));

      const supabase = createClient();
      const { data, error } = await supabase.rpc("import_members_csv", {
        p_gym_id: gymId,
        p_request_id: requestId,
        p_rows: payload,
      });

      if (error) {
        setSubmitError(error.message);
        return;
      }

      const res = data as {
        result: "imported" | "validation_failed";
        imported_count: number;
        payments_count: number;
        errors: ServerImportError[];
      };

      if (res.result === "validation_failed") {
        setServerErrors(res.errors ?? []);
        setSubmitError(
          "Server validation failed — zero rows were imported. Fix the flagged rows and re-upload.",
        );
        return;
      }

      setImportSummary({
        importedCount: res.imported_count,
        paymentsCount: res.payments_count,
      });
      router.refresh();
    } catch {
      setSubmitError("Import failed due to a network error. Please try again.");
    } finally {
      setImporting(false);
    }
  }

  return (
    <div className="px-4 sm:px-6 lg:px-8 py-6 flex flex-col gap-6 max-w-7xl mx-auto w-full">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="flex flex-col min-w-0">
          <div className="flex items-center gap-1.5 text-on-surface-variant text-[12px] font-semibold uppercase tracking-wider mb-1">
            <Link href="/members" className="hover:text-primary">
              Members
            </Link>
            <span>/</span>
            <span className="text-primary font-bold">CSV Import</span>
          </div>
          <h1 className="text-[24px] sm:text-[28px] font-extrabold text-on-surface tracking-tight">
            Bulk Member Import (CSV)
          </h1>
          <p className="text-[14px] text-on-surface-variant mt-1 max-w-3xl">
            Migrate existing members into {gymName} with Ethiopian calendar
            dates (<code className="font-mono">start_date_ec</code>, optional{" "}
            <code className="font-mono">end_date_ec</code>). Payment columns are
            optional so migrated balances do not inflate today&apos;s revenue.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={handleDownloadTemplate}
            className="h-11 px-4 rounded-xl bg-surface-container-lowest border border-outline-variant/60 hover:bg-surface-container text-on-surface font-semibold text-[13px] shadow-xs flex items-center gap-2 cursor-pointer"
          >
            <span className="material-symbols-outlined text-[18px] text-primary">
              download
            </span>
            <span>Download Template (.CSV)</span>
          </button>
          <Link
            href="/members"
            className="h-11 px-4 rounded-xl bg-surface-container-high hover:bg-surface-container-highest text-on-surface font-semibold text-[13px] flex items-center gap-1.5"
          >
            <span className="material-symbols-outlined text-[18px]">
              arrow_back
            </span>
            <span>Members</span>
          </Link>
        </div>
      </div>

      {/* Active Plans Reference Strip */}
      <div className="bg-surface-container-lowest rounded-xl p-4 shadow-sm flex flex-wrap items-center gap-2 text-[12px]">
        <span className="font-bold text-on-surface-variant uppercase tracking-wider mr-1">
          Active Plan Names:
        </span>
        {plans.length === 0 ? (
          <span className="text-error font-semibold">
            No active plans found. Create a plan on /plans before importing.
          </span>
        ) : (
          plans.map((p) => (
            <span
              key={p.id}
              className="px-2.5 py-1 rounded-full bg-surface-container-low text-on-surface font-semibold"
            >
              {p.name}{" "}
              <span className="text-on-surface-variant font-normal">
                ({p.duration_days}d · {p.price_birr} ETB)
              </span>
            </span>
          ))
        )}
      </div>

      {/* Success Banner */}
      {importSummary ? (
        <div className="rounded-2xl bg-[#dcfce7] border border-[#86efac] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <span className="material-symbols-outlined text-[24px] text-[#15803d]">
              check_circle
            </span>
            <div>
              <h2 className="text-[16px] font-extrabold text-[#15803d]">
                Import Complete — {importSummary.importedCount} member
                {importSummary.importedCount === 1 ? "" : "s"} added
              </h2>
              <p className="text-[13px] text-[#166534] mt-0.5">
                Created {importSummary.importedCount} membership
                {importSummary.importedCount === 1 ? "" : "s"} and{" "}
                {importSummary.paymentsCount} recorded payment
                {importSummary.paymentsCount === 1 ? "" : "s"} atomically.
              </p>
            </div>
          </div>
          <Link
            href="/members"
            className="h-11 px-5 rounded-xl bg-[#15803d] hover:bg-[#166534] text-white font-bold text-[13px] flex items-center justify-center gap-1.5 shrink-0"
          >
            <span>View Members Directory</span>
            <span className="material-symbols-outlined text-[18px]">
              arrow_forward
            </span>
          </Link>
        </div>
      ) : null}

      {/* Upload Dropzone / File Summary */}
      <div className="bg-surface-container-lowest rounded-2xl p-6 shadow-sm flex flex-col gap-4">
        <input
          ref={fileInputRef}
          type="file"
          accept=".csv,text/csv"
          onChange={handleFileSelect}
          className="hidden"
        />

        {!fileName ? (
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={plans.length === 0}
            className="w-full rounded-2xl border-2 border-dashed border-outline-variant hover:border-primary bg-surface-container-low/60 p-10 flex flex-col items-center justify-center gap-2 text-center transition-colors cursor-pointer disabled:opacity-50"
          >
            <div className="w-14 h-14 rounded-2xl bg-surface-container-lowest shadow-xs flex items-center justify-center text-primary">
              <span className="material-symbols-outlined text-[32px]">
                upload_file
              </span>
            </div>
            <p className="text-[16px] font-bold text-on-surface">
              Click to choose a CSV file
            </p>
            <p className="text-[12px] text-on-surface-variant max-w-md">
              Columns: <code className="font-mono">full_name</code>,{" "}
              <code className="font-mono">phone</code>,{" "}
              <code className="font-mono">plan_name</code>,{" "}
              <code className="font-mono">start_date_ec</code> (YYYY-MM-DD),
              plus optional <code className="font-mono">end_date_ec</code>,{" "}
              <code className="font-mono">amount_birr</code>,{" "}
              <code className="font-mono">payment_method</code>.
            </p>
          </button>
        ) : (
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="flex items-center gap-4 min-w-0">
              <div className="w-12 h-12 rounded-2xl bg-surface-container-low flex items-center justify-center text-primary shrink-0">
                <span className="material-symbols-outlined text-[28px]">
                  dataset
                </span>
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[16px] font-extrabold text-on-surface truncate">
                    {fileName}
                  </span>
                  {stats.invalid === 0 && stats.total > 0 ? (
                    <span className="px-2.5 py-0.5 rounded-full bg-[#dcfce7] text-[#15803d] text-[11px] font-bold">
                      ALL {stats.valid} ROWS VALID
                    </span>
                  ) : stats.total > 0 ? (
                    <span className="px-2.5 py-0.5 rounded-full bg-error-container text-on-error-container text-[11px] font-bold">
                      {stats.invalid} ERROR{stats.invalid === 1 ? "" : "S"} FOUND
                    </span>
                  ) : null}
                </div>
                <p className="text-[12px] text-on-surface-variant mt-0.5">
                  {stats.total} row{stats.total === 1 ? "" : "s"} parsed ·{" "}
                  {stats.valid} valid · {stats.withPayment} with payment
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={importing}
                className="h-10 px-4 rounded-xl bg-surface-container-low hover:bg-surface-container-high text-on-surface font-semibold text-[13px] cursor-pointer"
              >
                Choose Another File
              </button>
              <button
                type="button"
                onClick={() => void handleCommitImport()}
                disabled={
                  importing ||
                  stats.total === 0 ||
                  stats.invalid > 0 ||
                  stats.total > 1000 ||
                  Boolean(importSummary)
                }
                className="h-10 px-5 rounded-xl bg-primary hover:bg-primary-container text-on-primary font-bold text-[13px] shadow-sm transition-colors disabled:opacity-50 cursor-pointer flex items-center gap-1.5"
              >
                <span className="material-symbols-outlined text-[18px]">
                  publish
                </span>
                <span>
                  {importing
                    ? "Importing..."
                    : `Commit ${stats.valid} Member${stats.valid === 1 ? "" : "s"}`}
                </span>
              </button>
            </div>
          </div>
        )}

        {parseError ? (
          <div className="rounded-xl bg-error-container text-on-error-container px-4 py-3 text-[13px] font-semibold">
            {parseError}
          </div>
        ) : null}

        {submitError ? (
          <div className="rounded-xl bg-error-container text-on-error-container px-4 py-3 text-[13px] font-semibold flex flex-col gap-1.5">
            <span>{submitError}</span>
            {serverErrors.length > 0 ? (
              <ul className="list-disc pl-5 text-[12px] font-normal">
                {serverErrors.slice(0, 15).map((err, idx) => (
                  <li key={idx}>
                    Row {err.row_number} ({err.field}): {err.message}
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        ) : null}
      </div>

      {/* Row Preview Table */}
      {parsedRows.length > 0 ? (
        <div className="bg-surface-container-lowest rounded-2xl shadow-sm overflow-hidden flex flex-col">
          <div className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-[18px] font-bold text-on-surface">
                Row Preview &amp; Validation
              </h2>
              <p className="text-[12px] text-on-surface-variant">
                Atomic commit: every row must be valid before any member is
                written.
              </p>
            </div>

            <div className="flex items-center gap-1 bg-surface-container-low p-1 rounded-xl">
              {(
                [
                  { key: "all", label: `All (${stats.total})` },
                  { key: "valid", label: `Valid (${stats.valid})` },
                  { key: "errors", label: `Errors (${stats.invalid})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setFilter(tab.key)}
                  className={`px-3 py-1.5 rounded-lg text-[12px] font-bold cursor-pointer ${
                    filter === tab.key
                      ? "bg-surface-container-lowest text-primary shadow-xs"
                      : "text-on-surface-variant hover:text-on-surface"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="w-full overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-surface-container-low text-on-surface-variant text-[11px] font-bold uppercase tracking-wider">
                  <th className="py-3 px-4">#</th>
                  <th className="py-3 px-4">Member</th>
                  <th className="py-3 px-4">Plan</th>
                  <th className="py-3 px-4">Start → End (E.C. / G.C.)</th>
                  <th className="py-3 px-4">Optional Payment</th>
                  <th className="py-3 px-4">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-surface-container text-[13px] text-on-surface">
                {visibleRows.map((row) => (
                  <tr
                    key={row.rowNumber}
                    className={
                      row.errors.length > 0
                        ? "bg-error-container/25"
                        : "hover:bg-surface-container-low/60"
                    }
                  >
                    <td className="py-3 px-4 font-mono text-[12px] text-on-surface-variant">
                      {row.rowNumber}
                    </td>
                    <td className="py-3 px-4">
                      <span className="font-bold block">
                        {row.fullName || "—"}
                      </span>
                      <span className="text-[12px] font-mono text-on-surface-variant">
                        {row.normalizedPhone || row.rawPhone || "—"}
                      </span>
                    </td>
                    <td className="py-3 px-4 font-semibold">
                      {row.plan ? row.plan.name : row.planName || "—"}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      {row.startDateIso && row.endDateIso ? (
                        <>
                          <span className="font-semibold block">
                            {formatEthiopianDate(row.startDateIso)} →{" "}
                            {formatEthiopianDate(row.endDateIso)}
                          </span>
                          <span className="text-[11px] font-mono text-on-surface-variant">
                            {row.startDateIso} → {row.endDateIso}
                          </span>
                        </>
                      ) : (
                        <span className="text-on-surface-variant font-mono text-[12px]">
                          {row.startDateEc || "—"}
                          {row.endDateEc ? ` → ${row.endDateEc}` : ""}
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 font-mono text-[12px]">
                      {row.amountBirr && row.paymentMethod ? (
                        <span>
                          {row.amountBirr} ETB ({row.paymentMethod})
                        </span>
                      ) : (
                        <span className="text-on-surface-variant">
                          No payment row
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4">
                      {row.errors.length === 0 ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#dcfce7] text-[#15803d] text-[11px] font-bold">
                          <span className="w-1.5 h-1.5 rounded-full bg-[#16a34a]" />
                          Valid
                        </span>
                      ) : (
                        <div className="flex flex-col gap-0.5">
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-error-container text-on-error-container text-[11px] font-bold w-fit">
                            Error
                          </span>
                          <span className="text-[11px] text-error font-medium">
                            {row.errors.join("; ")}
                          </span>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}
    </div>
  );
}
