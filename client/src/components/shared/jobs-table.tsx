import * as React from "react"
import { Link } from "@tanstack/react-router"
import type { ColumnDef } from "@tanstack/react-table"
import { toast } from "sonner"
import { parseRecipients, type Consumer, type Job } from "@/lib/api"
import type { Sort } from "@/lib/list-search"
import { DropdownMenuItem, DropdownMenuSeparator } from "@/components/ui/dropdown-menu"
import { DataTable, RowOpenButton } from "@/components/shared/data-table"
import { RowMenu } from "@/components/shared/row-menu"
import { JobStatusBadge } from "@/components/shared/status-badge"
import { Timestamp } from "@/components/shared/timestamp"
import { Truncate } from "@/components/shared/truncate"

function Recipients({ to }: { to: string }) {
  const list = parseRecipients(to)
  return (
    <span className="flex min-w-0 items-center gap-1.5">
      <Truncate>{list[0] ?? "–"}</Truncate>
      {list.length > 1 && <span className="shrink-0 font-mono text-sm text-muted-foreground">+{list.length - 1}</span>}
    </span>
  )
}

/** Tableau des envois : même colonnes et mêmes actions partout où des envois sont listés. */
export function JobsTable({
  jobs,
  consumers,
  showConsumer = true,
  sort,
  onSortChange,
  onOpen,
  activeId,
  isLoading,
  isFetching,
  error,
  onRetry,
  empty,
  skeletonRows,
}: {
  jobs: Job[] | undefined
  consumers: Consumer[] | undefined
  showConsumer?: boolean
  sort?: Sort
  onSortChange?: (s: Sort | undefined) => void
  onOpen: (job: Job) => void
  activeId?: string
  isLoading?: boolean
  isFetching?: boolean
  error?: unknown
  onRetry?: () => void
  empty: React.ReactNode
  skeletonRows?: number
}) {
  const names = React.useMemo(() => new Map(consumers?.map((c) => [c.id, c.name])), [consumers])

  const columns = React.useMemo<ColumnDef<Job>[]>(() => {
    const cols: ColumnDef<Job>[] = [
      {
        id: "status",
        header: "Statut",
        enableSorting: true,
        meta: { className: "w-32", skeleton: "w-16" },
        cell: ({ row }) => <JobStatusBadge status={row.original.status} />,
      },
      {
        id: "subject",
        header: "Objet",
        enableSorting: true,
        meta: { className: "max-w-0 w-[34%]", skeleton: "w-56" },
        cell: ({ row }) => (
          <RowOpenButton onClick={() => onOpen(row.original)} className="block w-full truncate">
            {row.original.subject || "Sans objet"}
          </RowOpenButton>
        ),
      },
      {
        id: "to",
        header: "Destinataire",
        enableSorting: true,
        meta: { className: "max-w-0 w-[24%]", skeleton: "w-40" },
        cell: ({ row }) => <Recipients to={row.original.to} />,
      },
    ]
    if (showConsumer)
      cols.push({
        id: "consumer",
        header: "Service",
        meta: { className: "hidden max-w-0 w-[16%] lg:table-cell", skeleton: "w-28" },
        cell: ({ row }) => consumers && !names.has(row.original.consumer_id) ? (
          <span className="text-subtle">Service supprimé</span>
        ) : (
          <Link
            to="/consumers/$consumerId"
            params={{ consumerId: row.original.consumer_id }}
            className="block truncate text-muted-foreground underline decoration-transparent underline-offset-[3px] transition-colors hover:text-foreground hover:decoration-foreground/40"
          >
            {names.get(row.original.consumer_id) ?? row.original.consumer_id.slice(0, 8)}
          </Link>
        ),
      })
    cols.push(
      {
        id: "error",
        header: "Erreur",
        meta: { className: "hidden max-w-0 w-[18%] 2xl:table-cell", skeleton: "w-10" },
        cell: ({ row }) =>
          row.original.error ? <Truncate mono className="text-danger">{row.original.error}</Truncate> : <span className="text-subtle">–</span>,
      },
      {
        id: "created_at",
        header: "Créé",
        enableSorting: true,
        meta: { align: "right", firstDir: "desc", className: "w-36", skeleton: "w-20" },
        cell: ({ row }) => <Timestamp value={row.original.created_at} />,
      },
      {
        id: "actions",
        header: () => <span className="sr-only">Actions</span>,
        meta: { className: "w-10" },
        cell: ({ row }) => {
          const job = row.original
          return (
            <RowMenu label={job.subject || job.id}>
              <DropdownMenuItem onSelect={() => onOpen(job)}>Aperçu</DropdownMenuItem>
              <DropdownMenuItem asChild>
                <Link to="/jobs/$jobId" params={{ jobId: job.id }}>
                  Ouvrir la page
                </Link>
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                onSelect={() => {
                  void navigator.clipboard?.writeText(job.id)
                  toast.success("Identifiant copié")
                }}
              >
                Copier l'identifiant
              </DropdownMenuItem>
              {showConsumer && (
                <DropdownMenuItem asChild>
                  <Link to="/jobs" search={{ consumer: job.consumer_id }}>
                    Envois de ce service
                  </Link>
                </DropdownMenuItem>
              )}
            </RowMenu>
          )
        },
      },
    )
    return cols
  }, [consumers, names, onOpen, showConsumer])

  return (
    <DataTable
      caption="Liste des envois"
      columns={columns}
      data={jobs}
      getRowId={(j) => j.id}
      sort={sort}
      onSortChange={onSortChange}
      onRowOpen={onOpen}
      activeRowId={activeId}
      isLoading={isLoading}
      isFetching={isFetching}
      error={error}
      onRetry={onRetry}
      empty={empty}
      skeletonRows={skeletonRows}
      mobileRow={(job) => (
        <>
          <div className="flex items-start justify-between gap-3">
            <RowOpenButton onClick={() => onOpen(job)} className="line-clamp-2">
              {job.subject || "Sans objet"}
            </RowOpenButton>
            <JobStatusBadge status={job.status} />
          </div>
          <div className="mt-1.5 flex items-center justify-between gap-3 text-muted-foreground">
            <span className="min-w-0 truncate">
              {parseRecipients(job.to)[0]}
              {showConsumer && names.get(job.consumer_id) ? ` · ${names.get(job.consumer_id)}` : ""}
            </span>
            <Timestamp value={job.created_at} />
          </div>
        </>
      )}
    />
  )
}
