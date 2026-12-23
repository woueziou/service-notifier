import { ApiError } from "@/lib/api"
import { format, formatDistanceToNowStrict, isToday, isYesterday } from "date-fns"
import { fr } from "date-fns/locale"

const nf = new Intl.NumberFormat("fr-FR")
export const formatNumber = (n: number) => nf.format(n)

export const formatPercent = (ratio: number, digits = 1) =>
  `${(ratio * 100).toLocaleString("fr-FR", { minimumFractionDigits: digits, maximumFractionDigits: digits })}\u00a0%`

/** « 14:32 », « hier 09:10 », « 3 mars 14:32 », avec l'année si différente. */
export function formatDateTime(iso: string) {
  const d = new Date(iso)
  if (isToday(d)) return format(d, "HH:mm", { locale: fr })
  if (isYesterday(d)) return `hier ${format(d, "HH:mm", { locale: fr })}`
  const sameYear = d.getFullYear() === new Date().getFullYear()
  return format(d, sameYear ? "d MMM HH:mm" : "d MMM yyyy HH:mm", { locale: fr })
}

export const formatFullDateTime = (iso: string) =>
  format(new Date(iso), "EEEE d MMMM yyyy 'à' HH:mm:ss", { locale: fr })

export const formatDate = (iso: string | Date) => format(new Date(iso), "d MMM yyyy", { locale: fr })

export const formatRelative = (iso: string | number) =>
  formatDistanceToNowStrict(new Date(iso), { locale: fr, addSuffix: true })

export const shortId = (id: string) => id.slice(0, 8)

/** Titres et messages renvoyés par le serveur, traduits. */
const messages: Record<string, string> = {
  "invalid or expired code": "Code invalide ou expiré.",
  "account not found": "Aucun compte administrateur pour cette adresse.",
  "insufficient permissions": "Votre rôle ne permet pas cette action.",
  "cannot assign super_admin role": "Ce rôle ne s'attribue pas depuis la console.",
  "email already registered as admin": "Cette adresse a déjà un compte.",
  "failed to create admin user": "Le serveur n'a pas pu créer le compte.",
  "cannot delete your own account": "Vous ne pouvez pas retirer votre propre compte.",
  "admin user not found": "Ce compte n'existe plus.",
  "failed to send login email": "Le code n'a pas pu être envoyé. Réessayez dans un instant.",
  "DLQ message not found": "Ce message n'est plus dans la file (déjà rejoué ?).",
  "Job not found": "Envoi introuvable.",
  "Consumer not found": "Service introuvable.",
  "consumer name already exists": "Un service porte déjà ce nom.",
  "invalid email prefix": "Préfixe d'expéditeur invalide.",
  "consumer cannot send": "Ce service ne peut pas envoyer : il est suspendu ou supprimé.",
  "replay failed": "Le rejeu a échoué.",
  "network error": "Le serveur est injoignable.",
  "invalid response": "Réponse inattendue du serveur. Vérifiez l'adresse de l'API.",
}
const byStatus: Record<number, string> = {
  400: "Requête refusée par le serveur.",
  401: "Session expirée. Reconnectez-vous.",
  403: "Votre rôle ne permet pas cette action.",
  404: "Élément introuvable.",
  409: "Cet élément existe déjà.",
  429: "Trop de requêtes. Patientez une minute.",
}
export const humanizeError = (e: unknown) => {
  const m = e instanceof Error ? e.message : String(e)
  if (messages[m]) return messages[m]
  if (e instanceof ApiError) return byStatus[e.status] ?? "Le serveur a rencontré une erreur."
  return m
}
