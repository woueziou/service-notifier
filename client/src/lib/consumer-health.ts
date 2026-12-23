import type { ConsumerStats } from "@/lib/api"

export type ConsumerHealth = "sain" | "a_surveiller" | "critique"

export type ConsumerHealthInput = Pick<
  ConsumerStats,
  "suspended" | "bounce_rate" | "total_jobs" | "rate_limit_current" | "rate_limit_max"
>

/** Seuils appliqués par le backend (server/internal/service/abuse.go). */
export const ABUSE_MAX_BOUNCE_RATE = 0.2
export const ABUSE_MIN_JOBS = 10

/** Seuils d'alerte propres à la console, à ajuster selon le trafic réel. */
const WATCH_BOUNCE_RATE = 0.1
const WATCH_BOUNCE_RATE_FEW_JOBS = 0.5
const WATCH_RATE_LIMIT_USE = 0.8

/**
 * Santé d'un service, affichée par un seul badge (HealthBadge) sur la vue
 * d'ensemble, la liste des services et les statistiques.
 *
 * Entrées :
 * - suspended : le service est suspendu (manuellement ou automatiquement).
 * - bounce_rate : (failed + bounced) / total, entre 0 et 1, sur tout l'historique.
 * - total_jobs : nombre total d'envois du service.
 * - rate_limit_current / rate_limit_max : requêtes sur la dernière minute / plafond (60).
 *
 * Règle du backend : chaque minute, un service non suspendu est suspendu si
 * total_jobs >= 10 et bounce_rate > 0.2. En dessous de 10 envois, le taux
 * n'est pas évalué.
 */
export function getConsumerHealth(stats: ConsumerHealthInput): ConsumerHealth {
  const { suspended, bounce_rate, total_jobs, rate_limit_current, rate_limit_max } = stats
  const assez = total_jobs >= ABUSE_MIN_JOBS

  if (suspended || (assez && bounce_rate > ABUSE_MAX_BOUNCE_RATE)) return "critique"
  // Sur peu d'envois, un seul échec pèse lourd : seule une majorité d'échecs alerte.
  if (assez ? bounce_rate >= WATCH_BOUNCE_RATE : bounce_rate > WATCH_BOUNCE_RATE_FEW_JOBS) return "a_surveiller"
  if (rate_limit_current >= rate_limit_max * WATCH_RATE_LIMIT_USE) return "a_surveiller"
  return "sain"
}
