"use client";

import { RefreshCw, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useEffect } from "react";
import { useI18n } from "@/lib/i18n";
import { button, card } from "./ui";

// Shown inside the dashboard shell when a page crashes, so the menu stays usable.
export default function DashboardError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const { tText } = useI18n();

  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <section className={`${card} mx-auto max-w-lg p-6 text-center sm:p-8`}>
      <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-red-50 text-red-600">
        <TriangleAlert className="h-6 w-6" aria-hidden />
      </span>
      <h1 className="mt-4 text-lg font-bold text-ink">{tText("Cette page a rencontré un problème")}</h1>
      <p className="mt-1 text-sm text-stone-500">
        {tText("Vos données ne sont pas perdues. Réessayez ; si le problème persiste, contactez le support en indiquant ce code :")}
      </p>
      {error.digest && <code className="mt-2 inline-block rounded bg-stone-100 px-2 py-1 text-xs text-stone-600">{error.digest}</code>}
      <div className="mt-6 flex flex-wrap justify-center gap-3">
        <button type="button" onClick={reset} className={button("primary")}>
          <RefreshCw className="h-4 w-4" aria-hidden />
          {tText("Réessayer")}
        </button>
        <Link href="/dashboard" className={button("secondary")}>
          {tText("Retour au tableau de bord")}
        </Link>
      </div>
    </section>
  );
}
