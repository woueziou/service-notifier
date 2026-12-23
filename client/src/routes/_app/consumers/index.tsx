import * as React from "react"
import { createFileRoute, Link } from "@tanstack/react-router"
import { useQuery } from "@tanstack/react-query"
import type { ColumnDef } from "@tanstack/react-table"
import { Plus } from "lucide-react"
import { toast } from "sonner"
import type { Consumer, ConsumerStats } from "@/lib/api"
import { formatNumber } from "@/lib/format"
import { byNumber, byText, DEFAULT_PAGE_SIZE, oneOf, parseListSearch, useClientList, type ListSearch } from "@/lib/list-search"
import { WRITE_DENIED } from "@/lib/permissions"
import { consumersQuery, statsQuery } from "@/lib/queries"
import { useSession } from "@/components/app/session"
import { Button } from "@/components/ui/button"
import { DropdownMenuItem, DropdownMenuSeparator } from "@/components/ui/dropdown-menu"
import { Tooltip } from "@/components/ui/tooltip"
import { useConsumerActions } from "@/components/shared/consumer-actions"
import { DataTable } from "@/components/shared/data-table"
import { DataToolbar, SearchInput } from "@/components/shared/data-toolbar"
import { FilterSelect } from "@/components/shared/filters"
import { PageHeader } from "@/components/shared/page-header"
import { Pagination } from "@/components/shared/pagination"
import { RefreshIndicator } from "@/components/shared/refresh-indicator"
import { RowMenu } from "@/components/shared/row-menu"
import { EmptyState } from "@/components/shared/states"
import { ConsumerStateBadge, HealthBadge } from "@/components/shared/status-badge"
import { Timestamp } from "@/components/shared/timestamp"
import { Truncate } from "@/components/shared/truncate"

const SORT_KEYS = ["name", "sender", "state", "jobs", "created_at"] as const
const STATES = ["active", "suspended"] as const

interface ConsumersSearch extends ListSearch {
  state?: (typeof STATES)[number]
}

export const Route = createFileRoute("/_app/consumers/")({
  validateSearch: (raw: Record<string, unknown>): ConsumersSearch => ({
    ...parseListSearch(raw, SORT_KEYS),
    state: oneOf(raw.state, STATES),
  }),
  component: ConsumersPage,
})

type Row = Consumer & { stats?: ConsumerStats }

