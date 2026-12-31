"use client";

import { X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { primaryRole } from "@/lib/roles";
import { isActive, navFor } from "./nav";
import { useSession } from "./session";
import { useI18n } from "@/lib/i18n";
import { LanguageSegmentedControl } from "./LanguageSwitcher";

export function Sidebar({ onClose }: { onClose?: () => void }) {
  const pathname = usePathname();
  const { account } = useSession();
  const { t, locale, tText } = useI18n();

  return (
    <div className="flex h-full flex-col bg-white">
      <div className="flex h-16 shrink-0 items-center justify-between gap-3 px-5">
        <Link href="/dashboard" onClick={onClose} className="flex items-center gap-2.5 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-4">
          <svg viewBox="0 0 32 32" className="h-8 w-8 shrink-0" aria-hidden>
            <rect width="32" height="32" rx="6" className="fill-ink" />
            <path d="M9 23V13h4v10zM14.5 23V8h4v15zM20 23v-7h4v7z" className="fill-brand" />
          </svg>
          <span className="text-lg font-bold tracking-tight text-ink">City Connect</span>
        </Link>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label={t.common.close}
            className="flex h-10 w-10 items-center justify-center rounded-lg text-stone-500 hover:bg-stone-100 hover:text-ink"
          >
            <X className="h-5 w-5" />
          </button>
        )}
      </div>

      <nav aria-label={tText("Menu")} className="flex-1 space-y-5 overflow-y-auto px-3 pb-6 pt-2">
        {navFor(primaryRole(account)).map((group, i) => (
          <div key={i}>
            {group.title && <p className="px-3 pb-1 text-xs text-stone-500">{group.title[locale]}</p>}
            <ul className="space-y-0.5">
              {group.items.map(({ href, label, icon: Icon }) => {
                const active = isActive(pathname, href);
                return (
                  <li key={href}>
                    <Link
                      href={href}
                      onClick={onClose}
                      aria-current={active ? "page" : undefined}
                      className={`flex min-h-10 items-center gap-3 rounded-lg px-3 text-sm transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent lg:min-h-9 ${
                        active ? "bg-stone-100 font-semibold text-ink" : "text-stone-600 hover:bg-stone-50 hover:text-ink"
                      }`}
                    >
                      <Icon className={`h-4 w-4 shrink-0 ${active ? "text-ink" : "text-stone-500"}`} aria-hidden />
                      <span className="truncate">{label[locale]}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}

        {/* Phones: the language is chosen here. */}
        {onClose && (
          <div className="border-t border-stone-200 px-1 pt-4">
            <p className="px-2 pb-2 text-xs text-stone-500">{locale === "ar" ? "اللغة" : locale === "en" ? "Language" : "Langue"}</p>
            <LanguageSegmentedControl />
          </div>
        )}
      </nav>
    </div>
  );
}
