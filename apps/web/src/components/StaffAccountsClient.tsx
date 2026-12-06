"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { ETHIOPIAN_PHONE_REGEX } from "@gympass/shared";
import { createClient } from "@/lib/supabase/client";
import { getInitials } from "@/lib/ethiopian-format";

export interface StaffAccountRow {
  id: string;
  user_id: string | null;
  full_name: string;
  phone: string;
  role: "owner" | "staff";
  is_active: boolean;
  created_at: string;
}

interface StaffAccountsClientProps {
  gymId: string;
  gymName: string;
  currentUserId: string;
  staff: StaffAccountRow[];
}

export function StaffAccountsClient({
  gymId,
  gymName,
  currentUserId,
  staff,
}: StaffAccountsClientProps) {
  const router = useRouter();

  const [showAddModal, setShowAddModal] = useState(false);
  const [addName, setAddName] = useState("");
  const [addPhone, setAddPhone] = useState("+251");
  const [addRole, setAddRole] = useState<"staff" | "owner">("staff");
  const [addSaving, setAddSaving] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);

  const [editingStaff, setEditingStaff] = useState<StaffAccountRow | null>(null);
  const [editName, setEditName] = useState("");
  const [editRole, setEditRole] = useState<"staff" | "owner">("staff");
  const [editSaving, setEditSaving] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [pageError, setPageError] = useState<string | null>(null);
  const [pageSuccess, setPageSuccess] = useState<string | null>(null);

  const activeOwnerCount = staff.filter(
    (s) => s.role === "owner" && s.is_active,
  ).length;

  function openAddModal() {
    setAddName("");
    setAddPhone("+251");
    setAddRole("staff");
    setAddError(null);
    setShowAddModal(true);
  }

  function openEditModal(member: StaffAccountRow) {
    setEditingStaff(member);
    setEditName(member.full_name);
    setEditRole(member.role);
    setEditError(null);
  }

  async function handleAddSubmit(e: FormEvent) {
    e.preventDefault();
    setAddError(null);
    setPageError(null);
    setPageSuccess(null);

    const trimmedName = addName.trim();
    const trimmedPhone = addPhone.trim();

    if (!trimmedName) {
      setAddError("Full name is required.");
      return;
    }
    if (!ETHIOPIAN_PHONE_REGEX.test(trimmedPhone)) {
      setAddError("Phone must match +2519XXXXXXXX or +2517XXXXXXXX.");
      return;
    }

    setAddSaving(true);
    try {
      const supabase = createClient();
      const { error } = await supabase.rpc("create_staff_member", {
        p_gym_id: gymId,
        p_full_name: trimmedName,
        p_phone: trimmedPhone,
        p_role: addRole,
      });

      if (error) {
        setAddError(error.message);
        return;
      }

      setShowAddModal(false);
      setPageSuccess(
        `Added ${trimmedName} (${addRole}). They can sign in with Phone OTP.`,
      );
      router.refresh();
    } catch {
      setAddError("Unable to create staff account. Please try again.");
    } finally {
      setAddSaving(false);
    }
  }

  async function handleEditSubmit(e: FormEvent) {
    e.preventDefault();
    if (!editingStaff) return;

    setEditError(null);
    setPageError(null);
    setPageSuccess(null);

    const trimmedName = editName.trim();
    if (!trimmedName) {
      setEditError("Full name is required.");
      return;
    }

    setEditSaving(true);
    try {
      const supabase = createClient();
      const { error } = await supabase.rpc("update_staff_member", {
        p_gym_id: gymId,
        p_staff_id: editingStaff.id,
        p_full_name: trimmedName,
        p_role: editRole,
      });

      if (error) {
        setEditError(error.message);
        return;
      }

      setEditingStaff(null);
      setPageSuccess(`Updated ${trimmedName}.`);
      router.refresh();
    } catch {
      setEditError("Unable to update staff account. Please try again.");
    } finally {
      setEditSaving(false);
    }
  }

  async function handleToggleActive(member: StaffAccountRow) {
    setPageError(null);
    setPageSuccess(null);
    setTogglingId(member.id);

    try {
      const supabase = createClient();
      const nextActive = !member.is_active;
      const { error } = await supabase.rpc("set_staff_active", {
        p_gym_id: gymId,
        p_staff_id: member.id,
        p_is_active: nextActive,
      });

      if (error) {
        setPageError(error.message);
        return;
      }

      setPageSuccess(
        nextActive
          ? `Reactivated ${member.full_name}.`
          : `Deactivated ${member.full_name} and revoked access.`,
      );
      router.refresh();
    } catch {
      setPageError("Unable to update staff status. Please try again.");
    } finally {
      setTogglingId(null);
    }
  }

  return (
    <div className="px-4 sm:px-6 py-6 flex flex-col gap-6 max-w-[1440px] mx-auto w-full">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-wider text-on-surface-variant mb-1">
            {gymName} &bull; Owner Administration
          </p>
          <h1 className="text-[28px] sm:text-[32px] font-extrabold text-on-surface tracking-tight leading-tight">
            Staff Directory &amp; Roles
          </h1>
          <p className="text-[14px] text-on-surface-variant mt-1 max-w-2xl">
            Pre-create owner and front-desk staff accounts by Ethiopian phone
            number. Staff link automatically on their first Phone OTP sign-in.
          </p>
        </div>

        <button
          type="button"
          onClick={openAddModal}
          className="h-11 px-4 rounded-xl bg-primary text-on-primary hover:bg-primary/90 transition-colors shadow-sm inline-flex items-center gap-2 text-[14px] font-bold self-start md:self-auto"
        >
          <span className="material-symbols-outlined text-[18px]">
            person_add
          </span>
          <span>Add New Staff Account</span>
        </button>
      </div>

      {/* Feedback banners */}
      {pageError && (
        <div className="rounded-xl bg-error-container text-on-error-container px-4 py-3 text-[13px] font-semibold flex items-center gap-2">
          <span className="material-symbols-outlined text-[18px]">error</span>
          <span>{pageError}</span>
        </div>
      )}
      {pageSuccess && (
        <div className="rounded-xl bg-[#dcfce7] text-[#15803d] px-4 py-3 text-[13px] font-semibold flex items-center gap-2">
          <span className="material-symbols-outlined text-[18px]">
            check_circle
          </span>
          <span>{pageSuccess}</span>
        </div>
      )}

      {/* Staff list card */}
      <div className="bg-surface-container-lowest rounded-xl shadow-[0_1px_3px_rgba(15,23,42,0.06)] p-5 flex flex-col gap-4">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-surface-container-low flex items-center justify-center">
              <span className="material-symbols-outlined text-primary text-[22px]">
                manage_accounts
              </span>
            </div>
            <div>
              <h2 className="text-[17px] font-bold text-on-surface">
                Operators &amp; Owners ({staff.length})
              </h2>
              <p className="text-[12px] text-on-surface-variant">
                Deactivating an operator immediately blocks gym access and
                revokes active sessions when no other gym/member account exists.
              </p>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3">
          {staff.map((member) => {
            const isSelf =
              member.user_id !== null && member.user_id === currentUserId;
            const isLastActiveOwner =
              member.role === "owner" &&
              member.is_active &&
              activeOwnerCount <= 1;
            const disableDeactivate =
              member.is_active && (isSelf || isLastActiveOwner);

            return (
              <div
                key={member.id}
                className={`rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4 transition-colors ${
                  member.is_active
                    ? "bg-surface-container-low hover:bg-surface-container"
                    : "bg-surface-container-low/50 opacity-75"
                }`}
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="relative shrink-0">
                    <div className="w-11 h-11 rounded-xl bg-primary-fixed text-on-primary-fixed font-bold text-[14px] flex items-center justify-center">
                      {getInitials(member.full_name)}
                    </div>
                    <span
                      className={`absolute -bottom-1 -right-1 w-3.5 h-3.5 rounded-full ring-2 ring-surface-container-lowest ${
                        member.is_active ? "bg-[#16a34a]" : "bg-outline"
                      }`}
                    />
                  </div>

                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-[15px] font-bold text-on-surface truncate">
                        {member.full_name}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] uppercase font-bold tracking-wider ${
                          member.role === "owner"
                            ? "bg-primary-fixed text-on-primary-fixed"
                            : "bg-secondary-fixed text-on-secondary-fixed"
                        }`}
                      >
                        {member.role}
                      </span>
                      {isSelf && (
                        <span className="px-2 py-0.5 rounded-full bg-surface-container-highest text-on-surface text-[10px] uppercase font-bold tracking-wider">
                          You
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-3 flex-wrap mt-1 text-[12px] text-on-surface-variant">
                      <span className="font-mono">{member.phone}</span>
                      <span>&bull;</span>
                      <span>
                        {member.user_id
                          ? "OTP Account Linked"
                          : "Pending First OTP Login"}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2.5 self-end lg:self-center">
                  <span
                    className={`px-2.5 py-1 rounded-full text-[11px] font-bold inline-flex items-center gap-1.5 ${
                      member.is_active
                        ? "bg-[#dcfce7] text-[#15803d]"
                        : "bg-surface-container-highest text-on-surface-variant"
                    }`}
                  >
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        member.is_active ? "bg-[#16a34a]" : "bg-outline"
                      }`}
                    />
                    {member.is_active ? "Active" : "Inactive"}
                  </span>

                  <button
                    type="button"
                    onClick={() => openEditModal(member)}
                    className="h-9 px-3 rounded-lg bg-surface-container-lowest hover:bg-surface-container-highest text-on-surface text-[12px] font-bold inline-flex items-center gap-1.5 border border-outline-variant/40 transition-colors"
                  >
                    <span className="material-symbols-outlined text-[16px]">
                      edit_note
                    </span>
                    <span>Edit</span>
                  </button>

                  <button
                    type="button"
                    disabled={disableDeactivate || togglingId === member.id}
                    onClick={() => handleToggleActive(member)}
                    title={
                      isSelf
                        ? "You cannot deactivate your own account"
                        : isLastActiveOwner
                          ? "Cannot deactivate the last active owner"
                          : member.is_active
                            ? "Deactivate staff account"
                            : "Reactivate staff account"
                    }
                    className={`h-9 px-3 rounded-lg text-[12px] font-bold inline-flex items-center gap-1.5 transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${
                      member.is_active
                        ? "bg-error-container text-on-error-container hover:bg-error-container/80"
                        : "bg-primary text-on-primary hover:bg-primary/90"
                    }`}
                  >
                    <span className="material-symbols-outlined text-[16px]">
                      {member.is_active ? "person_off" : "person_check"}
                    </span>
                    <span>
                      {togglingId === member.id
                        ? "Saving..."
                        : member.is_active
                          ? "Deactivate"
                          : "Reactivate"}
                    </span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Add Staff Modal */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-surface-container-lowest rounded-2xl shadow-xl w-full max-w-md p-6 flex flex-col gap-4">
            <div className="flex items-center justify-between">
              <h3 className="text-[18px] font-bold text-on-surface">
                Add New Staff Account
              </h3>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="w-8 h-8 rounded-lg hover:bg-surface-container-low flex items-center justify-center text-on-surface-variant"
              >
                <span className="material-symbols-outlined text-[20px]">
                  close
                </span>
              </button>
            </div>

            <form onSubmit={handleAddSubmit} className="flex flex-col gap-4">
              {addError && (
                <div className="rounded-lg bg-error-container text-on-error-container px-3 py-2 text-[12px] font-semibold">
                  {addError}
                </div>
              )}

              <label className="flex flex-col gap-1.5">
                <span className="text-[12px] font-bold text-on-surface-variant uppercase tracking-wider">
                  Full Name
                </span>
                <input
                  type="text"
                  required
                  value={addName}
                  onChange={(e) => setAddName(e.target.value)}
                  placeholder="e.g. Tigist Wolde"
                  className="h-11 px-3 rounded-xl bg-surface-container-low border border-outline-variant/50 text-[14px] text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/30"
                />
              </label>

              <label className="flex flex-col gap-1.5">
                <span className="text-[12px] font-bold text-on-surface-variant uppercase tracking-wider">
                  Phone Number (OTP Login)
                </span>
                <input
                  type="tel"
                  required
                  value={addPhone}
                  onChange={(e) => setAddPhone(e.target.value)}
                  placeholder="+251911223344"
                  className="h-11 px-3 rounded-xl bg-surface-container-low border border-outline-variant/50 text-[14px] font-mono text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/30"
                />
              </label>

              <label className="flex flex-col gap-1.5">
                <span className="text-[12px] font-bold text-on-surface-variant uppercase tracking-wider">
                  Role
                </span>
                <select
                  value={addRole}
                  onChange={(e) =>
                    setAddRole(e.target.value as "staff" | "owner")
                  }
                  className="h-11 px-3 rounded-xl bg-surface-container-low border border-outline-variant/50 text-[14px] text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/30"
                >
                  <option value="staff">Staff (Front Desk &amp; Scanner)</option>
                  <option value="owner">Owner (Full Admin &amp; Billing)</option>
                </select>
              </label>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="h-10 px-4 rounded-xl bg-surface-container-low text-on-surface text-[13px] font-bold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={addSaving}
                  className="h-10 px-4 rounded-xl bg-primary text-on-primary text-[13px] font-bold disabled:opacity-50"
                >
                  {addSaving ? "Creating..." : "Create Staff"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Staff Modal */}
      {editingStaff && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-surface-container-lowest rounded-2xl shadow-xl w-full max-w-md p-6 flex flex-col gap-4">
            <div className="flex items-center justify-between">
              <h3 className="text-[18px] font-bold text-on-surface">
                Edit Staff Account
              </h3>
              <button
                type="button"
                onClick={() => setEditingStaff(null)}
                className="w-8 h-8 rounded-lg hover:bg-surface-container-low flex items-center justify-center text-on-surface-variant"
              >
                <span className="material-symbols-outlined text-[20px]">
                  close
                </span>
              </button>
            </div>

            <form onSubmit={handleEditSubmit} className="flex flex-col gap-4">
              {editError && (
                <div className="rounded-lg bg-error-container text-on-error-container px-3 py-2 text-[12px] font-semibold">
                  {editError}
                </div>
              )}

              <div className="text-[12px] text-on-surface-variant font-mono">
                Phone: {editingStaff.phone}
              </div>

              <label className="flex flex-col gap-1.5">
                <span className="text-[12px] font-bold text-on-surface-variant uppercase tracking-wider">
                  Full Name
                </span>
                <input
                  type="text"
                  required
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="h-11 px-3 rounded-xl bg-surface-container-low border border-outline-variant/50 text-[14px] text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/30"
                />
              </label>

              <label className="flex flex-col gap-1.5">
                <span className="text-[12px] font-bold text-on-surface-variant uppercase tracking-wider">
                  Role
                </span>
                <select
                  value={editRole}
                  onChange={(e) =>
                    setEditRole(e.target.value as "staff" | "owner")
                  }
                  className="h-11 px-3 rounded-xl bg-surface-container-low border border-outline-variant/50 text-[14px] text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/30"
                >
                  <option value="staff">Staff (Front Desk &amp; Scanner)</option>
                  <option value="owner">Owner (Full Admin &amp; Billing)</option>
                </select>
              </label>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingStaff(null)}
                  className="h-10 px-4 rounded-xl bg-surface-container-low text-on-surface text-[13px] font-bold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={editSaving}
                  className="h-10 px-4 rounded-xl bg-primary text-on-primary text-[13px] font-bold disabled:opacity-50"
                >
                  {editSaving ? "Saving..." : "Save Changes"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