function ConsumersPage() {
  const search = Route.useSearch()
  const navigate = Route.useNavigate()
  const { canWrite } = useSession()
  const consumers = useQuery(consumersQuery)
  const stats = useQuery(statsQuery)
  const actions = useConsumerActions()

  const rows = React.useMemo<Row[] | undefined>(() => {
    const byId = new Map(stats.data?.consumers.map((s) => [s.id, s]))
    return consumers.data?.map((c) => ({ ...c, stats: byId.get(c.id) }))
  }, [consumers.data, stats.data])

  const stateFilter = React.useMemo(
    () => (search.state ? (r: Row) => (search.state === "suspended" ? r.suspended : !r.suspended) : undefined),
    [search.state],
  )
  const list = useClientList(rows, {
    search,
    text: (r) => `${r.name} ${r.sender_email} ${r.id}`,
    filters: [stateFilter],
    defaultSort: { id: "name", dir: "asc" },
    sorters: {
      name: byText((r) => r.name),
      sender: byText((r) => r.sender_email),
      state: byNumber((r) => (r.suspended ? 1 : 0)),
      jobs: byNumber((r) => r.stats?.total_jobs ?? 0),
      created_at: byText((r) => r.created_at),
    },
  })

  const update = (patch: Partial<ConsumersSearch>, keepPage = false) =>
    void navigate({ search: (prev) => ({ ...prev, ...patch, ...(keepPage ? {} : { page: undefined }) }), replace: true })
  const active = [search.q, search.state].filter(Boolean).length
  const reset = () => void navigate({ search: (prev) => ({ size: prev.size, sort: prev.sort, dir: prev.dir }), replace: true })
  const open = (r: Row) => void navigate({ to: "/consumers/$consumerId", params: { consumerId: r.id } })

  const columns = React.useMemo<ColumnDef<Row>[]>(
    () => [
      {
        id: "name",
        header: "Service",
        enableSorting: true,
        meta: { className: "max-w-0 w-[24%]", skeleton: "w-40" },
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
        id: "sender",
        header: "Adresse d'expéditeur",
        enableSorting: true,
        meta: { className: "hidden max-w-0 w-[28%] lg:table-cell", skeleton: "w-48" },
        cell: ({ row }) => <Truncate mono className="text-muted-foreground">{row.original.sender_email}</Truncate>,
      },
      {
        id: "state",
        header: "État",
        enableSorting: true,
        meta: { className: "w-32", skeleton: "w-16" },
        cell: ({ row }) => <ConsumerStateBadge consumer={row.original} />,
      },
      {
        id: "health",
        header: "Santé",
        meta: { className: "w-36", skeleton: "w-16" },
        cell: ({ row }) => (row.original.suspended ? <span className="text-subtle">–</span> : <HealthBadge stats={row.original.stats} />),
      },
      {
        id: "jobs",
        header: "Envois",
        enableSorting: true,
        meta: { align: "right", firstDir: "desc", className: "w-24", skeleton: "w-10" },
        cell: ({ row }) => <span className="font-mono text-sm">{row.original.stats ? formatNumber(row.original.stats.total_jobs) : "–"}</span>,
      },
      {
        id: "created_at",
        header: "Créé",
        enableSorting: true,
        meta: { align: "right", firstDir: "desc", className: "hidden w-36 xl:table-cell", skeleton: "w-20" },
        cell: ({ row }) => <Timestamp value={row.original.created_at} />,
      },
      {
        id: "actions",
        header: () => <span className="sr-only">Actions</span>,
        meta: { className: "w-10" },
        cell: ({ row }) => {
          const c = row.original
          return (
            <RowMenu label={c.name}>
              <DropdownMenuItem asChild>
                <Link to="/consumers/$consumerId" params={{ consumerId: c.id }}>
                  Ouvrir
                </Link>
              </DropdownMenuItem>
              <DropdownMenuItem asChild>
                <Link to="/jobs" search={{ consumer: c.id }}>
                  Voir ses envois
                </Link>
              </DropdownMenuItem>
              <DropdownMenuItem
                onSelect={() => {
                  void navigator.clipboard?.writeText(c.id)
                  toast.success("Identifiant copié")
                }}
              >
                Copier l'identifiant
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem destructive={!c.suspended} disabled={!canWrite} onSelect={() => actions.ask(c)}>
                {c.suspended ? "Réactiver" : "Suspendre"}
              </DropdownMenuItem>
            </RowMenu>
          )
        },
      },
    ],
    [actions, canWrite],
  )

  return (
    <>
      <PageHeader
        title="Services"
        description="Les applications autorisées à envoyer des e-mails (consumers). Chacune a sa clé et son adresse d'expéditeur."
        actions={
          canWrite ? (
            <Button asChild variant="primary">
              <Link to="/consumers/create">
                <Plus aria-hidden />
                Nouveau service
              </Link>
            </Button>
          ) : (
            <Tooltip label={WRITE_DENIED}>
              <Button variant="primary" aria-disabled>
                <Plus aria-hidden />
                Nouveau service
              </Button>
            </Tooltip>
          )
        }
      />

      <DataToolbar
        search={<SearchInput value={search.q} onChange={(q) => update({ q })} placeholder="Nom, adresse, identifiant" />}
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
      >
        <RefreshIndicator
          updatedAt={consumers.dataUpdatedAt || undefined}
          isFetching={consumers.isFetching}
          onRefresh={() => (void consumers.refetch(), void stats.refetch())}
        />
      </DataToolbar>

      <DataTable
        caption="Liste des services"
        columns={columns}
        data={consumers.isLoading ? undefined : list.rows}
        getRowId={(r) => r.id}
        sort={list.sort}
        onSortChange={(s) => update({ sort: s?.id, dir: s?.dir })}
        onRowOpen={open}
        isLoading={consumers.isLoading}
        error={consumers.error}
        onRetry={() => consumers.refetch()}
        empty={
          active > 0 ? (
            <EmptyState title="Aucun service ne correspond" actions={<Button onClick={reset}>Réinitialiser les filtres</Button>}>
              Vérifiez l'orthographe ou retirez le filtre d'état.
            </EmptyState>
          ) : (
            <EmptyState
              title="Aucun service enregistré"
              actions={
                canWrite && (
                  <Button asChild variant="primary">
                    <Link to="/consumers/create">Créer le premier service</Link>
                  </Button>
                )
              }
            >
              Un service reçoit une clé d'API et une adresse d'expéditeur, puis peut appeler POST /v1/send.
            </EmptyState>
          )
        }
        mobileRow={(c) => (
          <>
            <div className="flex items-start justify-between gap-3">
              <Link to="/consumers/$consumerId" params={{ consumerId: c.id }} className="truncate font-bold">
                {c.name}
              </Link>
              {c.suspended ? <ConsumerStateBadge consumer={c} /> : <HealthBadge stats={c.stats} />}
            </div>
            <div className="mt-1.5 flex items-center justify-between gap-3 text-muted-foreground">
              <span className="truncate font-mono text-sm">{c.sender_email}</span>
              <span className="shrink-0 font-mono text-sm">{c.stats ? `${formatNumber(c.stats.total_jobs)} envois` : ""}</span>
            </div>
          </>
        )}
      />

      {list.total > 0 && !consumers.isLoading && (
        <Pagination
          page={list.page}
          size={list.size}
          total={list.total}
          unit="services"
          onPageChange={(p) => update({ page: p > 1 ? p : undefined }, true)}
          onSizeChange={(s) => update({ size: s === DEFAULT_PAGE_SIZE ? undefined : s })}
        />
      )}
      {actions.dialog}
    </>
  )
}
