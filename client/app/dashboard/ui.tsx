"use client";

import { flushSync } from "react-dom";
import { useI18n } from "@/lib/i18n";
import { Check, ChevronRight, CircleAlert, Copy, Ellipsis, FileSpreadsheet, Info, MessageCircle, Pencil, Printer, RefreshCw, Search, Trash2, TriangleAlert, X, type LucideIcon } from "lucide-react";
import {
  Fragment,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type InputHTMLAttributes,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from "react";
import { ApiError } from "@/lib/api";
import { moisLabel } from "@/lib/finances-api";
import type { Alerte } from "@/lib/annonces-api";

export const card = "rounded-2xl border border-stone-200 bg-white";

type ButtonVariant = "primary" | "secondary" | "brand" | "danger" | "ghost";

const BUTTON_VARIANTS: Record<ButtonVariant, string> = {
  primary: "bg-ink text-white hover:bg-stone-800",
  secondary: "border border-stone-300 bg-white text-ink hover:bg-stone-50",
  brand: "bg-accent text-white hover:bg-accent-hover",
  danger: "border border-stone-200 bg-white text-red-700 hover:border-red-300 hover:bg-red-50",
  ghost: "text-stone-500 hover:bg-stone-100 hover:text-ink",
};

export function button(variant: ButtonVariant = "primary", size: "md" | "sm" = "md"): string {
  const sizing = size === "md" ? "min-h-10 gap-2 rounded-xl px-4 py-2 text-sm sm:min-h-9 sm:px-3.5 sm:py-1.5" : "min-h-9 gap-1.5 rounded-lg px-3 py-1.5 text-xs sm:min-h-8";
  return `inline-flex items-center justify-center whitespace-nowrap font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 disabled:opacity-60 ${sizing} ${BUTTON_VARIANTS[variant]}`;
}

// A button that is only an icon: quiet until pointed at, so rows of them don't shout.
export const iconButton =
  "inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-stone-500 transition hover:bg-stone-100 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent sm:h-8 sm:w-8";

export type Tone = "neutral" | "success" | "warning" | "danger" | "brand" | "dark";

const PILL_TONES: Record<Tone, string> = {
  neutral: "bg-stone-100 text-stone-700",
  success: "bg-emerald-50 text-emerald-800",
  warning: "bg-amber-50 text-amber-800",
  danger: "bg-red-50 text-red-700",
  brand: "bg-orange-50 text-accent",
  dark: "bg-ink text-white",
};

export function Pill({ tone = "neutral", children }: { tone?: Tone; children: ReactNode }) {
  const { tText } = useI18n();
  const content = typeof children === "string" ? tText(children) : children;
  return (
    <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-md px-2 py-0.5 text-xs font-medium ${PILL_TONES[tone]}`}>
      {content}
    </span>
  );
}

export function AccountStatusPill({ actif }: { actif: boolean }) {
  const { tText } = useI18n();
  return <Pill tone={actif ? "success" : "warning"}>{actif ? tText("Compte actif") : tText("Compte inactif")}</Pill>;
}

export function PageHeader({
  title,
  subtitle,
  actions,
}: {
  title: string;
  subtitle?: string;
  actions?: ReactNode;
}) {
  const { tText } = useI18n();
  return (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
      <div className="min-w-0">
        <h1 className="text-2xl font-bold tracking-tight text-ink">
          {typeof title === "string" ? tText(title) : title}
        </h1>
        {subtitle && <p className="mt-1 text-sm text-stone-500">{tText(subtitle)}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2 max-sm:[&>*]:flex-auto print:hidden">{actions}</div>}
    </div>
  );
}

export type TabItem<T extends string> = { id: T; label: string; count?: number };

export function Tabs<T extends string>({
  tabs,
  active,
  onChange,
}: {
  tabs: TabItem<T>[];
  active: T;
  onChange: (id: T) => void;
}) {
  const { tText } = useI18n();
  return (
    <div role="tablist" className="print:hidden flex gap-6 overflow-x-auto [scrollbar-width:none] border-b border-stone-200">
      {tabs.map(({ id, label, count }) => {
        const selected = id === active;
        return (
          <button
            key={id}
            role="tab"
            type="button"
            aria-selected={selected}
            onClick={() => onChange(id)}
            className={`inline-flex min-h-10 shrink-0 items-center gap-2 border-b-2 text-sm font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent ${
              selected ? "border-ink text-ink" : "border-transparent text-stone-500 hover:border-stone-300 hover:text-ink"
            }`}
          >
            {tText(label)}
            {count !== undefined && <span className="font-normal tabular-nums text-stone-500">{count}</span>}
          </button>
        );
      })}
    </div>
  );
}

export function Panel({
  title,
  badge,
  children,
  className = "",
}: {
  title: string;
  badge?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  const { tText } = useI18n();
  return (
    <section className={`${card} p-5 ${className}`}>
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 className="text-base font-semibold text-ink">{typeof title === "string" ? tText(title) : title}</h2>
        {badge}
      </div>
      {children}
    </section>
  );
}

export type Figure = { label: string; value: ReactNode; hint?: string; danger?: boolean };

// The page's key numbers: one strip, no icons, two per line on phones.
export function Figures({ items }: { items: Figure[] }) {
  const { tText } = useI18n();
  const columns = items.length === 3 ? "sm:grid-cols-3" : "xl:grid-cols-4";
  return (
    <dl className={`${card} grid grid-cols-2 print:grid-cols-4 gap-px overflow-hidden bg-stone-200 ${columns}`}>
      {items.map(({ label, value, hint, danger }) => (
        <div key={label} className={`bg-white p-4 sm:p-5 ${items.length % 2 ? "last:col-span-2 sm:last:col-span-1" : ""}`}>
          <dt className="text-sm text-stone-600">{tText(label)}</dt>
          <dd className={`mt-1 text-lg font-semibold tabular-nums tracking-tight sm:text-2xl print:text-base ${danger ? "text-red-700" : "text-ink"}`}>{value}</dd>
          {hint && <dd className="mt-0.5 text-xs text-stone-600">{tText(hint)}</dd>}
        </div>
      ))}
    </dl>
  );
}

export function SearchInput({ value, onChange, placeholder = "Rechercher..." }: { value: string; onChange: (value: string) => void; placeholder?: string }) {
  const { tText } = useI18n();
  return (
    <div className="relative w-full sm:w-72">
      <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-500" aria-hidden />
      <input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={tText(placeholder)}
        aria-label={tText(placeholder)}
        className="min-h-10 w-full rounded-xl border border-stone-300 bg-white py-1.5 pe-3 ps-9 text-base text-ink placeholder:text-stone-500 focus:border-ink focus:outline-none focus:ring-1 focus:ring-ink sm:min-h-9 sm:text-sm"
      />
    </div>
  );
}

export function StatLine({ label, value, strong = false }: { label: string; value: ReactNode; strong?: boolean }) {
  const { tText } = useI18n();
  return (
    <div className="flex items-center justify-between gap-4 py-1.5 text-sm">
      <span className="text-stone-500">{typeof label === "string" ? tText(label) : label}</span>
      <span className={`text-end ${strong ? "text-base font-bold tabular-nums text-ink" : "font-semibold tabular-nums text-ink"}`}>{value}</span>
    </div>
  );
}

export function ProgressBar({ value, label }: { value: number; label: string }) {
  const clamped = Math.max(0, Math.min(100, value));
  return (
    <div role="progressbar" aria-label={label} aria-valuenow={clamped} aria-valuemin={0} aria-valuemax={100} className="h-1.5 w-full overflow-hidden rounded-full bg-stone-200">
      <div className="h-full rounded-full bg-ink" style={{ width: `${clamped}%` }} />
    </div>
  );
}

export type Column<T> = {
  header: string;
  cell: (row: T) => ReactNode;
  align?: "right";
  className?: string;
};

const isActionColumn = (header: string) => /^actions?\b/i.test(header);

export function DataTable<T>({
  columns,
  rows,
  rowKey,
  empty = "Aucun élément à afficher.",
  toolbar,
  pageSize = 25,
  details,
  phoneCard,
  remote,
}: {
  columns: Column<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  empty?: ReactNode;
  toolbar?: ReactNode;
  // Rows per page; long lists are paginated so pages stay fast and scannable.
  pageSize?: number;
  // Shown under a row when it returns something (a row the person opened).
  details?: (row: T) => ReactNode;
  // A shorter card for phones, when one line per column makes the list too long.
  phoneCard?: (row: T) => ReactNode;
  // `rows` is only the page asked for; the server holds the others.
  remote?: { page: number; total: number; onPage: (page: number) => void };
}) {
  const { tText } = useI18n();
  const [localPage, setLocalPage] = useState(0);
  const page = remote?.page ?? localPage;
  const setPage = remote?.onPage ?? setLocalPage;
  const total = remote?.total ?? rows.length;
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  // Filters upstream can shrink the list: never sit on a page that no longer exists.
  const current = Math.min(page, pageCount - 1);
  // Paper gets every row, not only the page on screen.
  const [printing, setPrinting] = useState(false);
  useEffect(() => {
    const before = () => flushSync(() => setPrinting(true));
    const after = () => setPrinting(false);
    window.addEventListener("beforeprint", before);
    window.addEventListener("afterprint", after);
    return () => {
      window.removeEventListener("beforeprint", before);
      window.removeEventListener("afterprint", after);
    };
  }, []);
  // Table wider than the screen: the action buttons stay in sight; the shadow
  // beside them says that columns continue underneath.
  const scroller = useRef<HTMLDivElement>(null);
  const [overflows, setOverflows] = useState(false);
  useEffect(() => {
    const box = scroller.current;
    if (!box) return;
    const observer = new ResizeObserver(() => setOverflows(box.scrollWidth > box.clientWidth + 1));
    observer.observe(box);
    if (box.firstElementChild) observer.observe(box.firstElementChild);
    return () => observer.disconnect();
  }, []);
  const pinned = (header: string) => (isActionColumn(header) ? `print:hidden ${overflows ? "sticky end-0 bg-white shadow-[-10px_0_10px_-8px_rgb(28_25_23/0.18)] rtl:shadow-[10px_0_10px_-8px_rgb(28_25_23/0.18)]" : ""}` : "");
  const visible = printing || remote ? rows : rows.slice(current * pageSize, current * pageSize + pageSize);
  const emptyContent = typeof empty === "string" ? tText(empty) : empty;

  return (
    <div className={`${card} overflow-hidden`}>
      {toolbar && <div className="print:hidden border-b border-stone-200 p-3 sm:p-3.5">{toolbar}</div>}

      {/* Phones: one card per row instead of a table that scrolls sideways. */}
      <ul className="divide-y divide-stone-100 lg:hidden print:hidden">
        {visible.length === 0 ? (
          <li className="px-4 py-10 text-center text-sm text-stone-500">{emptyContent}</li>
        ) : (
          visible.map((row) => (
            <li key={rowKey(row)} className="space-y-1.5 px-4 py-4">
              {phoneCard ? phoneCard(row) : columns.map((col, i) =>
                i === 0 ? (
                  <div key={col.header} className="text-sm">{col.cell(row)}</div>
                ) : isActionColumn(col.header) ? (
                  <div key={col.header} className="pt-1 text-sm [&>*]:flex-wrap [&>*]:justify-start">{col.cell(row)}</div>
                ) : (
                  <div key={col.header} className="flex items-baseline justify-between gap-4 text-sm">
                    <span className="shrink-0 text-stone-600">{tText(col.header)}</span>
                    <div className="min-w-0 text-end tabular-nums text-stone-700 [&>*]:justify-end [&_.items-start]:items-end">{col.cell(row)}</div>
                  </div>
                ),
              )}
              {details?.(row)}
            </li>
          ))
        )}
      </ul>

      <div ref={scroller} className="relative hidden overflow-x-auto lg:block print:block print:overflow-visible">
        <table className="w-full min-w-[640px] print:min-w-0 print:text-xs text-start text-sm">
          <thead className="border-b border-stone-200">
            <tr>
              {columns.map((col) => (
                <th
                  key={col.header}
                  scope="col"
                  className={`px-4 sm:px-5 py-2.5 text-xs font-medium text-stone-500 ${col.align === "right" ? "text-end" : "text-start"} ${pinned(col.header)}`}
                >
                  {tText(col.header)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-stone-100">
            {visible.length === 0 ? (
              <tr>
                <td colSpan={columns.length} className="px-5 py-10 text-center text-sm text-stone-500">
                  {emptyContent}
                </td>
              </tr>
            ) : (
              visible.map((row) => (
                <Fragment key={rowKey(row)}>
                <tr className="transition hover:bg-stone-50/70">
                  {columns.map((col) => (
                    <td
                      key={col.header}
                      className={`px-4 sm:px-5 py-3 align-middle tabular-nums text-stone-700 ${col === columns[0] ? "min-w-40 print:min-w-0" : ""} ${col.align === "right" ? "text-end" : "text-start"} ${col.className ?? ""} ${pinned(col.header)}`}
                    >
                      {col.cell(row)}
                    </td>
                  ))}
                </tr>
                {details?.(row) && (
                  <tr>
                    <td colSpan={columns.length} className="bg-stone-50/70 px-4 pb-4 pt-1 sm:px-5">
                      {details(row)}
                    </td>
                  </tr>
                )}
                </Fragment>
              ))
            )}
          </tbody>
        </table>
      </div>

      {pageCount > 1 && (
        <nav aria-label={tText("Pagination")} className="flex flex-wrap items-center justify-between gap-3 border-t border-stone-200 px-4 py-3 text-sm text-stone-600">
          <span>
            {current * pageSize + 1}–{Math.min(total, (current + 1) * pageSize)} {tText("sur")} {total}
          </span>
          <span className="flex items-center gap-2">
            <button type="button" disabled={current === 0} onClick={() => setPage(current - 1)} className={button("secondary", "sm")}>
              {tText("Précédent")}
            </button>
            <span className="tabular-nums">
              {current + 1} / {pageCount}
            </span>
            <button type="button" disabled={current >= pageCount - 1} onClick={() => setPage(current + 1)} className={button("secondary", "sm")}>
              {tText("Suivant")}
            </button>
          </span>
        </nav>
      )}
    </div>
  );
}

export function FacetFilter<T extends string>({
  options,
  value,
  onChange,
}: {
  options: { id: T; label: string; count?: number }[];
  value: T;
  onChange: (id: T) => void;
}) {
  const { tText } = useI18n();
  return (
    <div className="inline-flex flex-wrap items-center gap-1 rounded-xl bg-stone-100 p-1">
      {options.map((opt) => {
        const active = opt.id === value;
        return (
          <button
            key={opt.id}
            type="button"
            onClick={() => onChange(opt.id)}
            className={`inline-flex min-h-9 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition sm:min-h-7 ${
              active
                ? "bg-white text-ink ring-1 ring-stone-200"
                : "text-stone-600 hover:text-ink"
            }`}
          >
            <span>{tText(opt.label)}</span>
            {opt.count !== undefined && (
              <span
                className="font-normal tabular-nums text-stone-500"
              >
                {opt.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

export function QuotaProgress({
  current,
  max,
  label = "Quota",
  unit = "",
}: {
  current: number;
  max: number;
  label?: string;
  unit?: string;
}) {
  const { tText } = useI18n();
  const ratio = max > 0 ? current / max : 0;
  const pct = Math.min(100, Math.round(ratio * 100));
  const isFull = current >= max;
  const isWarning = ratio >= 0.8 && !isFull;

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between text-xs">
        <span className="font-semibold text-stone-700">{tText(label)}</span>
        <span className="font-semibold tabular-nums text-ink">
          {current} / {max} {unit ? tText(unit) : ""}
          {isFull ? (
            <span className="ms-2 text-xs font-semibold text-amber-800">{tText("Complet")}</span>
          ) : isWarning ? (
            <span className="ms-2 text-xs font-semibold text-amber-800">{tText("Proche limite")}</span>
          ) : null}
        </span>
      </div>
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-stone-200">
        <div
          className={`h-full rounded-full transition-all duration-300 ${
            isFull || isWarning ? "bg-brand" : "bg-ink"
          }`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

export function PasswordGeneratorInput({
  label = "Mot de passe initial",
  value,
  onChange,
  hint = "Vous pouvez générer un mot de passe et le copier pour l'envoyer au gestionnaire.",
}: {
  label?: string;
  value: string;
  onChange: (val: string) => void;
  hint?: string;
}) {
  const { tText } = useI18n();
  const [copied, setCopied] = useState(false);

  // Cryptographically random (Math.random is predictable); no look-alike characters.
  const generatePassword = () => {
    const sets = ["abcdefghjkmnpqrstuvwxyz", "ABCDEFGHJKMNPQRSTUVWXYZ", "23456789", "!@#$%"];
    const all = sets.join("");
    const random = (n: number) => {
      const buf = new Uint32Array(1);
      crypto.getRandomValues(buf);
      return buf[0]! % n;
    };
    const chars = sets.map((s) => s[random(s.length)]!);
    while (chars.length < 14) chars.push(all[random(all.length)]!);
    for (let i = chars.length - 1; i > 0; i--) {
      const j = random(i + 1);
      [chars[i], chars[j]] = [chars[j]!, chars[i]!];
    }
    onChange(chars.join(""));
  };

  const copyPassword = () => {
    if (!value) return;
    navigator.clipboard.writeText(value);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between">
        <label className="block text-xs font-semibold text-stone-700">{tText(label)}</label>
        <button
          type="button"
          onClick={generatePassword}
          className="inline-flex items-center gap-1 text-xs font-semibold text-accent hover:underline"
        >
          <RefreshCw className="h-3 w-3" /> {tText("Générer automatiquement")}
        </button>
      </div>
      <div className="relative">
        <input
          type="text"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={tText("Entrez ou générez un mot de passe")}
          className={`${inputClass} pe-24 font-mono text-sm`}
        />
        <button
          type="button"
          onClick={copyPassword}
          disabled={!value}
          className="absolute end-1.5 top-1.5 inline-flex items-center gap-1 rounded-lg border border-stone-200 bg-stone-50 px-2 py-1 text-xs font-semibold text-stone-700 transition hover:bg-stone-100 disabled:opacity-40"
        >
          {copied ? (
            <>
              <Check className="h-3 w-3 text-emerald-600" /> <span className="text-emerald-700">{tText("Copié !")}</span>
            </>
          ) : (
            <>
              <Copy className="h-3 w-3" /> <span>{tText("Copier")}</span>
            </>
          )}
        </button>
      </div>
      {hint && <p className="text-xs text-stone-500">{tText(hint)}</p>}
    </div>
  );
}

export function Breadcrumbs({
  items,
}: {
  items: { label: string; onClick?: () => void }[];
}) {
  const { tText } = useI18n();
  return (
    <nav aria-label="Fil d'Ariane" className="mb-2 flex items-center gap-1.5 text-xs text-stone-500">
      {items.map((item, idx) => {
        const isLast = idx === items.length - 1;
        const translatedLabel = tText(item.label);
        return (
          <div key={item.label} className="flex items-center gap-1.5">
            {idx > 0 && <ChevronRight className="h-3.5 w-3.5 text-stone-500 rtl:rotate-180" />}
            {item.onClick ? (
              <button
                type="button"
                onClick={item.onClick}
                className="font-medium text-stone-600 hover:text-ink hover:underline"
              >
                {translatedLabel}
              </button>
            ) : isLast ? (
              <span className="font-bold text-ink">{translatedLabel}</span>
            ) : (
              <span className="font-medium text-stone-600">{translatedLabel}</span>
            )}
          </div>
        );
      })}
    </nav>
  );
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
}: {
  icon: LucideIcon;
  title: string;
  description: string;
  action?: ReactNode;
}) {
  const { tText } = useI18n();
  return (
    <div className="flex flex-col items-center justify-center p-8 text-center sm:p-12">
      <Icon className="mb-3 h-6 w-6 text-stone-500" aria-hidden />
      <h3 className="text-base font-bold text-ink">{tText(title)}</h3>
      <p className="mt-1 max-w-sm text-sm text-stone-500">{tText(description)}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function Mono({ children, strong = false, className = "" }: { children: ReactNode; strong?: boolean; className?: string }) {
  return <span className={`whitespace-nowrap tabular-nums ${strong ? "font-semibold text-ink" : "text-sm text-stone-600"} ${className}`}>{children}</span>;
}

export function Menu({
  label,
  trigger,
  triggerClassName,
  align = "right",
  width = "w-64",
  children,
}: {
  label: string;
  trigger: ReactNode;
  triggerClassName: string;
  align?: "left" | "right";
  width?: string;
  children: (close: () => void) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function onPointerDown(event: PointerEvent) {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return (
    <div ref={rootRef} className="relative">
      <button type="button" aria-label={label} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((v) => !v)} className={triggerClassName}>
        {trigger}
      </button>
      {open && (
        <div
          role="menu"
          className={`absolute top-full z-40 mt-2 ${width} max-sm:fixed max-sm:inset-x-3 max-sm:top-16 max-sm:w-auto overflow-hidden rounded-2xl border border-stone-200 bg-white p-1.5 shadow-xl ${
            align === "right" ? "end-0" : "start-0"
          }`}
        >
          {children(() => setOpen(false))}
        </div>
      )}
    </div>
  );
}

export const menuItem =
  "flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-start text-sm font-medium text-stone-700 transition hover:bg-stone-100 hover:text-ink";

export type RowAction = { label: string; icon: LucideIcon; href?: string; onClick?: () => void; danger?: boolean };

// The "…" button of a row. A popover, so the table's scrolling area cannot cut it; the browser
// closes it on Escape or a tap outside and gives the focus back.
export function RowMenu({ label, actions }: { label: string; actions: RowAction[] }) {
  const { tText } = useI18n();
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const close = () => menu.current?.hidePopover();
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    return () => {
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
    };
  }, [open]);

  function place() {
    const box = menu.current;
    const at = trigger.current?.getBoundingClientRect();
    if (!box || !at) return;
    const { offsetWidth: width, offsetHeight: height } = box;
    const rtl = document.documentElement.dir === "rtl";
    const left = rtl ? at.left : at.right - width;
    const below = at.bottom + 4;
    box.style.left = `${Math.max(8, Math.min(left, window.innerWidth - width - 8))}px`;
    box.style.top = `${below + height > window.innerHeight - 8 ? Math.max(8, at.top - height - 4) : below}px`;
  }

  function onKeyDown(event: ReactKeyboardEvent<HTMLDivElement>) {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    event.preventDefault();
    const items = [...event.currentTarget.querySelectorAll<HTMLElement>('[role="menuitem"]')];
    const next = items.indexOf(document.activeElement as HTMLElement) + (event.key === "ArrowDown" ? 1 : -1);
    items[(next + items.length) % items.length]?.focus();
  }

  return (
    <>
      <button ref={trigger} type="button" popoverTarget={id} aria-haspopup="menu" aria-expanded={open} aria-label={label} title={tText("Plus d'actions")} className={`${iconButton} max-sm:h-11 max-sm:w-11`}>
        <Ellipsis className="h-5 w-5" aria-hidden />
      </button>
      <div
        ref={menu}
        id={id}
        popover="auto"
        role="menu"
        aria-label={label}
        onKeyDown={onKeyDown}
        onToggle={(event) => {
          const opened = event.newState === "open";
          setOpen(opened);
          if (!opened) return;
          place();
          menu.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus({ preventScroll: true });
        }}
        className="fixed inset-auto m-0 w-64 rounded-2xl border border-stone-200 bg-white p-1.5 text-start shadow-xl"
      >
        {actions.map(({ label: text, icon: Icon, href, onClick, danger }) => {
          const content = (
            <>
              <Icon className={`h-4 w-4 shrink-0 ${danger ? "" : "text-stone-500"}`} aria-hidden />
              {tText(text)}
            </>
          );
          const className = `${menuItem} min-h-11 sm:min-h-9 sm:py-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${danger ? "mt-1 border-t border-stone-100 text-red-700! hover:bg-red-50" : ""}`;
          const run = () => {
            menu.current?.hidePopover();
            onClick?.();
          };
          return href ? (
            <a key={text} href={href} role="menuitem" onClick={run} className={className}>
              {content}
            </a>
          ) : (
            <button key={text} type="button" role="menuitem" onClick={run} className={className}>
              {content}
            </button>
          );
        })}
      </div>
    </>
  );
}

type Toast = { id: number; message: string };

const ToastContext = createContext<((message: string) => void) | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
  const { tText } = useI18n();
  const [toasts, setToasts] = useState<Toast[]>([]);
  const nextId = useRef(0);

  const notify = useCallback((message: string) => {
    const id = ++nextId.current;
    setToasts((list) => [...list, { id, message }]);
    setTimeout(() => setToasts((list) => list.filter((t) => t.id !== id)), 3500);
  }, []);

  return (
    <ToastContext.Provider value={notify}>
      {children}
      <div aria-live="polite" className="print:hidden pointer-events-none fixed bottom-5 end-5 z-50 flex flex-col items-end gap-2">
        {toasts.map((t) => (
          <div key={t.id} className="pointer-events-auto flex max-w-sm items-start gap-3 rounded-xl bg-ink px-4 py-3 text-sm text-white shadow-xl">
            {tText(t.message)}
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): (message: string) => void {
  const notify = useContext(ToastContext);
  if (!notify) throw new Error("useToast must be used inside <ToastProvider>");
  return notify;
}

export function Avatar({ name, size = "md" }: { name: string; size?: "md" | "lg" }) {
  const letters = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]!.toUpperCase())
    .join("");
  return (
    <span
      aria-hidden
      className={`flex shrink-0 items-center justify-center rounded-full bg-stone-100 font-bold text-stone-700 ${
        size === "md" ? "h-8 w-8 text-xs" : "h-11 w-11 text-sm"
      }`}
    >
      {letters}
    </span>
  );
}

export const ALERT_STYLES: Record<Alerte["niveau"], { icon: LucideIcon; className: string; label: string }> = {
  critique: { icon: CircleAlert, className: "bg-red-50 text-red-600", label: "Critique" },
  attention: { icon: TriangleAlert, className: "bg-amber-50 text-amber-600", label: "Attention" },
  info: { icon: Info, className: "bg-stone-100 text-stone-600", label: "Information" },
};


export function Modal({
  title,
  description,
  onClose,
  children,
}: {
  title: string;
  description?: ReactNode;
  onClose: () => void;
  children: ReactNode;
}) {
  const { tText } = useI18n();
  const titleId = useId();
  const panel = useRef<HTMLDivElement>(null);

  // Escape, a click beside the window or the X: ask first when a form holds unsaved typing.
  // A form that is no longer on screen was saved and replaced by its result.
  const editedForm = useRef<HTMLFormElement | null>(null);
  const [asking, setAsking] = useState(false);
  const requestClose = useCallback(() => {
    if (editedForm.current?.isConnected) setAsking(true);
    else onClose();
  }, [onClose]);

  // Keyboard focus enters the window, and goes back where it was on close.
  const [opener] = useState(() => (typeof document === "undefined" ? null : (document.activeElement as HTMLElement | null)));
  useEffect(() => {
    if (!panel.current?.contains(document.activeElement)) panel.current?.focus();
    return () => opener?.focus?.();
  }, [opener]);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      const dialogs = document.querySelectorAll('[role="dialog"]');
      const box = panel.current;
      // Only the window on top reacts (a confirmation can sit above another window).
      if (!box || !dialogs[dialogs.length - 1]?.contains(box)) return;
      if (event.key === "Escape" && !event.defaultPrevented) {
        // One press closes one window, not also the one under it.
        event.preventDefault();
        requestClose();
      }
      if (event.key !== "Tab") return;
      const items = [...box.querySelectorAll<HTMLElement>("a[href], button, input, select, textarea")].filter((el) => !el.matches(":disabled") && el.offsetParent !== null);
      const first = items[0];
      const last = items[items.length - 1];
      const at = document.activeElement;
      if (!first || !last) return;
      if (event.shiftKey ? at === first || at === box || !box.contains(at) : at === last || !box.contains(at)) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
      }
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [requestClose]);

  return (
    <div role="dialog" aria-modal="true" aria-labelledby={titleId} className="fixed inset-0 z-50 m-0! flex items-end justify-center p-0 sm:items-center sm:p-4">
      <button type="button" aria-label={tText("Fermer")} onClick={requestClose} className="print:hidden absolute inset-0 h-full w-full cursor-default bg-ink/40" />
      <div
        ref={panel}
        tabIndex={-1}
        data-print-window
        onChange={(event) => {
          const { form } = event.target as unknown as HTMLInputElement;
          if (form) editedForm.current = form;
        }}
        className="relative outline-none max-h-[90vh] sm:max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-[10px] sm:rounded-[10px] bg-white p-5 sm:p-6 shadow-2xl"
      >
        {/* Mobile handle indicator */}
        <div className="mx-auto mb-3 h-1.5 w-12 rounded-full bg-stone-300 sm:hidden" />
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id={titleId} className="text-lg font-bold text-ink">
              {typeof title === "string" ? tText(title) : title}
            </h2>
            {description && <p className="mt-1 text-sm text-stone-500">{typeof description === "string" ? tText(description) : description}</p>}
          </div>
          <button type="button" onClick={requestClose} aria-label={tText("Fermer")} className="print:hidden rounded-lg p-1.5 text-stone-500 hover:bg-stone-100 hover:text-ink">
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="mt-5">{children}</div>
      </div>
      {asking && (
        <Modal title="Fermer sans enregistrer ?" description="Ce que vous avez saisi sera perdu." onClose={() => setAsking(false)}>
          <div className="flex flex-wrap justify-end gap-3">
            <button type="button" onClick={onClose} className={button("danger")}>
              {tText("Fermer sans enregistrer")}
            </button>
            <button type="button" autoFocus onClick={() => setAsking(false)} className={button("primary")}>
              {tText("Continuer la saisie")}
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}

export const inputClass =
  "block w-full rounded-xl border border-stone-300 bg-white px-3 py-2 min-h-10 text-sm text-ink placeholder:text-stone-500 transition focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20 disabled:bg-stone-100";

export function Field({ label, hint, className = "", ...inputProps }: { label: string; hint?: string } & InputHTMLAttributes<HTMLInputElement>) {
  const { tText } = useI18n();
  const id = useId();
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-xs font-semibold text-stone-700">
        {tText(label)}
      </label>
      <input
        id={id}
        className={`${inputClass} ${className}`}
        {...inputProps}
        placeholder={inputProps.placeholder ? tText(inputProps.placeholder) : undefined}
      />
      {hint && <p className="text-xs text-stone-500">{tText(hint)}</p>}
    </div>
  );
}

export function describeError(err: unknown): { message: string; details: string[] } {
  if (err instanceof ApiError) {
    // The server explains most refusals precisely (quota reached, read-only for sub-admins,
    // wrong plan...): show that. The generic texts only replace its bare technical messages.
    if (err.status === 400 && (!err.message || err.message === "Validation error")) {
      return { message: "Certains champs sont invalides.", details: err.details };
    }
    if (err.status === 403 && (!err.message || err.message === "Forbidden")) {
      return { message: "Vous n'avez pas les droits pour cette action.", details: [] };
    }
    if (err.status >= 500 && (!err.message || err.message === "Internal Server Error")) {
      return { message: "Le serveur a rencontré une erreur. Réessayez dans un instant.", details: [] };
    }
    if (err.status === 429) return { message: "Trop de requêtes. Réessayez dans une minute.", details: [] };
    return { message: err.message, details: err.status === 400 ? err.details : [] };
  }
  return { message: "Serveur injoignable. Vérifiez votre connexion.", details: [] };
}

export function FormError({ error }: { error: { message: string; details: string[] } | null }) {
  const { tText } = useI18n();
  if (!error) return null;
  return (
    <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
      <p className="font-semibold">{tText(error.message)}</p>
      {error.details.length > 0 && (
        <ul className="mt-1 list-disc pl-5 text-xs">
          {error.details.map((d) => (
            <li key={d}>{tText(d)}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function ConfirmModal({
  title,
  description,
  message,
  confirmLabel = "Supprimer",
  onConfirm,
  onClose,
  onCancel,
  loading = false,
  open = true,
  isOpen = true,
  confirmText,
}: {
  title: string;
  description?: string;
  message?: string;
  confirmLabel?: string;
  // For destructive actions on large data (a residence, a building): the user must type this
  // exact text before the button unlocks.
  confirmText?: string;
  onConfirm: () => void | Promise<void>;
  onClose?: () => void;
  onCancel?: () => void;
  loading?: boolean;
  open?: boolean;
  isOpen?: boolean;
}) {
  const { tText } = useI18n();
  const [typed, setTyped] = useState("");
  const isVisible = open && isOpen;
  if (!isVisible) return null;

  const handleClose = onCancel || onClose || (() => {});
  const desc = description || message || "Cette action est irréversible.";
  const locked = !!confirmText && typed.trim() !== confirmText.trim();

  return (
    <Modal title={typeof title === "string" ? tText(title) : title} description={typeof desc === "string" ? tText(desc) : desc} onClose={handleClose}>
      {confirmText && (
        <label className="block pt-2 text-sm text-stone-600">
          {tText("Pour confirmer, tapez")} <strong className="font-semibold text-ink">{confirmText}</strong>
          <input
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            className={`${inputClass} mt-2`}
            autoComplete="off"
            autoFocus
            aria-label={tText("Texte de confirmation")}
          />
        </label>
      )}
      <div className="flex items-center justify-end gap-3 pt-4">
        <button type="button" onClick={handleClose} disabled={loading} className={button("secondary")}>
          {tText("Annuler")}
        </button>
        <button
          type="button"
          onClick={() => void onConfirm()}
          disabled={loading || locked}
          className={button("danger")}
        >
          {loading ? tText("Suppression...") : tText(confirmLabel)}
        </button>
      </div>
    </Modal>
  );
}

export function DeleteButton({ label = "Supprimer", onClick }: { label?: string; onClick: () => void }) {
  const { tText } = useI18n();
  return (
    <button type="button" onClick={onClick} title={tText(label)} aria-label={tText(label)} className={`${iconButton} hover:bg-red-50 hover:text-red-700`}>
      <Trash2 className="h-4 w-4" aria-hidden />
    </button>
  );
}

export function ActionGroup({
  onEdit,
  onDelete,
  editLabel = "Modifier",
  deleteLabel = "Supprimer",
}: {
  onEdit?: () => void;
  onDelete?: () => void;
  editLabel?: string;
  deleteLabel?: string;
}) {
  const { tText } = useI18n();
  return (
    <div className="flex items-center gap-0.5">
      {onEdit && (
        <button
          type="button"
          onClick={onEdit}
          title={tText(editLabel)}
          aria-label={tText(editLabel)}
          className={iconButton}
        >
          <Pencil className="h-4 w-4" aria-hidden />
        </button>
      )}
      {onDelete && (
        <DeleteButton label={deleteLabel} onClick={onDelete} />
      )}
    </div>
  );
}

export const NOTHING_TO_EXPORT = "Aucune donnée à exporter pour cette période.";

// Dates reach the screens as "24/12/2026" or "2026-12-24"; a row without a usable date is kept.
export function inPeriod(value: string | null | undefined, start: string, end: string): boolean {
  const fr = /^(\d{2})\/(\d{2})\/(\d{4})/.exec(value ?? "");
  const iso = fr ? `${fr[3]}-${fr[2]}-${fr[1]}` : /^\d{4}-\d{2}-\d{2}/.exec(value ?? "")?.[0];
  if (!iso) return true;
  return (!start || iso >= start) && (!end || iso <= end);
}

// Returns false when there was nothing to download.
export function downloadCsv(data: Record<string, unknown>[], filename: string): boolean {
  if (data.length === 0) return false;
  const headers = Object.keys(data[0]!);
  // A name such as "=HYPERLINK(...)" would run as a formula once opened in Excel.
  const cell = (val: unknown) => {
    // French Excel only reads "3500,5" as a number.
    const text = typeof val === "number" ? String(val).replace(".", ",") : String(val ?? "");
    const safe = typeof val === "string" && /^(?:[=@\t\r]|[+-](?![\d\s().-]*$))/.test(text) ? `'${text}` : text;
    return `"${safe.replace(/"/g, '""')}"`;
  };
  const lines = [headers.map(cell).join(";"), ...data.map((item) => headers.map((h) => cell(item[h])).join(";"))];
  const url = URL.createObjectURL(new Blob(["\uFEFF" + lines.join("\r\n")], { type: "text/csv;charset=utf-8;" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
  return true;
}

// Whole months, so that deadlines later in the month are included.
export function periodRange(type: "month" | "quarter" | "year" | "all"): { start: string; end: string } {
  if (type === "all") return { start: "2000-01-01", end: "2099-12-31" };
  const now = new Date();
  const year = now.getFullYear();
  const [first, count] = type === "month" ? [now.getMonth(), 1] : type === "quarter" ? [Math.floor(now.getMonth() / 3) * 3, 3] : [0, 12];
  const iso = (d: Date) => d.toLocaleDateString("en-CA");
  return { start: iso(new Date(year, first, 1)), end: iso(new Date(year, first + count, 0)) };
}

const PERIODS = [
  { id: "month", label: "Ce mois" },
  { id: "quarter", label: "Ce trimestre" },
  { id: "year", label: "Cette année" },
  { id: "all", label: "Toutes les dates" },
] as const;

const dateInput = "min-h-9 rounded-lg border border-stone-300 bg-white px-2.5 text-sm text-ink focus:border-ink focus:outline-none focus:ring-1 focus:ring-ink";

export function ExportPeriodToolbar({
  onExportCsv,
  onPrint,
  startDate = "",
  endDate = "",
  onPeriodChange,
}: {
  onExportCsv?: () => void;
  onPrint?: () => void;
  // Left out for lists that show a current situation (residents, unpaid dues): a period means nothing there.
  startDate?: string;
  endDate?: string;
  onPeriodChange?: (start: string, end: string) => void;
}) {
  const { tText } = useI18n();
  const preset = PERIODS.find(({ id }) => periodRange(id).start === startDate && periodRange(id).end === endDate)?.id;
  const [ownDates, setOwnDates] = useState(false);
  const custom = ownDates || !preset;

  return (
    <div className="flex flex-wrap items-center gap-2 print:hidden">
      {onPeriodChange && (
        <>
          <label className="inline-flex items-center gap-2 text-sm text-stone-600">
            {tText("Période à exporter")}
            <select
              value={custom ? "custom" : preset}
              onChange={(e) => {
                const choice = PERIODS.find(({ id }) => id === e.target.value);
                setOwnDates(!choice);
                if (choice) {
                  const { start, end } = periodRange(choice.id);
                  onPeriodChange(start, end);
                }
              }}
              className={dateInput}
            >
              {PERIODS.map(({ id, label }) => (
                <option key={id} value={id}>
                  {tText(label)}
                </option>
              ))}
              <option value="custom">{tText("Choisir les dates")}</option>
            </select>
          </label>
          {custom && (
            <span className="flex items-center gap-1.5">
              <input type="date" aria-label={tText("Du")} value={startDate} onChange={(e) => onPeriodChange(e.target.value, endDate)} className={dateInput} />
              <span className="text-stone-500" aria-hidden>–</span>
              <input type="date" aria-label={tText("Au")} value={endDate} onChange={(e) => onPeriodChange(startDate, e.target.value)} className={dateInput} />
            </span>
          )}
        </>
      )}
      {onExportCsv && (
        <button type="button" onClick={onExportCsv} className={button("secondary", "sm")}>
          <FileSpreadsheet className="h-4 w-4" aria-hidden />
          {tText("Exporter")}
        </button>
      )}
      {onPrint && (
        <button type="button" onClick={onPrint} className={button("secondary", "sm")}>
          <Printer className="h-4 w-4" aria-hidden />
          {tText("Imprimer")}
        </button>
      )}
    </div>
  );
}

export function formatWhatsAppPhone(phone?: string): string {
  if (!phone) return "";
  const cleaned = phone.replace(/[^0-9]/g, "");
  if (cleaned.startsWith("0") && cleaned.length === 10) {
    return `213${cleaned.slice(1)}`;
  }
  return cleaned;
}

export function shareViaWhatsApp(phone: string | undefined, message: string) {
  const intlPhone = formatWhatsAppPhone(phone);
  const encodedText = encodeURIComponent(message);
  const url = intlPhone ? `https://wa.me/${intlPhone}?text=${encodedText}` : `https://api.whatsapp.com/send?text=${encodedText}`;
  window.open(url, "_blank", "noopener,noreferrer");
}

export function QuittanceModal({
  paiement,
  residenceNom = "Résidence",
  onClose,
}: {
  paiement: {
    resident: string;
    logement: string;
    montant: number;
    date: string;
    reference: string;
    mode: string;
    telephone?: string;
    encaissePar?: string;
    periode?: string | null;
    acompte?: boolean;
  };
  residenceNom?: string;
  onClose: () => void;
}) {
  const { tText, formatCurrency, locale } = useI18n();
  const mois = paiement.periode ? ` de ${moisLabel(paiement.periode)}${paiement.acompte ? " (acompte)" : ""}` : "";
  const whatsappMsg = `Bonjour ${paiement.resident}, voici votre quittance de règlement des charges de copropriété${mois} pour le logement ${paiement.logement} : Montant ${formatCurrency(paiement.montant)}, date ${paiement.date}, réf ${paiement.reference}. Document officiel délivré par le Syndic ${residenceNom}. Merci pour votre contribution !`;

  return (
    <Modal title="Quittance" onClose={onClose}>
      <div id="quittance-print" className="space-y-6 rounded-2xl border border-stone-200 bg-white p-6 text-sm">
        <div className="flex items-start justify-between border-b border-stone-200 pb-4">
          <div>
            <div className="flex items-center gap-2">
              <span className="text-base font-bold text-ink">{residenceNom}</span>
            </div>
            <p className="mt-0.5 text-xs text-stone-600">{tText("Reçu de paiement")}</p>
          </div>
          <div className="text-end">
            <span className="rounded-md border border-emerald-300 bg-emerald-50 px-2 py-0.5 text-xs font-bold text-emerald-800">
              {paiement.acompte ? tText("Acompte") : tText("Payé")}
            </span>
            <p className="mt-1 tabular-nums text-xs text-stone-500">{tText("Réf :")} {paiement.reference}</p>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <p className="text-xs font-bold text-stone-500">{tText("Résident")}</p>
            <p className="mt-0.5 text-sm font-bold text-ink">{paiement.resident}</p>
            {paiement.telephone && <p className="tabular-nums text-xs text-stone-500">{paiement.telephone}</p>}
          </div>
          <div>
            <p className="text-xs font-bold text-stone-500">{tText("Logement")}</p>
            <p className="mt-0.5 text-sm font-bold text-ink">{paiement.logement}</p>
            <p className="text-xs text-stone-500">{tText("Charges communes & entretien")}</p>
          </div>
        </div>

        <div className="rounded-xl border border-stone-200 bg-white p-4">
          <div className="flex items-center justify-between border-b border-stone-100 pb-2 text-xs text-stone-500">
            <span>{tText("Désignation")}</span>
            <span>{tText("Date d'encaissement")}</span>
            <span>{tText("Montant")}</span>
          </div>
          <div className="flex items-center justify-between pt-3">
            <div>
              <p className="font-bold text-ink">{tText("Charges de Copropriété")}</p>
              {paiement.periode && <p className="text-xs font-semibold text-ink">{moisLabel(paiement.periode, locale)}{paiement.acompte && ` (${tText("acompte")})`}</p>}
              <p className="text-xs text-stone-500">{tText("Règlement par")} {paiement.mode}</p>
            </div>
            <span className="text-xs text-stone-600">{paiement.date}</span>
            <span className="tabular-nums text-lg font-bold text-ink">{formatCurrency(paiement.montant)}</span>
          </div>
        </div>

        <div className="flex items-center justify-between text-xs text-stone-500">
          <div>
            <span className="font-medium text-stone-500">{tText("Encaissé par :")} </span>
            <span className="font-semibold text-ink">{paiement.encaissePar || tText("Administration du Syndic")}</span>
          </div>
          <div className="text-end italic">
            {tText("Document officiel tenant lieu de reçu de paiement.")}
          </div>
        </div>

        <div className="mt-6 flex flex-wrap justify-end gap-2 border-t border-stone-200 pt-4 print:hidden">
          <button type="button" onClick={onClose} className={button("secondary")}>
            {tText("Fermer")}
          </button>
          <button
            type="button"
            onClick={() => shareViaWhatsApp(paiement.telephone, whatsappMsg)}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-stone-300 bg-white px-4 text-sm font-semibold text-ink hover:bg-stone-50"
          >
            <MessageCircle className="h-4 w-4" aria-hidden />
            {tText("Partager WhatsApp")}
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className={button("primary")}
          >
            <Printer className="h-4 w-4" aria-hidden />
            {tText("Imprimer la Quittance")}
          </button>
        </div>
      </div>
    </Modal>
  );
}

export type RelanceLevel = "amiable" | "avertissement" | "mise_en_demeure";

export function RelanceMiseEnDemeureModal({
  impaye,
  residenceNom = "Résidence",
  onClose,
}: {
  impaye: {
    resident: string;
    logement: string;
    totalDu: number;
    moisImpayes: number;
    telephone?: string;
    dernierReglement?: string;
  };
  residenceNom?: string;
  onClose: () => void;
}) {
  const { tText, formatCurrency } = useI18n();
  const [level, setLevel] = useState<RelanceLevel>("amiable");
  const today = new Date().toLocaleDateString("fr-FR");

  const levelConfigs = {
    amiable: {
      badge: "Niveau 1 · Rappel Amiable",
      badgeTone: "warning" as Tone,
      title: "RAPPEL DE CHARGES IMPAYÉES (RELANCE AMIABLE)",
      delai: "8 jours",
      objet: `Rappel de cotisations en attente - Logement ${impaye.logement}`,
      intro: `Sauf erreur ou omission de notre part, nous constatons à ce jour que votre compte de charges de copropriété présente un solde débiteur.`,
      actionText: `Nous vous invitons courtoisement à bien vouloir régulariser cette situation sous un délai de huit (8) jours, soit par virement, versement bancaire/CCP ou directement auprès du bureau du syndic.`,
      legalNotice: `En cas de paiement déjà effectué entre-temps, nous vous prions de ne pas tenir compte de cette présente correspondance.`,
      whatsappIntro: `Bonjour ${impaye.resident}, nous constatons un retard de cotisation de ${formatCurrency(impaye.totalDu)} (${impaye.moisImpayes} mois) pour votre logement ${impaye.logement}. Merci de bien vouloir régulariser auprès du Syndic sous 8 jours. Bien cordialement.`,
    },
    avertissement: {
      badge: "Niveau 2 · Avertissement Formel",
      badgeTone: "danger" as Tone,
      title: "AVERTISSEMENT FORMEL POUR RETARD DE COTISATION",
      delai: "8 jours",
      objet: `Dernier avis avant mise en demeure - Logement ${impaye.logement}`,
      intro: `Malgré notre précédent rappel resté sans suite favorable, votre compte présente toujours un arriéré important de ${impaye.moisImpayes} mois d'impayés pour un montant total de ${formatCurrency(impaye.totalDu)}.`,
      actionText: `Le bon fonctionnement des services communs (électricité Sonelgaz, sécurité, ascenseurs, hygiène) dépend de la contribution rigoureuse de chaque copropriétaire. Nous vous demandons impérativement de solder ce montant sous huitaine.`,
      legalNotice: `À défaut de régularisation intégrale dans ce délai, une procédure officielle de mise en demeure avec majorations et frais de recouvrement sera engagée à votre charge.`,
      whatsappIntro: `AVIS FORMEL : M./Mme ${impaye.resident}, malgré nos relances, vos charges de copropriété (${impaye.logement}) demeurent impayées pour un total de ${formatCurrency(impaye.totalDu)}. Merci de régulariser d'urgence sous 8 jours afin d'éviter l'ouverture d'un contentieux.`,
    },
    mise_en_demeure: {
      badge: "Niveau 3 · Mise en Demeure Officielle",
      badgeTone: "dark" as Tone,
      title: "MISE EN DEMEURE OFFICIELLE (SOMMATION DE PAYER SOUS 15 JOURS)",
      delai: "15 jours francs",
      objet: `SOMMATION DE PAYER AVANT ACTION CONTENTIEUSE ET SAISIE - Logement ${impaye.logement}`,
      intro: `Par la présente, en notre qualité de Syndic légalement mandaté de la copropriété ${residenceNom}, nous vous METTONS EN DEMEURE FORMELLE de procéder au règlement immédiat de votre dette s'élevant à ${formatCurrency(impaye.totalDu)}.`,
      actionText: `Vous disposez d'un délai impératif de QUINZE (15) JOURS FRANCS à compter de la date de notification de la présente pour solder l'intégralité de cette créance liquide et exigible.`,
      legalNotice: `Vu les dispositions légales régissant la copropriété des immeubles bâtis (Ordonnance n° 76-80 et décrets d'application), à défaut de paiement intégral dans le délai imparti de 15 jours, le dossier sera transmis à notre conseil juridique pour saisine de la juridiction compétente en référé-provision, inscription de privilège immobilier et recouvrement forcé par voie d'huissier de justice, tous frais de justice et intérêts de retard restant intégralement à votre charge exclusive.`,
      whatsappIntro: `MISE EN DEMEURE OFFICIELLE : M./Mme ${impaye.resident} (Logement ${impaye.logement}). Vous êtes mis en demeure de payer la somme de ${formatCurrency(impaye.totalDu)} sous 15 jours francs. Passé ce délai, le dossier sera transmis à l'huissier de justice pour poursuite judiciaire. Syndic ${residenceNom}.`,
    },
  };

  const current = levelConfigs[level];

  return (
    <Modal
      title={tText("Recouvrement & Relance Officielle")}
      description={tText("Génération de relance amiable, avertissement ou mise en demeure officielle avec sommation de payer.")}
      onClose={onClose}
    >
      <div className="space-y-6 text-sm">
        {/* Level selector tabs */}
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-stone-200 bg-stone-50 p-2">
          <button
            type="button"
            onClick={() => setLevel("amiable")}
            className={`flex-1 rounded-lg px-3 py-2 text-xs font-bold transition ${
              level === "amiable" ? "bg-white text-ink shadow-xs" : "text-stone-600 hover:bg-stone-200/50"
            }`}
          >
            {tText("1. Rappel Amiable")}
          </button>
          <button
            type="button"
            onClick={() => setLevel("avertissement")}
            className={`flex-1 rounded-lg px-3 py-2 text-xs font-bold transition ${
              level === "avertissement" ? "bg-white text-ink shadow-xs" : "text-stone-600 hover:bg-stone-200/50"
            }`}
          >
            {tText("2. Avertissement")}
          </button>
          <button
            type="button"
            onClick={() => setLevel("mise_en_demeure")}
            className={`flex-1 rounded-lg px-3 py-2 text-xs font-bold transition ${
              level === "mise_en_demeure" ? "bg-stone-900 text-white shadow-xs" : "text-stone-600 hover:bg-stone-200/50"
            }`}
          >
            {tText("3. Mise en Demeure (15j)")}
          </button>
        </div>

        {/* Legal Letter Document to Print / Preview */}
        <div id="relance-print" className="space-y-5 rounded-2xl border border-stone-300 bg-white p-6 shadow-xs text-stone-800">
          <div className="flex items-start justify-between border-b border-stone-200 pb-4">
            <div>
              <p className="font-extrabold tracking-tight text-ink text-base">{tText("LE SYNDIC DE COPROPRIÉTÉ")}</p>
              <p className="text-xs text-stone-600 font-semibold">{residenceNom}</p>
              <p className="text-xs text-stone-500">{tText("Bureau de gestion immobilière")}</p>
            </div>
            <div className="text-end">
              <Pill tone={current.badgeTone}>{tText(current.badge)}</Pill>
              <p className="mt-1 text-xs text-stone-500">{tText("Date :")}{" "}{today}</p>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 rounded-xl bg-stone-50 p-4 border border-stone-200">
            <div>
              <p className="text-xs font-bold text-stone-500">{tText("Destinataire (Copropriétaire)")}</p>
              <p className="text-sm font-bold text-ink mt-0.5">{impaye.resident}</p>
              <p className="text-xs text-stone-600">{tText("Logement")} : {impaye.logement}</p>
              {impaye.telephone && <p className="tabular-nums text-xs text-stone-500">{impaye.telephone}</p>}
            </div>
            <div className="sm:text-end">
              <p className="text-xs font-bold text-stone-500">{tText("Situation Comptable")}</p>
              <p className="tabular-nums text-base font-bold text-ink mt-0.5">{formatCurrency(impaye.totalDu)}</p>
              <p className="text-xs text-stone-500">{impaye.moisImpayes} {tText("mois impayés")}</p>
              <p className="text-xs text-stone-500">{tText("Dernier règlement")} : {impaye.dernierReglement || "Néant"}</p>
            </div>
          </div>

          <div className="space-y-3">
            <p className="text-xs font-bold text-stone-700">
              {tText("Objet :")}{" "}<span className="text-ink">{current.objet}</span>
            </p>
            <p className="text-xs leading-relaxed text-stone-700">{current.intro}</p>
            <div className="rounded-lg border border-stone-300 p-3 text-xs font-medium text-ink leading-relaxed">
              {current.actionText}{" "}{tText("Délai accordé :")}{" "}<strong className="underline">{current.delai}</strong>.
            </div>
            <p className="text-xs leading-relaxed text-stone-500 italic border-l-2 border-stone-300 pl-3">
              {current.legalNotice}
            </p>
          </div>

          <div className="flex items-end justify-between border-t border-stone-200 pt-4 text-xs text-stone-600">
            <div>
              <p className="font-semibold text-ink">{tText("Pour le Syndic de Copropriété")}</p>
              <p className="text-xs text-stone-500">{tText("Signature & Cachet Officiel")}</p>
            </div>
            <div className="h-14 w-32 border border-dashed border-stone-300 rounded flex items-center justify-center text-xs text-stone-500 italic">
              {tText("Emplacement Cachet")}
            </div>
          </div>
        </div>

        {/* Modal Actions */}
        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-stone-200 pt-4 print:hidden">
          <button type="button" onClick={onClose} className={button("secondary")}>
            {tText("Fermer")}
          </button>
          <button
            type="button"
            onClick={() => shareViaWhatsApp(impaye.telephone, current.whatsappIntro)}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-stone-300 bg-white px-4 text-sm font-semibold text-ink hover:bg-stone-50"
          >
            <MessageCircle className="h-4 w-4" aria-hidden />
            {tText("Envoyer via WhatsApp")}
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className={button("primary")}
          >
            <Printer className="h-4 w-4" aria-hidden />
            {tText("Imprimer / PDF")}
          </button>
        </div>
      </div>
    </Modal>
  );
}
