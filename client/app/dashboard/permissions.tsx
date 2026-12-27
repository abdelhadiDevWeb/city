"use client";

import { Eye } from "lucide-react";
import { primaryRole } from "@/lib/roles";
import { useI18n } from "@/lib/i18n";
import { useSession } from "./session";

// Residence-level records (documents, configuration, staff, expenses) are managed by
// the residence's admin (or a Super Admin). A sub-admin reads them. Mirrors the API's rule.
export function useCanManageResidence(): boolean {
  const { account } = useSession();
  return primaryRole(account) !== "sub_admin";
}

// Records tied to a building can be edited by that building's sub-admin; residence-wide ones
// only by the admin. (A sub-admin never receives another building's records.)
export function useCanEditRecord(): (record: { batiment?: unknown }) => boolean {
  const canManage = useCanManageResidence();
  return (record) => canManage || Boolean(record.batiment);
}

export function ReadOnlyNotice() {
  const { tText } = useI18n();
  return (
    <div role="note" className="flex items-start gap-3 rounded-2xl border border-stone-200 bg-stone-50 px-4 py-3 text-sm text-stone-600">
      <Eye className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
      <p>{tText("Consultation seule : ces informations concernent toute la résidence et sont gérées par son admin.")}</p>
    </div>
  );
}
