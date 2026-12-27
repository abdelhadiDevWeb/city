"use client";

import { CalendarClock, ShieldX, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { ROLE_LABELS, primaryRole } from "@/lib/roles";
import { CommandPalette } from "./CommandPalette";
import { EmergencyWidget } from "./EmergencyWidget";
import { Header } from "./Header";
import { canAccess } from "./nav";
import { useSession } from "./session";
import { Sidebar } from "./Sidebar";
import { button, card } from "./ui";
import { useI18n } from "@/lib/i18n";

// Warns an admin before their subscription runs out, instead of a sudden lockout.
function SubscriptionBanner() {
  const { abonnement } = useSession();
  const { tText } = useI18n();
  const [hidden, setHidden] = useState(false);
  if (!abonnement?.alerte || hidden) return null;
  const fin = new Date(abonnement.fin).toLocaleDateString("fr-FR");
  const jours = abonnement.joursRestants;
  return (
    <div role="status" className="mb-4 flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
      <CalendarClock className="mt-0.5 h-5 w-5 shrink-0" aria-hidden />
      <p className="flex-1">
        <strong className="font-semibold">
          {jours <= 0 ? tText("Votre abonnement expire aujourd'hui.") : `${tText("Votre abonnement expire dans")} ${jours} ${tText(jours > 1 ? "jours" : "jour")} (${fin}).`}
        </strong>{" "}
        {abonnement.payeParAdmin
          ? tText("Il dépend de l'abonnement de l'admin de votre résidence : prévenez-le.")
          : tText("Contactez le Super Admin pour le renouveler et éviter la suspension de l'accès.")}
      </p>
      <button type="button" onClick={() => setHidden(true)} className="rounded-lg p-1 text-amber-700 hover:bg-amber-100" aria-label={tText("Masquer")}>
        <X className="h-4 w-4" aria-hidden />
      </button>
    </div>
  );
}

export function Shell({ children }: { children: ReactNode }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const [emergencyOpen, setEmergencyOpen] = useState(false);
  const pathname = usePathname();
  const { account } = useSession();
  const { t, tText, locale, isRTL } = useI18n();
  const role = primaryRole(account);

  useEffect(() => {
    function onGlobalKeyDown(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setCommandOpen((prev) => !prev);
      }
    }
    window.addEventListener("keydown", onGlobalKeyDown);
    return () => window.removeEventListener("keydown", onGlobalKeyDown);
  }, []);

  useEffect(() => {
    if (!menuOpen) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setMenuOpen(false);
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [menuOpen]);

  const roleLabel = t.roles[role] || ROLE_LABELS[role];

  return (
    <div className="min-h-screen flex-1 bg-background" dir={isRTL ? "rtl" : "ltr"}>
      {/* Desktop sidebar with CSS logical positioning */}
      <aside className="fixed inset-y-0 start-0 z-40 hidden w-60 border-e border-stone-200 bg-white lg:block print:hidden">
        <Sidebar />
      </aside>

      {/* Mobile drawer */}
      {menuOpen && (
        <div role="dialog" aria-modal="true" aria-label={tText("Menu")} className="fixed inset-0 z-50 lg:hidden">
          <button
            type="button"
            aria-label={t.common.close}
            onClick={() => setMenuOpen(false)}
            className="absolute inset-0 h-full w-full bg-ink/40"
          />
          <aside className="relative h-full w-72 max-w-[85%] bg-white shadow-2xl">
            <Sidebar onClose={() => setMenuOpen(false)} />
          </aside>
        </div>
      )}

      {/* Main content column with CSS logical padding */}
      <div className="flex min-h-screen flex-col lg:ps-60 print:ps-0">
        <Header
          onOpenMenu={() => setMenuOpen(true)}
          onOpenCommand={() => setCommandOpen(true)}
          onToggleEmergency={() => setEmergencyOpen((open) => !open)}
        />
        <main className="flex-1 px-3 pt-4 pb-10 sm:px-6 sm:pt-6 lg:px-8 lg:pt-8 print:pb-0">
          <div className="mx-auto w-full max-w-7xl">
            <SubscriptionBanner />
            {canAccess(pathname, role) ? (
              children
            ) : (
              <section className={`${card} mx-auto max-w-lg p-6 sm:p-8 text-center`}>
                <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-stone-100 text-ink">
                  <ShieldX className="h-6 w-6" aria-hidden />
                </span>
                <h1 className="mt-4 text-lg font-bold text-ink">
                  {tText("Accès non autorisé")}
                </h1>
                <p className="mt-1 text-sm text-stone-500">
                  {locale === "ar"
                    ? `هذه الصفحة غير متاحة لرتبة ${roleLabel}.`
                    : locale === "en"
                    ? `This page is not available for the ${roleLabel} role.`
                    : `Cette page n'est pas disponible pour le rôle ${roleLabel}.`}
                </p>
                <Link href="/dashboard" className={`${button("primary")} mt-6`}>
                  {locale === "ar" ? "العودة إلى لوحة التحكم" : locale === "en" ? "Back to Dashboard" : "Retour au tableau de bord"}
                </Link>
              </section>
            )}
          </div>
        </main>

        <CommandPalette
          isOpen={commandOpen}
          onClose={() => setCommandOpen(false)}
          onOpenEmergency={() => setEmergencyOpen(true)}
        />

        <EmergencyWidget
          isOpen={emergencyOpen}
          onOpenChange={setEmergencyOpen}
        />
      </div>
    </div>
  );
}
