import type { Role } from "@/lib/api"

/** Reflète handler.RequireRole / RequireRoleForWrite côté Go. */
const rank: Record<Role, number> = { viewer: 1, admin: 2, super_admin: 3 }

export const atLeast = (role: Role | undefined, min: Role) => !!role && rank[role] >= rank[min]

export const can = {
  /** Créer / suspendre / réactiver un service, rejouer la file d'échecs. */
  write: (role?: Role) => atLeast(role, "admin"),
  /** Lister et ajouter des administrateurs. */
  manageAdmins: (role?: Role) => atLeast(role, "admin"),
  /** Retirer un administrateur. */
  removeAdmins: (role?: Role) => atLeast(role, "super_admin"),
}

export const roleLabel: Record<Role, string> = {
  viewer: "Lecteur",
  admin: "Administrateur",
  super_admin: "Super administrateur",
}

export const roleSummary: Record<Role, string> = {
  viewer: "Consulte tout, ne modifie rien.",
  admin: "Crée et suspend les services, rejoue les échecs, ajoute des comptes.",
  super_admin: "Tous les droits, y compris retirer un compte.",
}

export const WRITE_DENIED = "Réservé aux administrateurs"
