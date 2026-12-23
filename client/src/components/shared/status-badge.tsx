import type { ConsumerStats, JobStatus, Role } from "@/lib/api"
import { getConsumerHealth, type ConsumerHealth, type ConsumerHealthInput } from "@/lib/consumer-health"
import { roleLabel } from "@/lib/permissions"
import { Badge, type BadgeProps } from "@/components/ui/badge"

type Tone = NonNullable<BadgeProps["tone"]>

/** Source unique des libellés et couleurs d'état. */
export const jobStatusMeta: Record<JobStatus, { label: string; tone: Tone; fill: string }> = {
  delivered: { label: "Livré", tone: "success", fill: "bg-success-fill" },
  pending: { label: "En attente", tone: "neutral", fill: "bg-neutral-fill" },
  failed: { label: "Échec", tone: "danger", fill: "bg-danger-fill" },
  bounced: { label: "Rebond", tone: "warning", fill: "bg-warning-fill" },
}
export const JOB_STATUSES: JobStatus[] = ["delivered", "pending", "failed", "bounced"]

export function JobStatusBadge({ status }: { status: JobStatus }) {
  const m = jobStatusMeta[status] ?? { label: status, tone: "neutral" as Tone }
  return <Badge tone={m.tone}>{m.label}</Badge>
}

export function ConsumerStateBadge({ consumer }: { consumer: { active: boolean; suspended: boolean } }) {
  if (consumer.suspended) return <Badge tone="danger">Suspendu</Badge>
  if (!consumer.active) return <Badge tone="neutral">Inactif</Badge>
  return <Badge tone="success">Actif</Badge>
}

const healthMeta: Record<ConsumerHealth, { label: string; tone: Tone }> = {
  sain: { label: "Sain", tone: "success" },
  a_surveiller: { label: "À surveiller", tone: "warning" },
  critique: { label: "Critique", tone: "danger" },
}

/** Badge de santé partagé : toute la décision vit dans lib/consumer-health.ts. */
export function HealthBadge({ stats }: { stats: ConsumerHealthInput | ConsumerStats | undefined }) {
  if (!stats) return <span className="text-subtle">–</span>
  const m = healthMeta[getConsumerHealth(stats)]
  return <Badge tone={m.tone}>{m.label}</Badge>
}

const roleTone: Record<Role, Tone> = { super_admin: "brand", admin: "outline", viewer: "neutral" }

export function RoleBadge({ role }: { role: Role }) {
  return (
    <Badge tone={roleTone[role]} dot={false}>
      {roleLabel[role]}
    </Badge>
  )
}
