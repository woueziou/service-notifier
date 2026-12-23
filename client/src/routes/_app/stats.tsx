import * as React from "react"
import { createFileRoute, Link } from "@tanstack/react-router"
import { useQuery } from "@tanstack/react-query"
import type { ColumnDef } from "@tanstack/react-table"
import type { ConsumerStats } from "@/lib/api"
import { ABUSE_MAX_BOUNCE_RATE, ABUSE_MIN_JOBS } from "@/lib/consumer-health"
import { formatNumber, formatPercent } from "@/lib/format"
import { byNumber, byText, DEFAULT_PAGE_SIZE, oneOf, parseListSearch, useClientList, type ListSearch } from "@/lib/list-search"
import { activityQuery, statsQuery } from "@/lib/queries"
import { Button } from "@/components/ui/button"
import { ActivityChart } from "@/components/shared/activity-chart"
import { DataTable } from "@/components/shared/data-table"
import { DataToolbar, SearchInput } from "@/components/shared/data-toolbar"
import { FilterSelect } from "@/components/shared/filters"
import { Meter } from "@/components/shared/meter"
import { PageHeader, SectionHeader } from "@/components/shared/page-header"
import { Pagination } from "@/components/shared/pagination"
import { RefreshIndicator } from "@/components/shared/refresh-indicator"
import { EmptyState, ErrorState } from "@/components/shared/states"
import { Stat, StatLine } from "@/components/shared/stat"
import { ConsumerStateBadge, HealthBadge } from "@/components/shared/status-badge"

const SORT_KEYS = ["name", "jobs", "bounce", "rate"] as const
const STATES = ["active", "suspended"] as const
const PERIODS = ["14", "30"] as const

interface StatsSearch extends ListSearch {
  state?: (typeof STATES)[number]
  /** Période du graphique, en jours (défaut : 30). */
  days?: (typeof PERIODS)[number]
}

export const Route = createFileRoute("/_app/stats")({
  validateSearch: (raw: Record<string, unknown>): StatsSearch => ({
    ...parseListSearch(raw, SORT_KEYS),
    state: oneOf(raw.state, STATES),
    days: oneOf(typeof raw.days === "number" ? String(raw.days) : raw.days, ["14"] as const),
  }),
  component: StatsPage,
})

