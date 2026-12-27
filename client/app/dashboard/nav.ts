import {
  Building2,
  ChartColumn,
  ChartLine,
  CircleUser,
  CreditCard,
  FolderOpen,
  History,
  House,
  Megaphone,
  SlidersHorizontal,
  UserCog,
  Users,
  Wallet,
  Wrench,
  type LucideIcon,
} from "lucide-react";
import type { Role } from "@/lib/api";
import type { Locale } from "@/lib/i18n";

type Label = Record<Locale, string>;
export type NavItem = { href: string; label: Label; icon: LucideIcon };
// A group without a title is the first one: the home page alone.
export type NavGroup = { title?: Label; items: NavItem[] };

const label = (fr: string, en: string, ar: string): Label => ({ fr, en, ar });

const HOME: NavGroup = { items: [{ href: "/dashboard", label: label("Accueil", "Home", "الرئيسية"), icon: House }] };
const RESIDENTS: NavItem = { href: "/dashboard/residents", label: label("Résidents", "Residents", "السكان"), icon: Users };
const STAFF: NavItem = { href: "/dashboard/personnel", label: label("Personnel", "Staff", "الموظفون"), icon: UserCog };
const REPORTS: NavItem = { href: "/dashboard/rapports", label: label("Rapports", "Reports", "التقارير"), icon: ChartColumn };
const ACTIVITY: NavItem = { href: "/dashboard/journal", label: label("Journal d'activité", "Activity log", "سجل النشاط"), icon: History };

const SUPER_ADMIN_NAV: NavGroup[] = [
  HOME,
  {
    title: label("Résidences", "Residences", "الإقامات"),
    items: [
      { href: "/dashboard/ajouter-residence", label: label("Résidences", "Residences", "الإقامات"), icon: Building2 },
      RESIDENTS,
      STAFF,
    ],
  },
  {
    title: label("Argent", "Money", "المال"),
    items: [
      { href: "/dashboard/abonnements", label: label("Abonnements", "Subscriptions", "الاشتراكات"), icon: CreditCard },
      { href: "/dashboard/statistiques", label: label("Statistiques", "Statistics", "الإحصائيات"), icon: ChartLine },
      REPORTS,
    ],
  },
  {
    title: label("Compte", "Account", "الحساب"),
    items: [ACTIVITY, { href: "/dashboard/profil", label: label("Mon profil", "My profile", "ملفي الشخصي"), icon: CircleUser }],
  },
];

const MANAGER_NAV: NavGroup[] = [
  HOME,
  {
    title: label("Résidence", "Residence", "الإقامة"),
    items: [
      { href: "/dashboard/residences", label: label("Bâtiments", "Buildings", "العمارات"), icon: Building2 },
      RESIDENTS,
      { href: "/dashboard/documents", label: label("Documents", "Documents", "الوثائق"), icon: FolderOpen },
    ],
  },
  {
    title: label("Argent", "Money", "المال"),
    items: [{ href: "/dashboard/finances", label: label("Finances", "Finances", "المالية"), icon: Wallet }, REPORTS],
  },
  {
    title: label("Au quotidien", "Daily work", "العمل اليومي"),
    items: [
      { href: "/dashboard/maintenance", label: label("Maintenance", "Maintenance", "الصيانة"), icon: Wrench },
      STAFF,
      { href: "/dashboard/annonces", label: label("Annonces", "Notices", "الإعلانات"), icon: Megaphone },
    ],
  },
  {
    title: label("Réglages", "Settings", "الإعدادات"),
    items: [{ href: "/dashboard/configuration", label: label("Configuration", "Configuration", "الإعدادات العامة"), icon: SlidersHorizontal }, ACTIVITY],
  },
];

// The activity log is for the residence's admin; sub-admins don't see it (the API agrees).
const ADMIN_ONLY = new Set(["/dashboard/journal"]);

const ALWAYS_ALLOWED = ["/dashboard/profil"];

export function navFor(role: Role): NavGroup[] {
  if (role === "super_admin") return SUPER_ADMIN_NAV;
  if (role === "admin") return MANAGER_NAV;
  return MANAGER_NAV.map((group) => ({ ...group, items: group.items.filter((item) => !ADMIN_ONLY.has(item.href)) }));
}

export function isActive(pathname: string, href: string): boolean {
  return href === "/dashboard" ? pathname === href : pathname === href || pathname.startsWith(`${href}/`);
}

// UI-only gate so each role sees its own pages; the API enforces the real permissions.
export function canAccess(pathname: string, role: Role): boolean {
  return [...ALWAYS_ALLOWED, ...navFor(role).flatMap((group) => group.items.map((item) => item.href))].some((href) => isActive(pathname, href));
}
