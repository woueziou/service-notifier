import * as React from "react"
import { createFileRoute, Link } from "@tanstack/react-router"
import { useQuery } from "@tanstack/react-query"
import { format } from "date-fns"
import { ArrowRight } from "lucide-react"
import type { Job } from "@/lib/api"
import { ABUSE_MAX_BOUNCE_RATE } from "@/lib/consumer-health"
import { formatNumber, formatPercent } from "@/lib/format"
import { uuid } from "@/lib/list-search"
import { activityQuery, consumersQuery, dlqCountQuery, jobsQuery, statsQuery } from "@/lib/queries"
import { Skeleton } from "@/components/ui/skeleton"
import { ActivityChart } from "@/components/shared/activity-chart"
import { JobSheet } from "@/components/shared/job-detail"
import { JobsTable } from "@/components/shared/jobs-table"
import { Term } from "@/components/shared/markers"
import { Meter } from "@/components/shared/meter"
import { PageHeader, SectionHeader } from "@/components/shared/page-header"
import { RefreshIndicator } from "@/components/shared/refresh-indicator"
import { EmptyState, ErrorState } from "@/components/shared/states"
import { Stat, StatLine } from "@/components/shared/stat"
import { ConsumerStateBadge, HealthBadge } from "@/components/shared/status-badge"

export const Route = createFileRoute("/_app/dashboard")({
  validateSearch: (raw: Record<string, unknown>): { job?: string } => ({ job: uuid(raw.job) }),
  component: DashboardPage,
})

const DAYS = 14

