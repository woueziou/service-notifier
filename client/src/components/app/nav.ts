import type { Role } from "@/lib/api"
import { can } from "@/lib/permissions"

export interface NavItem {
  to: "/dashboard" | "/jobs" | "/dlq" | "/consumers" | "/stats" | "/admin-users"
  label: string
  /** Raccourci clavier : « g » puis cette lettre. */
  key: string
  visible?: (role?: Role) => boolean
}

export const NAV: NavItem[] = [
  { to: "/dashboard", label: "Vue d'ensemble", key: "v" },
  { to: "/jobs", label: "Envois", key: "e" },
  { to: "/dlq", label: "File d'échecs", key: "f" },
  { to: "/consumers", label: "Services", key: "s" },
  { to: "/stats", label: "Statistiques", key: "t" },
  { to: "/admin-users", label: "Administrateurs", key: "a", visible: can.manageAdmins },
]

export const visibleNav = (role?: Role) => NAV.filter((n) => !n.visible || n.visible(role))