function StatsPage() {
  const search = Route.useSearch()
  const navigate = Route.useNavigate()
  const stats = useQuery(statsQuery)
  const days = Number(search.days ?? "30")
  const activity = useQuery(activityQuery({ days }))

  const stateFilter = React.useMemo(
    () => (search.state ? (r: ConsumerStats) => (search.state === "suspended" ? r.suspended : !r.suspended) : undefined),
    [search.state],
  )
  const list = useClientList(stats.data?.consumers, {
    search,
    text: (r) => `${r.name} ${r.sender_email}`,
    filters: [stateFilter],
    defaultSort: { id: "bounce", dir: "desc" },
    sorters: {
      name: byText((r) => r.name),
      jobs: byNumber((r) => r.total_jobs),
      bounce: byNumber((r) => r.bounce_rate),
      rate: byNumber((r) => r.rate_limit_current),
    },
  })

  const update = (patch: Partial<StatsSearch>, keepPage = false) =>
    void navigate({ search: (prev) => ({ ...prev, ...patch, ...(keepPage ? {} : { page: undefined }) }), replace: true })
  const active = [search.q, search.state].filter(Boolean).length
  const reset = () => void navigate({ search: (prev) => ({ size: prev.size, sort: prev.sort, dir: prev.dir, days: prev.days }), replace: true })

  const columns = React.useMemo<ColumnDef<ConsumerStats>[]>(
    () => [
      {
        id: "name",
        header: "Service",
        enableSorting: true,
        meta: { className: "max-w-0 w-[22%]", skeleton: "w-40" },
        cell: ({ row }) => (
          <Link
            to="/consumers/$consumerId"
            params={{ consumerId: row.original.id }}
            className="block truncate font-bold underline decoration-transparent underline-offset-[3px] transition-colors hover:decoration-foreground/40"
          >
            {row.original.name}
          </Link>
        ),
      },
      {
        id: "health",
        header: "Santé",
        meta: { className: "w-36", skeleton: "w-16" },
        cell: ({ row }) => (row.original.suspended ? <ConsumerStateBadge consumer={row.original} /> : <HealthBadge stats={row.original} />),
      },
      {
        id: "jobs",
        header: "Envois",
        enableSorting: true,
        meta: { align: "right", firstDir: "desc", className: "w-24", skeleton: "w-10" },
        cell: ({ row }) => <span className="font-mono text-sm">{formatNumber(row.original.total_jobs)}</span>,
      },
      {
        id: "bounce",
        header: "Taux d'échec",
        enableSorting: true,
        meta: {
          firstDir: "desc",
          className: "w-[26%] pl-8",
          skeleton: "w-40",
          help: "(échecs + rebonds) ÷ total des envois, sur tout l'historique. Le trait vertical marque le seuil de 20 %.",
        },
        cell: ({ row }) => {
          const s = row.original
          const evaluated = s.total_jobs >= ABUSE_MIN_JOBS
          return (
            <div className="flex items-center gap-3">
              <Meter label={`Taux d'échec de ${s.name}`} value={s.bounce_rate} max={0.4} threshold={ABUSE_MAX_BOUNCE_RATE} className="min-w-20" />
              <span className="w-28 shrink-0 font-mono text-sm">
                {formatPercent(s.bounce_rate)}
                {!evaluated && <span className="font-sans text-muted-foreground"> · non évalué</span>}
              </span>
            </div>
          )
        },
      },
      {
        id: "rate",
        header: "Débit / min",
        enableSorting: true,
        meta: {
          firstDir: "desc",
          className: "hidden w-[18%] pl-8 lg:table-cell",
          skeleton: "w-28",
          help: "Requêtes reçues sur les 60 dernières secondes, sur un plafond de 60. Au-delà : réponse 429.",
        },
        cell: ({ row }) => {
          const s = row.original
          return (
            <div className="flex items-center gap-3">
              <Meter label={`Débit de ${s.name}`} value={s.rate_limit_current} max={s.rate_limit_max} className="min-w-16" />
              <span className="w-14 shrink-0 text-right font-mono text-sm">
                {s.rate_limit_current}
                <span className="text-muted-foreground">/{s.rate_limit_max}</span>
              </span>
            </div>
          )
        },
      },
    ],
    [],
  )

  const sum = stats.data?.summary
  return (
    <>
      <PageHeader
        title="Statistiques"
        description="Volume, taux d'échec et débit de chaque service, face aux deux limites appliquées par l'API."
        actions={<RefreshIndicator updatedAt={stats.dataUpdatedAt || undefined} isFetching={stats.isFetching} onRefresh={() => stats.refetch()} every={15} />}
      />

      <StatLine>
        <Stat label="Services" value={sum ? formatNumber(sum.total_consumers) : undefined} link={{ to: "/consumers" }} />
        <Stat label="Actifs" value={sum ? formatNumber(sum.active_consumers) : undefined} link={{ to: "/consumers", search: { state: "active" } }} />
        <Stat
          label="Suspendus"
          value={sum ? formatNumber(sum.suspended_consumers) : undefined}
          tone={sum?.suspended_consumers ? "danger" : undefined}
          link={{ to: "/consumers", search: { state: "suspended" } }}
        />
        <Stat label="Envois, tout l'historique" value={sum ? formatNumber(sum.total_jobs) : undefined} link={{ to: "/jobs" }} />
      </StatLine>

      <dl className="mt-6 grid gap-x-14 gap-y-4 text-muted-foreground md:grid-cols-2">
        <div>
          <dt className="font-bold text-foreground">Suspension automatique</dt>
          <dd className="mt-1">
            Chaque minute, un service qui compte au moins <span className="font-bold text-foreground">{ABUSE_MIN_JOBS}</span> envois et plus de{" "}
            <span className="font-bold text-foreground">{formatPercent(ABUSE_MAX_BOUNCE_RATE, 0)}</span> d'échecs est suspendu.
          </dd>
        </div>
        <div>
          <dt className="font-bold text-foreground">Limite de débit</dt>
          <dd className="mt-1">
            <span className="font-bold text-foreground">60</span> requêtes par minute et par service,{" "}
            <span className="font-bold text-foreground">120</span> par adresse IP. Au-delà, l'API répond 429.
          </dd>
        </div>
      </dl>

      <section className="mt-14">
        <SectionHeader
          title={
            <>
              Envois par jour
            </>
          }
          actions={
            <div role="group" aria-label="Période" className="flex rounded-md border border-border-strong p-0.5">
              {PERIODS.map((p) => (
                <button
                  key={p}
                  type="button"
                  aria-pressed={String(days) === p}
                  onClick={() => update({ days: p === "30" ? undefined : p }, true)}
                  className="h-7 rounded px-3 text-sm text-muted-foreground transition-colors hover:text-foreground aria-pressed:bg-foreground aria-pressed:font-bold aria-pressed:text-background"
                >
                  {p} jours
                </button>
              ))}
            </div>
          }
        />
        <div className="pt-5">
          {activity.error ? <ErrorState error={activity.error} onRetry={() => activity.refetch()} /> : <ActivityChart data={activity.data} days={days} />}
        </div>
      </section>

      <section className="mt-14">
        <SectionHeader title="Par service" />
        <DataToolbar
          search={<SearchInput value={search.q} onChange={(q) => update({ q })} placeholder="Nom ou adresse d'expéditeur" />}
          activeFilters={active}
          onReset={reset}
          filters={
            <FilterSelect
              label="Filtrer par état"
              allLabel="Tous les états"
              value={search.state}
              onChange={(state) => update({ state })}
              options={[
                { value: "active", label: "Actifs" },
                { value: "suspended", label: "Suspendus" },
              ]}
            />
          }
        />
        <DataTable
          caption="Statistiques par service"
          columns={columns}
          data={stats.isLoading ? undefined : list.rows}
          getRowId={(r) => r.id}
          sort={list.sort}
          onSortChange={(s) => update({ sort: s?.id, dir: s?.dir })}
          isLoading={stats.isLoading}
          error={stats.error}
          onRetry={() => stats.refetch()}
          empty={
            active > 0 ? (
              <EmptyState title="Aucun service ne correspond" actions={<Button onClick={reset}>Réinitialiser les filtres</Button>} />
            ) : (
              <EmptyState title="Pas encore de statistiques">Elles apparaissent dès qu'un service est créé.</EmptyState>
            )
          }
          mobileRow={(s) => (
            <>
              <div className="flex items-center justify-between gap-3">
                <Link to="/consumers/$consumerId" params={{ consumerId: s.id }} className="truncate font-bold">
                  {s.name}
                </Link>
                {s.suspended ? <ConsumerStateBadge consumer={s} /> : <HealthBadge stats={s} />}
              </div>
              <div className="mt-2.5 flex items-center gap-3">
                <Meter label={`Taux d'échec de ${s.name}`} value={s.bounce_rate} max={0.4} threshold={ABUSE_MAX_BOUNCE_RATE} />
                <span className="w-16 shrink-0 text-right font-mono text-sm">{formatPercent(s.bounce_rate)}</span>
              </div>
              <p className="mt-1.5 font-mono text-sm text-muted-foreground">
                {formatNumber(s.total_jobs)} envois · {s.rate_limit_current}/{s.rate_limit_max} par min
              </p>
            </>
          )}
        />
        {list.total > 0 && !stats.isLoading && (
          <Pagination
            page={list.page}
            size={list.size}
            total={list.total}
            unit="services"
            onPageChange={(p) => update({ page: p > 1 ? p : undefined }, true)}
            onSizeChange={(s) => update({ size: s === DEFAULT_PAGE_SIZE ? undefined : s })}
          />
        )}
      </section>
    </>
  )
}
