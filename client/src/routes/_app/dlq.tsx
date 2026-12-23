import * as React from "react"
import { createFileRoute, Link } from "@tanstack/react-router"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import type { ColumnDef } from "@tanstack/react-table"
import { RotateCcw } from "lucide-react"
import { toast } from "sonner"
import { parseRecipients, replayDLQ, replayManyDLQ, type DLQEntry } from "@/lib/api"
import { formatFullDateTime, humanizeError } from "@/lib/format"
import { byText, day, dayRangeToIso, DEFAULT_PAGE_SIZE, parseListSearch, str, useClientList, uuid, type ListSearch } from "@/lib/list-search"
import { WRITE_DENIED } from "@/lib/permissions"
import { consumersQuery, dlqQuery, qk } from "@/lib/queries"
import { useSession } from "@/components/app/session"
import { Button } from "@/components/ui/button"
import { DropdownMenuItem, DropdownMenuSeparator } from "@/components/ui/dropdown-menu"
import { Sheet, SheetBody, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { Tooltip } from "@/components/ui/tooltip"
import { ConfirmDialog } from "@/components/shared/confirm-dialog"
import { CopyButton } from "@/components/shared/copy-button"
import { DataTable, RowOpenButton } from "@/components/shared/data-table"
import { DataToolbar, SearchInput } from "@/components/shared/data-toolbar"
import { DateRangePicker } from "@/components/shared/date-range-picker"
import { ConsumerFilter } from "@/components/shared/filters"
import { PageHeader } from "@/components/shared/page-header"
import { Pagination } from "@/components/shared/pagination"
import { RefreshIndicator } from "@/components/shared/refresh-indicator"
import { RowMenu } from "@/components/shared/row-menu"
import { EmptyState } from "@/components/shared/states"
import { Timestamp } from "@/components/shared/timestamp"
import { Truncate } from "@/components/shared/truncate"

const SORT_KEYS = ["failed_at", "subject", "to", "error"] as const

interface DlqSearch extends ListSearch {
  consumer?: string
  from?: string
  to?: string
  /** Message ouvert dans le panneau latéral. */
  entry?: string
}

export const Route = createFileRoute("/_app/dlq")({
  validateSearch: (raw: Record<string, unknown>): DlqSearch => ({
    ...parseListSearch(raw, SORT_KEYS),
    consumer: uuid(raw.consumer),
    from: day(raw.from),
    to: day(raw.to),
    entry: str(raw.entry),
  }),
  component: DlqPage,
})

/** L'identifiant d'un flux Redis commence par l'horodatage en millisecondes. */
const failedAt = (e: DLQEntry) => e.fields.failed_at ?? new Date(Number(e.id.split("-")[0])).toISOString()
const firstRecipient = (e: DLQEntry) => parseRecipients(e.fields.to ?? "")[0] ?? "–"

function DlqPage() {
  const search = Route.useSearch()
  const navigate = Route.useNavigate()
  const qc = useQueryClient()
  const { canWrite } = useSession()
  const dlq = useQuery(dlqQuery)
  const consumers = useQuery(consumersQuery)
  const [selected, setSelected] = React.useState<string[]>([])
  const [confirm, setConfirm] = React.useState<string[] | null>(null)
  const lastConfirm = React.useRef<string[]>([])
  if (confirm) lastConfirm.current = confirm

  const range = dayRangeToIso(search.from, search.to)
  const consumerFilter = React.useMemo(
    () => (search.consumer ? (e: DLQEntry) => e.fields.consumer_id === search.consumer : undefined),
    [search.consumer],
  )
  const dateFilter = React.useMemo(
    () =>
      range.from || range.to
        ? (e: DLQEntry) => (!range.from || failedAt(e) >= range.from) && (!range.to || failedAt(e) < range.to)
        : undefined,
    [range.from, range.to],
  )
  const entries = dlq.data?.entries
  const list = useClientList(entries, {
    search,
    text: (e) => `${e.id} ${e.fields.job_id} ${e.fields.to} ${e.fields.subject} ${e.fields.last_error}`,
    filters: [consumerFilter, dateFilter],
    defaultSort: { id: "failed_at", dir: "desc" },
    sorters: {
      failed_at: byText(failedAt),
      subject: byText((e) => e.fields.subject ?? ""),
      to: byText(firstRecipient),
      error: byText((e) => e.fields.last_error ?? ""),
    },
  })

  // Une entrée rejouée ailleurs disparaît : on la retire de la sélection.
  React.useEffect(() => {
    if (!entries) return
    const ids = new Set(entries.map((e) => e.id))
    setSelected((s) => (s.every((id) => ids.has(id)) ? s : s.filter((id) => ids.has(id))))
  }, [entries])

  const update = (patch: Partial<DlqSearch>, keepPage = false) =>
    void navigate({ search: (prev) => ({ ...prev, ...patch, ...(keepPage ? {} : { page: undefined }) }), replace: true })
  const open = React.useCallback((e: DLQEntry) => void navigate({ search: (prev) => ({ ...prev, entry: e.id }) }), [navigate])
  const close = () => void navigate({ search: (prev) => ({ ...prev, entry: undefined }) })
  const active = [search.q, search.consumer, search.from].filter(Boolean).length
  const reset = () => void navigate({ search: (prev) => ({ size: prev.size, sort: prev.sort, dir: prev.dir }), replace: true })

  const replay = async (ids: string[]) => {
    let results: Array<{ ok: boolean; reason?: unknown }> = []
    try {
      if (ids.length === 1) {
        await replayDLQ(ids[0])
        results = [{ ok: true }]
      } else {
        // 200 messages au plus par appel.
        for (let i = 0; i < ids.length; i += 200) {
          const res = await replayManyDLQ(ids.slice(i, i + 200))
          results.push(...res.results.map((r) => ({ ok: r.ok, reason: r.error && new Error(r.error) })))
        }
      }
    } catch (error) {
      results.push({ ok: false, reason: error })
    }
    const ok = results.filter((r) => r.ok).length
    const failed = results.find((r) => !r.ok)
    await Promise.all([qc.invalidateQueries({ queryKey: qk.dlq }), qc.invalidateQueries({ queryKey: qk.jobs })])
    setSelected((s) => s.filter((id) => !ids.includes(id)))
    if (ids.includes(search.entry ?? "")) close()
    if (ok > 0)
      toast.success(ok > 1 ? `${ok} messages remis en file` : "Message remis en file", {
        description: "Le worker va les reprendre.",
      })
    if (failed) {
      toast.error(`${ids.length - ok} message(s) non rejoué(s)`, { description: humanizeError(failed.reason) })
      if (ok === 0) throw failed.reason
    }
  }

  const names = React.useMemo(() => new Map(consumers.data?.map((c) => [c.id, c.name])), [consumers.data])
  const entry = entries?.find((e) => e.id === search.entry)

  const columns = React.useMemo<ColumnDef<DLQEntry>[]>(
    () => [
      {
        id: "subject",
        header: "Objet",
        enableSorting: true,
        meta: { className: "max-w-0 w-[28%]", skeleton: "w-52" },
        cell: ({ row }) => (
          <RowOpenButton onClick={() => open(row.original)} className="block w-full truncate">
            {row.original.fields.subject || "Sans objet"}
          </RowOpenButton>
        ),
      },
      {
        id: "to",
        header: "Destinataire",
        enableSorting: true,
        meta: { className: "hidden max-w-0 w-[20%] lg:table-cell", skeleton: "w-40" },
        cell: ({ row }) => <Truncate>{firstRecipient(row.original)}</Truncate>,
      },
      {
        id: "error",
        header: "Dernière erreur",
        enableSorting: true,
        meta: { className: "max-w-0 w-[30%]", skeleton: "w-56" },
        cell: ({ row }) => <Truncate mono className="text-danger">{row.original.fields.last_error || "–"}</Truncate>,
      },
      {
        id: "retries",
        header: "Tentatives",
        meta: { align: "right", className: "hidden w-24 xl:table-cell", skeleton: "w-8" },
        cell: ({ row }) => (
          <span className="font-mono text-sm">
            {Number(row.original.fields.retry_count ?? 0) + 1}
          </span>
        ),
      },
      {
        id: "failed_at",
        header: "Abandonné",
        enableSorting: true,
        meta: { align: "right", firstDir: "desc", className: "w-32", skeleton: "w-20" },
        cell: ({ row }) => <Timestamp value={failedAt(row.original)} />,
      },
      {
        id: "actions",
        header: () => <span className="sr-only">Actions</span>,
        meta: { className: "w-10" },
        cell: ({ row }) => {
          const e = row.original
          return (
            <RowMenu label={e.fields.subject || e.id}>
              <DropdownMenuItem onSelect={() => open(e)}>Aperçu</DropdownMenuItem>
              <DropdownMenuItem disabled={!canWrite} onSelect={() => setConfirm([e.id])}>
                Rejouer
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              {e.fields.job_id && (
                <DropdownMenuItem asChild>
                  <Link to="/jobs/$jobId" params={{ jobId: e.fields.job_id }}>
                    Ouvrir l'envoi d'origine
                  </Link>
                </DropdownMenuItem>
              )}
              <DropdownMenuItem
                onSelect={() => {
                  void navigator.clipboard?.writeText(e.id)
                  toast.success("Identifiant copié")
                }}
              >
                Copier l'identifiant du message
              </DropdownMenuItem>
            </RowMenu>
          )
        },
      },
    ],
    [canWrite, open],
  )

  const toConfirm = confirm ?? lastConfirm.current
  const capped = (dlq.data?.total ?? 0) > (entries?.length ?? 0)

  return (
    <>
      <PageHeader
        title="File d'échecs"
        description="Les messages abandonnés après la dernière tentative. Rejouer un message le remet en file et le retire d'ici."
      />

      <DataToolbar
        search={<SearchInput value={search.q} onChange={(q) => update({ q })} placeholder="Objet, destinataire, erreur" />}
        activeFilters={active}
        onReset={reset}
        filters={
          <>
            <ConsumerFilter consumers={consumers.data} value={search.consumer} onChange={(consumer) => update({ consumer })} />
            <DateRangePicker value={{ from: search.from, to: search.to }} onChange={(r) => update({ from: r.from, to: r.to })} />
          </>
        }
      >
        <RefreshIndicator updatedAt={dlq.dataUpdatedAt || undefined} isFetching={dlq.isFetching} onRefresh={() => dlq.refetch()} every={10} />
      </DataToolbar>

      {/* Barre de sélection : remplace la ligne d'information tant qu'au moins un message est coché. */}
      {selected.length > 0 && (
        <div role="region" aria-label="Sélection" className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg bg-muted px-4 py-2">
          <p aria-live="polite">
            <span className="font-mono font-bold">{selected.length}</span> {selected.length > 1 ? "messages sélectionnés" : "message sélectionné"}
          </p>
          <div className="flex flex-wrap items-center gap-2 sm:ml-auto">
            <Button variant="ghost" size="sm" onClick={() => setSelected([])}>
              Tout désélectionner
            </Button>
            {list.total > selected.length && (
              <Button variant="ghost" size="sm" onClick={() => setSelected(list.all.map((e) => e.id))}>
                Sélectionner les {list.total}
              </Button>
            )}
            <Tooltip label={WRITE_DENIED} disabled={canWrite}>
              <Button variant="primary" size="sm" aria-disabled={!canWrite} onClick={() => canWrite && setConfirm(selected)}>
                <RotateCcw aria-hidden />
                Rejouer la sélection
              </Button>
            </Tooltip>
          </div>
        </div>
      )}

      <DataTable
        caption="Messages de la file d'échecs"
        columns={columns}
        data={dlq.isLoading ? undefined : list.rows}
        getRowId={(e) => e.id}
        sort={list.sort}
        onSortChange={(s) => update({ sort: s?.id, dir: s?.dir })}
        selection={{ value: selected, onChange: setSelected, rowLabel: (e) => e.fields.subject || e.id }}
        onRowOpen={open}
        activeRowId={search.entry}
        isLoading={dlq.isLoading}
        error={dlq.error}
        onRetry={() => dlq.refetch()}
        empty={
          active > 0 ? (
            <EmptyState title="Aucun message ne correspond" actions={<Button onClick={reset}>Réinitialiser les filtres</Button>}>
              Élargissez la période ou retirez un filtre.
            </EmptyState>
          ) : (
            <EmptyState title="La file d'échecs est vide">
              Tous les envois ont abouti ou sont encore en cours de traitement. Un message arrive ici quand le worker a épuisé ses tentatives.
            </EmptyState>
          )
        }
        mobileRow={(e) => (
          <>
            <div className="flex items-start justify-between gap-3">
              <RowOpenButton onClick={() => open(e)} className="line-clamp-2">
                {e.fields.subject || "Sans objet"}
              </RowOpenButton>
              <Timestamp value={failedAt(e)} />
            </div>
            <p className="mt-1 truncate text-muted-foreground">{firstRecipient(e)}</p>
            <p className="mt-1 truncate font-mono text-sm text-danger">{e.fields.last_error}</p>
          </>
        )}
      />

      {list.total > 0 && !dlq.isLoading && (
        <Pagination
          page={list.page}
          size={list.size}
          total={list.total}
          unit={capped ? `messages chargés sur ${dlq.data?.total}` : "messages"}
          onPageChange={(p) => update({ page: p > 1 ? p : undefined }, true)}
          onSizeChange={(s) => update({ size: s === DEFAULT_PAGE_SIZE ? undefined : s })}
        />
      )}

      <EntrySheet
        entry={entry}
        open={!!search.entry}
        consumerName={entry ? names.get(entry.fields.consumer_id) : undefined}
        canWrite={canWrite}
        onClose={close}
        onReplay={(id) => setConfirm([id])}
      />

      <ConfirmDialog
        open={!!confirm}
        onOpenChange={(o) => !o && setConfirm(null)}
        title={toConfirm.length > 1 ? `Rejouer ${toConfirm.length} messages ?` : "Rejouer ce message ?"}
        description={
          toConfirm.length > 1
            ? "Chaque message est remis dans la file d'envoi puis retiré de la file d'échecs. Si la cause n'est pas corrigée (adresse inexistante, serveur SMTP injoignable), ils y reviendront."
            : "Le message est remis dans la file d'envoi puis retiré de la file d'échecs. Si la cause n'est pas corrigée, il y reviendra."
        }
        confirmLabel={toConfirm.length > 1 ? `Rejouer ${toConfirm.length} messages` : "Rejouer"}
        onConfirm={() => replay(toConfirm)}
      />
    </>
  )
}

/** Aperçu latéral d'un message : champs lisibles d'abord, champs bruts ensuite. */
function EntrySheet({
  entry,
  open,
  consumerName,
  canWrite,
  onClose,
  onReplay,
}: {
  entry: DLQEntry | undefined
  open: boolean
  consumerName: string | undefined
  canWrite: boolean
  onClose: () => void
  onReplay: (id: string) => void
}) {
  const [shown, setShown] = React.useState(entry)
  React.useEffect(() => {
    if (entry) setShown(entry)
  }, [entry])
  const e = entry ?? shown
  const hidden = new Set(["body"])
  return (
    <Sheet open={open} onOpenChange={(o) => !o && onClose()}>
      <SheetContent>
        <SheetHeader>
          <SheetTitle className="break-words">{e?.fields.subject || (e ? "Sans objet" : "Message introuvable")}</SheetTitle>
          <SheetDescription>
            {e ? `Abandonné le ${formatFullDateTime(failedAt(e))}` : "Il a peut-être déjà été rejoué."}
          </SheetDescription>
        </SheetHeader>
        {e && (
          <SheetBody className="flex flex-col gap-8">
            <div className="rounded-lg bg-danger-soft p-4">
              <p className="font-bold text-danger">Dernière erreur</p>
              <p className="mt-1 break-words font-mono text-sm">{e.fields.last_error || "Non renseignée"}</p>
            </div>
            <dl className="grid gap-x-8 gap-y-5 sm:grid-cols-2">
              <div className="min-w-0">
                <dt className="text-sm text-muted-foreground">Destinataire</dt>
                <dd className="mt-1 break-all text-md">{parseRecipients(e.fields.to ?? "").join(", ") || "–"}</dd>
              </div>
              <div className="min-w-0">
                <dt className="text-sm text-muted-foreground">Service</dt>
                <dd className="mt-1 text-md">
                  {e.fields.consumer_id ? (
                    <Link to="/consumers/$consumerId" params={{ consumerId: e.fields.consumer_id }} className="link">
                      {consumerName ?? e.fields.consumer_id.slice(0, 8)}
                    </Link>
                  ) : (
                    "–"
                  )}
                </dd>
              </div>
              <div>
                <dt className="text-sm text-muted-foreground">Tentatives</dt>
                <dd className="mt-1 font-mono text-md">
                  {Number(e.fields.retry_count ?? 0) + 1}
                  <span className="font-sans text-base text-muted-foreground"> dont {e.fields.retry_count ?? 0} nouvelles</span>
                </dd>
              </div>
              <div>
                <dt className="text-sm text-muted-foreground">Expéditeur</dt>
                <dd className="mt-1 break-all font-mono text-sm">{e.fields.sender_email || "–"}</dd>
              </div>
            </dl>
            <div>
              <div className="mb-2 flex items-center justify-between">
                <p className="text-sm text-muted-foreground">Champs bruts du flux Redis</p>
                <CopyButton value={JSON.stringify({ id: e.id, fields: e.fields }, null, 2)} label="Copier en JSON" />
              </div>
              <dl className="divide-y divide-border rounded-lg border border-border font-mono text-sm">
                <div className="grid grid-cols-[8.5rem_1fr] gap-3 px-3 py-2">
                  <dt className="text-muted-foreground">id</dt>
                  <dd className="break-all">{e.id}</dd>
                </div>
                {Object.entries(e.fields)
                  .filter(([k]) => !hidden.has(k))
                  .map(([k, v]) => (
                    <div key={k} className="grid grid-cols-[8.5rem_1fr] gap-3 px-3 py-2">
                      <dt className="text-muted-foreground">{k}</dt>
                      <dd className="break-all">{v || "–"}</dd>
                    </div>
                  ))}
              </dl>
            </div>
          </SheetBody>
        )}
        {e && (
          <SheetFooter>
            {e.fields.job_id && (
              <Button asChild>
                <Link to="/jobs/$jobId" params={{ jobId: e.fields.job_id }}>
                  Ouvrir l'envoi d'origine
                </Link>
              </Button>
            )}
            <Tooltip label={WRITE_DENIED} disabled={canWrite}>
              <Button variant="primary" aria-disabled={!canWrite} onClick={() => canWrite && onReplay(e.id)}>
                <RotateCcw aria-hidden />
                Rejouer
              </Button>
            </Tooltip>
          </SheetFooter>
        )}
      </SheetContent>
    </Sheet>
  )
}
