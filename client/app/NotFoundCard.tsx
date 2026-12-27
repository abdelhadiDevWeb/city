"use client";

import Link from "next/link";
import { useI18n } from "@/lib/i18n";

export function NotFoundCard() {
  const { tText } = useI18n();
  return (
    <section className="w-full max-w-md rounded-2xl border border-stone-200 bg-white p-8 text-center shadow-sm">
      <p className="text-5xl font-bold tracking-tight text-accent">404</p>
      <h1 className="mt-3 text-lg font-bold text-ink">{tText("Page introuvable")}</h1>
      <p className="mt-1 text-sm text-stone-500">{tText("Le lien est peut-être erroné, ou la page a été déplacée.")}</p>
      <Link href="/dashboard" className="mt-6 inline-flex items-center justify-center rounded-xl bg-ink px-4 py-2.5 text-sm font-semibold text-white hover:bg-ink/90">
        {tText("Retour au tableau de bord")}
      </Link>
    </section>
  );
}
