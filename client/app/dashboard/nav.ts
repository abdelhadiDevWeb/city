import {
  Building2,
  ChartColumn,
  ChartLine,
  CircleUser,
  CreditCard,
  FolderOpen,
  History,
  LayoutDashboard,
  Megaphone,
  ScrollText,
  SlidersHorizontal,
  UserCog,
  Users,
  Wallet,
  Wrench,
  type LucideIcon,
} from "lucide-react";
import type { Role } from "@/lib/api";
export type NavItem = { href: string; label: string; icon: LucideIcon; count?: number };

const SUPER_ADMIN_NAV: NavItem[] = [
  { href: "/dashboard", label: "Tableau de bord", icon: LayoutDashboard },
  { href: "/dashboard/ajouter-residence", label: "Résidences & Bâtiments", icon: Building2 },
  { href: "/dashboard/residents", label: "Résidents & Propriétaires", icon: Users },
  { href: "/dashboard/personnel", label: "Personnel & Tâches", icon: UserCog },
  { href: "/dashboard/assemblees", label: "Assemblées Générales (AG)", icon: ScrollText },
  { href: "/dashboard/statistiques", label: "Statistiques", icon: ChartLine },
  { href: "/dashboard/abonnements", label: "Gestion Abonnements", icon: CreditCard },
  { href: "/dashboard/rapports", label: "Rapports & Exports", icon: ChartColumn },
  { href: "/dashboard/journal", label: "Journal d'activité", icon: History },
  { href: "/dashboard/profil", label: "Mon profil", icon: CircleUser },
];

const MANAGER_NAV: NavItem[] = [
  { href: "/dashboard", label: "Tableau de bord", icon: LayoutDashboard },
  { href: "/dashboard/residences", label: "Bâtiments & Sous-Admins", icon: Building2 },
  { href: "/dashboard/residents", label: "Résidents & Propriétaires", icon: Users },
  { href: "/dashboard/finances", label: "Finances & Charges", icon: Wallet },
  { href: "/dashboard/maintenance", label: "Maintenance & Pannes", icon: Wrench },
  { href: "/dashboard/personnel", label: "Personnel & Tâches", icon: UserCog },
  { href: "/dashboard/annonces", label: "Annonces & Alertes", icon: Megaphone },
  { href: "/dashboard/assemblees", label: "Assemblées Générales (AG)", icon: ScrollText },
  { href: "/dashboard/documents", label: "Documents & Contrats", icon: FolderOpen },
  { href: "/dashboard/rapports", label: "Rapports & Exports", icon: ChartColumn },
  { href: "/dashboard/configuration", label: "Configuration & Types", icon: SlidersHorizontal },
  { href: "/dashboard/journal", label: "Journal d'activité", icon: History },
];

// The activity log is for the residence's admin; sub-admins don't see it (the API agrees).
const ADMIN_ONLY = new Set(["/dashboard/journal"]);

const ALWAYS_ALLOWED = ["/dashboard/profil"];

export function navFor(role: Role): NavItem[] {
  if (role === "super_admin") return SUPER_ADMIN_NAV;
  return role === "sub_admin" ? MANAGER_NAV.filter((item) => !ADMIN_ONLY.has(item.href)) : MANAGER_NAV;
}

export function isActive(pathname: string, href: string): boolean {
  return href === "/dashboard" ? pathname === href : pathname === href || pathname.startsWith(`${href}/`);
}

// UI-only gate so each role sees its own pages; the API enforces the real permissions.
export function canAccess(pathname: string, role: Role): boolean {
  return [...ALWAYS_ALLOWED, ...navFor(role).map((item) => item.href)].some((href) => isActive(pathname, href));
}
