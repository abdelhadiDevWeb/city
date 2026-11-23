"use client";

import { Building2 } from "lucide-react";
import { useEffect, useState } from "react";
import { primaryRole } from "@/lib/roles";
import { listResidences, type ResidenceSummary } from "@/lib/residences-api";
import { useI18n } from "@/lib/i18n";
import { useSession } from "./session";

const STORAGE_KEY = "city.superadmin.residence";

function readSaved(): string | null {
  try {
    return window.localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

function save(id: string | null) {
  try {
    if (id) window.localStorage.setItem(STORAGE_KEY, id);
    else window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Storage blocked: the choice just isn't remembered.
  }
}

// A Super Admin acts on one residence at a time, chosen explicitly (the API never guesses one).
// For admins and sub-admins this is inert: `ready` is true and `idResidence` is null, since the
// server always uses their own residence. The choice is remembered across pages.
export function useResidenceScope() {
  const { account } = useSession();
  const isSuperAdmin = primaryRole(account) === "super_admin";
  const [residences, setResidences] = useState<ResidenceSummary[]>([]);
  const [idResidence, setIdResidence] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(!isSuperAdmin);

  useEffect(() => {
    if (!isSuperAdmin) return;
    let active = true;
    listResidences()
      .then((list) => {
        if (!active) return;
        setResidences(list);
        const saved = readSaved();
        setIdResidence(list.some((r) => r.id === saved) ? saved : list[0]?.id ?? null);
        setLoaded(true);
      })
      .catch(() => active && setLoaded(true));
    return () => {
      active = false;
    };
  }, [isSuperAdmin]);

  function select(id: string | null) {
    setIdResidence(id);
    save(id);
  }

  return {
    isSuperAdmin,
    residences,
    idResidence: isSuperAdmin ? idResidence : null,
    // True once the page can load its data (a residence is chosen, or not needed).
    ready: loaded && (!isSuperAdmin || !!idResidence),
    empty: isSuperAdmin && loaded && residences.length === 0,
    select,
    // `?idResidence=` suffix for API paths (empty for staff).
    query: isSuperAdmin && idResidence ? `?idResidence=${encodeURIComponent(idResidence)}` : "",
  };
}

export function ResidencePicker({ scope }: { scope: ReturnType<typeof useResidenceScope> }) {
  const { tText } = useI18n();
  if (!scope.isSuperAdmin || scope.residences.length === 0) return null;
  return (
    <label className="inline-flex items-center gap-2 rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm text-ink shadow-sm">
      <Building2 className="h-4 w-4 text-stone-500" aria-hidden />
      <span className="sr-only">{tText("Résidence")}</span>
      <select value={scope.idResidence ?? ""} onChange={(e) => scope.select(e.target.value || null)} className="bg-transparent outline-none">
        {scope.residences.map((r) => (
          <option key={r.id} value={r.id}>
            {r.nom}
          </option>
        ))}
      </select>
    </label>
  );
}
