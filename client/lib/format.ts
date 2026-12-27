export function formatDZD(amount: number, locale?: string): string {
  let loc = locale;
  if (!loc && typeof document !== "undefined") {
    loc = document.documentElement.lang || "fr";
  }
  const isAr = loc === "ar";
  const numLoc = isAr ? "ar-DZ" : loc === "en" ? "en-US" : "fr-FR";
  const formatted = new Intl.NumberFormat(numLoc, {
    maximumFractionDigits: 2,
    minimumFractionDigits: 0,
  }).format(amount || 0);

  return isAr ? `${formatted} د.ج` : `${formatted} DZD`;
}

// Many buildings are already called "Bâtiment A" or "Bloc 3": don't say "Bâtiment Bâtiment A".
export function nomBatiment(nom: string, tText: (fr: string) => string): string {
  return /^(b[âa]t(iment)?|bloc|immeuble|building|block|tour|عمارة)/i.test(nom.trim()) ? nom : `${tText("Bâtiment")} ${nom}`;
}

// "1 étage", "3 étages".
export function nbEtages(n: number, tText: (fr: string) => string): string {
  return tText(n === 1 ? "1 étage" : `${n} étages`);
}

// "2027-01-08" -> "08/01/2027"; any other text is left as it is.
export function jourMoisAn(date: string): string {
  return date.replace(/^(\d{4})-(\d{2})-(\d{2})$/, "$3/$2/$1");
}
