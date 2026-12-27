"use client";

import React, { useState, useRef, useEffect } from "react";
import { useI18n, Locale } from "@/lib/i18n";
import { Globe, Check } from "lucide-react";

const languages: { code: Locale; label: string; nativeName: string }[] = [
  { code: "fr", label: "FR", nativeName: "Français" },
  { code: "ar", label: "عربي", nativeName: "العربية" },
  { code: "en", label: "EN", nativeName: "English" },
];

export function LanguageSwitcher() {
  const { locale, setLocale, isRTL } = useI18n();
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const currentLang = languages.find((l) => l.code === locale) || languages[0];

  return (
    <div className="relative inline-block text-left" ref={containerRef}>
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        aria-label="Changer de langue / Change language / تغيير اللغة"
        className="inline-flex h-10 items-center gap-1.5 rounded-lg px-2.5 text-sm font-medium text-stone-600 transition-colors hover:bg-stone-100 hover:text-ink lg:h-9 focus:outline-hidden focus:ring-2 focus:ring-accent"
      >
        <Globe className="h-4 w-4" aria-hidden />
        <span>{currentLang.label}</span>
      </button>

      {isOpen && (
        <div
          className={`absolute ${
            isRTL ? "left-0" : "right-0"
          } mt-2 w-44 origin-top-right rounded-xl bg-white p-1.5 shadow-xl ring-1 ring-black/5 z-50 border border-stone-100 animate-in fade-in-50 zoom-in-95 duration-100`}
        >
          <div className="px-2 py-1 text-xs font-semibold text-stone-500">
            {locale === "ar" ? "اختر اللغة" : locale === "fr" ? "Langue / Language" : "Select Language"}
          </div>
          <div className="space-y-0.5">
            {languages.map((lang) => {
              const active = lang.code === locale;
              return (
                <button
                  key={lang.code}
                  type="button"
                  onClick={() => {
                    setLocale(lang.code);
                    setIsOpen(false);
                  }}
                  className={`w-full flex items-center justify-between px-2.5 py-2 text-xs rounded-lg transition-colors text-start ${
                    active
                      ? "bg-stone-100 text-ink font-semibold"
                      : "text-stone-700 hover:bg-stone-100"
                  }`}
                >
                  <span className="flex items-center gap-2">
                    <span>{lang.nativeName}</span>
                  </span>
                  {active && <Check className="w-3.5 h-3.5 text-ink" />}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

export function LanguageSegmentedControl() {
  const { locale, setLocale } = useI18n();

  return (
    <div className="flex items-center p-1 bg-stone-100 rounded-xl border border-stone-200/80 w-full">
      {languages.map((lang) => {
        const active = lang.code === locale;
        return (
          <button
            key={lang.code}
            type="button"
            onClick={() => setLocale(lang.code)}
            className={`flex-1 flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-lg text-xs font-medium transition-all ${
              active
                ? "bg-white text-ink font-semibold shadow-xs"
                : "text-stone-600 hover:text-stone-900"
            }`}
          >
            <span>{lang.nativeName}</span>
          </button>
        );
      })}
    </div>
  );
}

