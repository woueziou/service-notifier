import * as React from "react"
import { createFileRoute } from "@tanstack/react-router"
import { useQuery } from "@tanstack/react-query"
import type { Job, JobSortKey, JobStatus } from "@/lib/api"
import { day, dayRangeToIso, DEFAULT_PAGE_SIZE, oneOf, parseListSearch, sortOf, uuid, type ListSearch } from "@/lib/list-search"
import { consumersQuery, jobsQuery } from "@/lib/queries"
import { Button } from "@/components/ui/button"
import { DataToolbar, SearchInput } from "@/components/shared/data-toolbar"
import { DateRangePicker } from "@/components/shared/date-range-picker"
import { ConsumerFilter, FilterSelect } from "@/components/shared/filters"
import { JobSheet } from "@/components/shared/job-detail"
import { JobsTable } from "@/components/shared/jobs-table"
import { PageHeader } from "@/components/shared/page-header"
import { Pagination } from "@/components/shared/pagination"
import { RefreshIndicator } from "@/components/shared/refresh-indicator"
import { EmptyState } from "@/components/shared/states"
import { JOB_STATUSES, jobStatusMeta } from "@/components/shared/status-badge"

const SORT_KEYS = ["created_at", "status", "subject", "to"] as const satisfies readonly JobSortKey[]

export interface JobsSearch extends ListSearch {
  status?: JobStatus
  consumer?: string
  from?: string
  to?: string
  /** Envoi ouvert dans le panneau latéral. */
  job?: string
  sort?: JobSortKey
}

export const Route = createFileRoute("/_app/jobs/")({
  validateSearch: (raw: Record<string, unknown>): JobsSearch => ({
    ...parseListSearch(raw, SORT_KEYS),
    status: oneOf(raw.status, JOB_STATUSES),
    consumer: uuid(raw.consumer),
    from: day(raw.from),
    to: day(raw.to),
    job: uuid(raw.job),
  }),
  component: JobsPage,
})

function JobsPage() {
  const search = Route.useSearch()
  const navigate = Route.useNavigate()
  const size = search.size ?? DEFAULT_PAGE_SIZE
  const page = search.page ?? 1
  const sort = sortOf(search)
  const range = dayRangeToIso(search.from, search.to)

  const consumers = useQuery(consumersQuery)
  const jobs = useQuery(
    jobsQuery({
      status: search.status,
      consumer_id: search.consumer,
      q: search.q,
      from: range.from,
      to: range.to,
      sort: search.sort,
      order: search.sort ? (search.dir ?? "desc") : undefined,
      limit: size,
      offset: (page - 1) * size,
    }),
  )

  /** Tout changement de filtre ou de tri revient à la première page. */
  const update = (patch: Partial<JobsSearch>, keepPage = false) =>
    void navigate({ search: (prev) => ({ ...prev, ...patch, ...(keepPage ? {} : { page: undefined }) }), replace: true })
  const openJob = React.useCallback(
    (job: Job) => void navigate({ search: (prev) => ({ ...prev, job: job.id }) }),
    [navigate],
  )

  const active = [search.q, search.status, search.consumer, search.from].filter(Boolean).length
  const reset = () => void navigate({ search: (prev) => ({ size: prev.size, sort: prev.sort, dir: prev.dir }), replace: true })

  // Page au-delà de la dernière (lien ancien, liste réduite) : on revient à la dernière.
  const lastPage = jobs.data && !jobs.isPlaceholderData ? Math.max(1, Math.ceil(jobs.data.total / size)) : undefined
  React.useEffect(() => {
    if (lastPage && page > lastPage) update({ page: lastPage > 1 ? lastPage : undefined }, true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lastPage, page])

  const emptyBecauseBounced = search.status === "bounced"

  return (
    <>
      <PageHeader title="Envois" description="Chaque demande reçue par l'API, de l'acceptation à la remise au serveur SMTP." />

      <DataToolbar
        search={<SearchInput value={search.q} onChange={(q) => update({ q })} placeholder="Destinataire, objet, identifiant" />}
        activeFilters={active}
        onReset={reset}
        filters={
          <>
            <FilterSelect
              label="Filtrer par statut"
              allLabel="Tous les statuts"
              value={search.status}
              onChange={(status) => update({ status })}
              options={JOB_STATUSES.map((s) => ({ value: s, label: jobStatusMeta[s].label }))}
            />
            <ConsumerFilter consumers={consumers.data} value={search.consumer} onChange={(consumer) => update({ consumer })} />
            <DateRangePicker value={{ from: search.from, to: search.to }} onChange={(r) => update({ from: r.from, to: r.to })} />
          </>
        }
      >
        <RefreshIndicator updatedAt={jobs.dataUpdatedAt || undefined} isFetching={jobs.isFetching} onRefresh={() => jobs.refetch()} />
      </DataToolbar>

      <JobsTable
        jobs={jobs.data?.jobs}
        consumers={consumers.data}
        sort={sort}
        onSortChange={(s) => update({ sort: s?.id as JobSortKey | undefined, dir: s?.dir })}
        onOpen={openJob}
        activeId={search.job}
        isLoading={jobs.isLoading}
        isFetching={jobs.isPlaceholderData}
        error={jobs.error}
        onRetry={() => jobs.refetch()}
        skeletonRows={12}
        empty={
          active > 0 ? (
            <EmptyState title="Aucun envoi ne correspond" actions={<Button onClick={reset}>Réinitialiser les filtres</Button>}>
              {emptyBecauseBounced
                ? "Le worker n'attribue pas encore le statut « Rebond » : un échec SMTP est enregistré comme « Échec »."
                : "Élargissez la période ou retirez un filtre."}
            </EmptyState>
          ) : (
            <EmptyState title="Aucun envoi pour l'instant">
              Les envois apparaissent ici dès qu'un service appelle POST /v1/send.
            </EmptyState>
          )
        }
      />

      {jobs.data && jobs.data.total > 0 && (
        <Pagination
          page={page}
          size={size}
          total={jobs.data.total}
          unit="envois"
          onPageChange={(p) => update({ page: p > 1 ? p : undefined }, true)}
          onSizeChange={(s) => update({ size: s === DEFAULT_PAGE_SIZE ? undefined : s })}
        />
      )}

      <JobSheet jobId={search.job} onClose={() => void navigate({ search: (prev) => ({ ...prev, job: undefined }) })} />
    </>
  )
}