function DashboardPage() {
  const search = Route.useSearch()
  const navigate = Route.useNavigate()
  const activity = useQuery(activityQuery({ days: DAYS }))
  const stats = useQuery(statsQuery)
  const dlq = useQuery(dlqCountQuery)
  const consumers = useQuery(consumersQuery)
  const pending = useQuery(jobsQuery({ status: "pending", limit: 1 }))
  const recent = useQuery(jobsQuery({ limit: 8 }))

  const today = activity.data?.at(-1)
  const todayKey = format(new Date(), "yyyy-MM-dd")
  const todayTotal = today ? today.delivered + today.failed + today.bounced + today.pending : undefined
  const todayFailed = today ? today.failed + today.bounced : undefined
  const dayLink = (status?: Job["status"]) => ({ to: "/jobs" as const, search: { from: todayKey, to: todayKey, status } })

  const watch = React.useMemo(
    () => [...(stats.data?.consumers ?? [])].sort((a, b) => b.bounce_rate - a.bounce_rate).slice(0, 5),
    [stats.data],
  )
  const openJob = React.useCallback((job: Job) => void navigate({ search: { job: job.id } }), [navigate])
  const refetchAll = () => [activity, stats, dlq, pending, recent].forEach((q) => void q.refetch())
  const fetching = activity.isFetching || stats.isFetching || recent.isFetching

  return (
    <>
      <PageHeader
        title="Vue d'ensemble"
        description="Ce qui est parti aujourd'hui, ce qui attend et ce qui a échoué."
        actions={<RefreshIndicator updatedAt={recent.dataUpdatedAt || undefined} isFetching={fetching} onRefresh={refetchAll} />}
      />

      {/* Le trajet d'un message, de gauche à droite */}
      <section aria-labelledby="flux">
        <SectionHeader
          title={
            <>
              <span id="flux">Aujourd'hui</span>
            </>
          }
        />
        <StatLine>
          <Stat label="Reçus par l'API" value={todayTotal !== undefined ? formatNumber(todayTotal) : undefined} hint="Acceptés par l'API" link={dayLink()} />
          <Stat
            label="En file"
            value={pending.data ? formatNumber(pending.data.total) : undefined}
            hint="En attente d'un worker"
            link={{ to: "/jobs", search: { status: "pending" } }}
          />
          <Stat
            label="Livrés"
            value={today ? formatNumber(today.delivered) : undefined}
            hint={todayTotal ? `${formatPercent(today!.delivered / todayTotal)} du jour` : "Remis au serveur SMTP"}
            link={dayLink("delivered")}
          />
          <Stat
            label="Échecs"
            value={todayFailed !== undefined ? formatNumber(todayFailed) : undefined}
            hint={todayTotal ? `${formatPercent((todayFailed ?? 0) / todayTotal)} du jour` : "Après la dernière tentative"}
            tone={todayFailed ? "danger" : undefined}
            link={dayLink("failed")}
          />
          <Stat
            label="File d'échecs"
            value={dlq.data ? formatNumber(dlq.data.total) : undefined}
            hint="À rejouer ou à classer"
            tone={dlq.data?.total ? "danger" : undefined}
            link={{ to: "/dlq" }}
            className="col-span-2 md:col-span-1"
          />
        </StatLine>
      </section>

      <section className="mt-14">
        <SectionHeader title={`Les ${DAYS} derniers jours`} description="Choisissez un jour pour ouvrir ses envois." />
        <div className="pt-5">
          {activity.error ? <ErrorState error={activity.error} onRetry={() => activity.refetch()} /> : <ActivityChart data={activity.data} days={DAYS} />}
        </div>
      </section>

      <div className="mt-14 grid gap-x-14 gap-y-14 xl:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]">
        <section>
          <SectionHeader
            title={
              <Term definition="Envois en échec ou en rebond, divisés par le total, sur tout l'historique. Au-delà de 20 % et à partir de 10 envois, le service est suspendu automatiquement.">
                Taux d'échec par service
              </Term>
            }
            actions={
              <Link to="/stats" className="link flex items-center gap-1 text-base">
                Statistiques <ArrowRight className="size-3.5" aria-hidden />
              </Link>
            }
          />
          {stats.error ? (
            <ErrorState error={stats.error} onRetry={() => stats.refetch()} />
          ) : (
            <ul className="divide-y divide-border border-y border-border">
              {!stats.data &&
                Array.from({ length: 5 }, (_, i) => (
                  <li key={i} className="py-3.5">
                    <Skeleton className="h-4 w-2/3" />
                    <Skeleton className="mt-3 h-1.5 w-full" />
                  </li>
                ))}
              {watch.map((s) => (
                <li key={s.id} className="py-3.5">
                  <div className="flex items-center justify-between gap-3">
                    <Link
                      to="/consumers/$consumerId"
                      params={{ consumerId: s.id }}
                      className="min-w-0 truncate font-bold underline decoration-transparent underline-offset-[3px] hover:decoration-foreground/40"
                    >
                      {s.name}
                    </Link>
                    {s.suspended ? <ConsumerStateBadge consumer={s} /> : <HealthBadge stats={s} />}
                  </div>
                  <div className="mt-2.5 flex items-center gap-3">
                    <Meter label={`Taux d'échec de ${s.name}`} value={s.bounce_rate} max={0.4} threshold={ABUSE_MAX_BOUNCE_RATE} />
                    <span className="w-16 shrink-0 text-right font-mono text-sm">{formatPercent(s.bounce_rate)}</span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="min-w-0">
          <SectionHeader
            title="Derniers envois"
            actions={
              <Link to="/jobs" className="link flex items-center gap-1 text-base">
                Tous les envois <ArrowRight className="size-3.5" aria-hidden />
              </Link>
            }
          />
          <JobsTable
            jobs={recent.data?.jobs}
            consumers={consumers.data}
            onOpen={openJob}
            activeId={search.job}
            isLoading={recent.isLoading}
            error={recent.error}
            onRetry={() => recent.refetch()}
            skeletonRows={8}
            empty={
              <EmptyState title="Aucun envoi pour l'instant">
                Créez un service, puis appelez POST /v1/send : le premier message apparaîtra ici.
              </EmptyState>
            }
          />
        </section>
      </div>

      <JobSheet jobId={search.job} onClose={() => void navigate({ search: {} })} />
    </>
  )
}
