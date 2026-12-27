"use client";

import { useI18n } from "@/lib/i18n";
import {
  Check,
  Copy,
  Flame,
  LifeBuoy,
  Phone,
  Shield,
  Siren,
  X,
} from "lucide-react";
import { useEffect, useState } from "react";
import { useToast } from "./ui";

type EmergencyContact = {
  nom: string;
  service: string;
  numero: string;
  icon: typeof Siren;
};

const EMERGENCY_CONTACTS: EmergencyContact[] = [
  {
    nom: "Protection Civile",
    service: "Pompiers, Secours & Incendie",
    numero: "14",
    icon: Flame,
  },
  {
    nom: "Sonelgaz Urgence",
    service: "Fuite de Gaz & Panne Électricité",
    numero: "3303",
    icon: Siren,
  },
  {
    nom: "SAMU Médical",
    service: "Urgences Médicales & Ambulances",
    numero: "115",
    icon: LifeBuoy,
  },
  {
    nom: "Police / Sûreté",
    service: "Intervention & Sécurité Publique",
    numero: "17",
    icon: Shield,
  },
];

export function EmergencyWidget({
  isOpen,
  onOpenChange,
}: {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { tText, locale } = useI18n();
  const notify = useToast();
  const [copiedNumber, setCopiedNumber] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (event: KeyboardEvent) => event.key === "Escape" && onOpenChange(false);
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [isOpen, onOpenChange]);

  function copyToClipboard(numero: string, nom: string) {
    void navigator.clipboard.writeText(numero);
    setCopiedNumber(numero);
    notify(`${tText("Numéro copié")} : ${nom} (${numero})`);
    setTimeout(() => setCopiedNumber(null), 2500);
  }

  return (
    <aside aria-label={tText("Numéros d'urgence 24h/24")} className="print:hidden fixed end-3 top-[4.5rem] z-40 max-w-[calc(100vw-1.5rem)] sm:end-6">
      {isOpen && (
        <div
          role="dialog"
          aria-label={tText("Numéros d'urgence 24h/24")}
          className="w-[320px] sm:w-[380px] max-w-[calc(100vw-2.5rem)] overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-xl"
        >
          {/* Header */}
          <div className="flex items-center justify-between border-b border-stone-200 px-4 py-3">
            <div className="flex items-center gap-2">
              <div>
                <h2 className="text-sm font-bold text-ink">{tText("Urgences 24/7")}</h2>
                <p className="text-xs text-stone-500">{locale === "ar" ? "أرقام النجدة الوطنية" : locale === "en" ? "National emergency numbers" : "Numéros de secours nationaux"}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onOpenChange(false)}
              aria-label={tText("Fermer")}
              className="flex h-9 w-9 items-center justify-center rounded-lg text-stone-500 hover:bg-stone-100 hover:text-ink"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Quick numbers list */}
          <div className="max-h-[380px] overflow-y-auto divide-y divide-stone-100 p-2">
            {EMERGENCY_CONTACTS.map((item) => {
              const Icon = item.icon;
              const isCopied = copiedNumber === item.numero;
              return (
                <div key={item.numero + item.nom} className="flex items-center justify-between gap-3 p-2.5 rounded-xl hover:bg-stone-50 transition">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Icon className="h-4 w-4 shrink-0 text-stone-500" aria-hidden />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate text-sm font-semibold text-ink">{tText(item.nom)}</span>
                      </div>
                      <p className="text-xs text-stone-500 truncate">{tText(item.service)}</p>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => copyToClipboard(item.numero, item.nom)}
                      className="rounded-lg border border-stone-200 bg-white p-1.5 text-stone-500 hover:bg-stone-100 hover:text-ink transition"
                      title={tText("Copier")}
                    >
                      {isCopied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                    </button>
                    <a
                      href={`tel:${item.numero}`}
                      className="inline-flex items-center gap-1 rounded-lg bg-ink px-2.5 py-1.5 text-xs font-semibold text-white transition hover:bg-stone-800"
                      title={`${tText("Appeler")} ${item.nom}`}
                    >
                      <Phone className="h-3 w-3" />
                      <span>{item.numero}</span>
                    </a>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Footer banner */}
          <div className="border-t border-stone-200 px-4 py-3 text-xs text-stone-500">
            {locale === "ar" ? (
              <>في حالات الخطر المباشر، اتصل فوراً بـ <strong className="font-semibold text-ink">14 (الحماية المدنية)</strong> أو <strong className="font-semibold text-ink">3303 (الغاز والكهرباء)</strong>.</>
            ) : locale === "en" ? (
              <>In case of immediate danger, call <strong className="font-semibold text-ink">14 (Civil Protection)</strong> or <strong className="font-semibold text-ink">3303 (Gas & Electricity)</strong> first.</>
            ) : (
              <>En cas de danger immédiat, composez en priorité le <strong className="font-semibold text-ink">14 (Protection Civile)</strong> ou le <strong className="font-semibold text-ink">3303 (Gaz)</strong>.</>
            )}
          </div>
        </div>
      )}
    </aside>
  );
}

