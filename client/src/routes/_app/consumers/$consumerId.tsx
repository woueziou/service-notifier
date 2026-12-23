import * as React from "react"
import { createFileRoute, Link } from "@tanstack/react-router"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { MoreHorizontal } from "lucide-react"
import { ApiError, deleteConsumer, rotateKey, type Credentials, type Job, type JobSortKey, type JobStatus } from "@/lib/api"
import { ABUSE_MAX_BOUNCE_RATE, ABUSE_MIN_JOBS } from "@/lib/consumer-health"
import { formatDate, formatFullDateTime, formatNumber, formatPercent, humanizeError } from "@/lib/format"
import { day, dayRangeToIso, DEFAULT_PAGE_SIZE, int, oneOf, PAGE_SIZES, sortOf, str, uuid } from "@/lib/list-search"
import { WRITE_DENIED } from "@/lib/permissions"
import { auditQuery, consumerQuery, jobsQuery, qk, statsQuery } from "@/lib/queries"
import { curlBearer, curlStatus, hmacNode, sendResponse } from "@/lib/snippets"
import { useSession } from "@/components/app/session"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { ConfirmDialog } from "@/components/shared/confirm-dialog"
import { Secret } from "@/components/shared/secret"
import { Timestamp } from "@/components/shared/timestamp"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { Skeleton } from "@/components/ui/skeleton"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Tooltip } from "@/components/ui/tooltip"
import { CodeBlock } from "@/components/shared/code-block"
import { useConsumerActions } from "@/components/shared/consumer-actions"
import { Identifier } from "@/components/shared/copy-button"
import { DataToolbar, SearchInput } from "@/components/shared/data-toolbar"
import { DateRangePicker } from "@/components/shared/date-range-picker"
import { DetailItem, DetailList } from "@/components/shared/detail-list"
import { FilterSelect } from "@/components/shared/filters"
import { JobSheet } from "@/components/shared/job-detail"
import { JobsTable } from "@/components/shared/jobs-table"
import { Term } from "@/components/shared/markers"
import { Meter } from "@/components/shared/meter"
import { PageHeader, SectionHeader } from "@/components/shared/page-header"
import { Pagination } from "@/components/shared/pagination"
import { DetailSkeleton, EmptyState, ErrorState, NotFoundState } from "@/components/shared/states"
import { ConsumerStateBadge, HealthBadge, JOB_STATUSES, jobStatusMeta } from "@/components/shared/status-badge"

const TABS = ["jobs", "integration", "audit"] as const
type Tab = (typeof TABS)[number]

interface ConsumerSearch {
  tab?: Tab
  status?: JobStatus
  q?: string
  from?: string
  to?: string
  sort?: JobSortKey
  dir?: "asc" | "desc"
  page?: number
  size?: number
  job?: string
}

export const Route = createFileRoute("/_app/consumers/$consumerId")({
  validateSearch: (raw: Record<string, unknown>): ConsumerSearch => {
    const size = int(raw.size)
    return {
      tab: oneOf(raw.tab, TABS),
      status: oneOf(raw.status, JOB_STATUSES),
      q: str(raw.q),
      from: day(raw.from),
      to: day(raw.to),
      sort: oneOf(raw.sort, ["created_at", "status", "subject", "to"] as const),
      dir: oneOf(raw.dir, ["asc", "desc"] as const),
      page: int(raw.page, 2),
      size: size && (PAGE_SIZES as readonly number[]).includes(size) && size !== DEFAULT_PAGE_SIZE ? size : undefined,
      job: uuid(raw.job),
    }
  },
  component: ConsumerPage,
})

function ConsumerPage() {
  const { consumerId } = Route.useParams()
  const search = Route.useSearch()
  const navigate = Route.useNavigate()
  const { canWrite } = useSession()
  const actions = useConsumerActions()
  const validId = !!uuid(consumerId)
  const consumer = useQuery({ ...consumerQuery(consumerId), enabled: validId })
  const stats = useQuery(statsQuery)
  const tab: Tab = search.tab ?? "jobs"
  const qc = useQueryClient()
  const [asking, setAsking] = React.useState<"rotate" | "delete" | null>(null)
  const [issued, setIssued] = React.useState<Credentials | null>(null)

  const rotate = useMutation({
    mutationFn: () => rotateKey(consumerId),
    // Les secrets ne restent ni en cache ni après la fermeture du dialogue.
    gcTime: 0,
    onSuccess: (creds) => setIssued(creds),
    onError: (e) => toast.error("Régénération impossible", { description: humanizeError(e) }),
  })
  const remove = useMutation({
    mutationFn: () => deleteConsumer(consumerId),
    onSuccess: async () => {
      await navigate({ to: "/consumers" })
      qc.removeQueries({ queryKey: qk.consumer(consumerId) })
      await Promise.all([qc.invalidateQueries({ queryKey: qk.consumers }), qc.invalidateQueries({ queryKey: qk.stats })])
      toast.success("Service supprimé", { description: "Son historique d'envois est conservé." })
    },
    onError: (e) => toast.error("Suppression impossible", { description: humanizeError(e) }),
  })

  if (!validId) return <NotFoundState what="Service introuvable" />
  if (consumer.isLoading) return <DetailSkeleton />
  if (consumer.error instanceof ApiError && consumer.error.status === 404) return <NotFoundState what="Service introuvable" />
  if (consumer.error || !consumer.data) return <ErrorState size="page" error={consumer.error} onRetry={() => consumer.refetch()} />

  const c = consumer.data
  const s = stats.data?.consumers.find((x) => x.id === c.id)
  const evaluated = !!s && s.total_jobs >= ABUSE_MIN_JOBS

  return (
    <>
      <PageHeader
        title={c.name}
        badge={
          <>
            <ConsumerStateBadge consumer={c} />
            {!c.suspended && <HealthBadge stats={s} />}
          </>
        }
        actions={
          <>
            <Tooltip label={WRITE_DENIED} disabled={canWrite}>
              <Button
                variant={c.suspended ? "primary" : "danger-outline"}
                aria-disabled={!canWrite}
                onClick={() => canWrite && actions.ask(c)}
              >
                {c.suspended ? "Réactiver" : "Suspendre"}
              </Button>
            </Tooltip>
            <DropdownMenu>
              <Tooltip label="Autres actions">
                <DropdownMenuTrigger asChild>
                  <Button size="icon">
                    <MoreHorizontal aria-hidden />
                    <span className="sr-only">Autres actions</span>
                  </Button>
                </DropdownMenuTrigger>
              </Tooltip>
              <DropdownMenuContent>
                <DropdownMenuItem asChild>
                  <Link to="/jobs" search={{ consumer: c.id }}>
                    Voir dans la liste des envois
                  </Link>
                </DropdownMenuItem>
                <DropdownMenuItem disabled={!canWrite} onSelect={() => setAsking("rotate")}>
                  Régénérer la clé d'API
                </DropdownMenuItem>
                <DropdownMenuItem destructive disabled={!canWrite} onSelect={() => setAsking("delete")}>
                  Supprimer le service
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </>
        }
      />

      {c.suspended && (
        <div role="status" className="mb-8 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg bg-danger-soft px-4 py-3">
          <span className="font-bold text-danger">Envois refusés.</span>
          <span>
            {c.suspended_reason === "manual admin action"
              ? "Suspension manuelle par un administrateur"
              : c.suspended_reason
                ? "Suspension automatique : taux d'échec trop élevé"
                : "Ce service est suspendu"}
            {c.suspended_at ? `, le ${formatFullDateTime(c.suspended_at)}.` : "."}
          </span>
        </div>
      )}

      <DetailList columns={4}>
        <DetailItem label="Adresse d'expéditeur">
          <span className="break-all font-mono text-sm">{c.sender_email}</span>
        </DetailItem>
        <DetailItem label="Identifiant">
          <Identifier value={c.id} />
        </DetailItem>
        <DetailItem label="Créé le">{formatDate(c.created_at)}</DetailItem>
        <DetailItem label="Envois">
          {s ? <span className="font-mono">{formatNumber(s.total_jobs)}</span> : <Skeleton className="h-5 w-12" />}
        </DetailItem>
      </DetailList>

      <div className="mt-8 grid gap-x-16 gap-y-8 border-y border-border py-6 md:grid-cols-2">
        <div>
          <div className="flex items-baseline justify-between gap-4">
            <p className="text-muted-foreground">
              <Term definition="Envois en échec ou en rebond, divisés par le total des envois du service, sur tout l'historique. Champ bounce_rate.">
                Taux d'échec
              </Term>
            </p>
            <p className="font-mono text-xl">{s ? formatPercent(s.bounce_rate) : "–"}</p>
          </div>
          <Meter className="mt-3" label="Taux d'échec" value={s?.bounce_rate ?? 0} max={0.4} threshold={ABUSE_MAX_BOUNCE_RATE} />
          <p className="mt-3 text-sm text-muted-foreground">
            {evaluated
              ? `Le repère marque le seuil de suspension automatique (${formatPercent(ABUSE_MAX_BOUNCE_RATE, 0)}).`
              : `Non évalué avant ${ABUSE_MIN_JOBS} envois.`}
          </p>
        </div>
        <div>
          <div className="flex items-baseline justify-between gap-4">
            <p className="text-muted-foreground">
              <Term definition="Requêtes reçues sur les 60 dernières secondes (fenêtre glissante). Au-delà du plafond, l'API répond 429 avec Retry-After: 60.">
                Débit sur la dernière minute
              </Term>
            </p>
            <p className="font-mono text-xl">
              {s ? s.rate_limit_current : "–"}
              <span className="text-base text-muted-foreground"> / {s?.rate_limit_max ?? 60}</span>
            </p>
          </div>
          <Meter className="mt-3" label="Débit" value={s?.rate_limit_current ?? 0} max={s?.rate_limit_max ?? 60} />
          <p className="mt-3 text-sm text-muted-foreground">Plafond fixe, identique pour tous les services.</p>
        </div>
      </div>

      <Tabs
        className="mt-8"
        value={tab}
        onValueChange={(v) => void navigate({ search: { tab: v === "jobs" ? undefined : (v as Tab) }, replace: true })}
      >
        <TabsList>
          <TabsTrigger value="jobs">Envois</TabsTrigger>
          <TabsTrigger value="integration">Intégration</TabsTrigger>
          <TabsTrigger value="audit">
            Journal d'audit
          </TabsTrigger>
        </TabsList>

        <TabsContent value="jobs">
          <ConsumerJobs consumerId={c.id} />
        </TabsContent>

        <TabsContent value="integration">
          <div className="grid gap-x-10 gap-y-10 xl:grid-cols-2">
            <div className="min-w-0">
              <SectionHeader title="Avec la clé d'API" description="Le plus simple. La clé n'est pas réaffichée ici : elle a été remise à la création." />
              <div className="flex flex-col gap-4">
                <CodeBlock title="POST /v1/send" code={curlBearer()} />
                <CodeBlock title="Réponse" code={sendResponse} />
                <CodeBlock title="GET /v1/jobs/{id}" code={curlStatus()} />
              </div>
            </div>
            <div className="min-w-0">
              <SectionHeader title="Avec une signature HMAC" description="La clé ne circule pas ; chaque requête est signée et horodatée." />
              <CodeBlock title="Node.js" code={hmacNode(c.id)} />
            </div>
          </div>
        </TabsContent>

        <TabsContent value="audit">
          <AuditLog consumerId={c.id} />
        </TabsContent>
      </Tabs>

      {actions.dialog}
      <ConfirmDialog
        open={asking === "rotate"}
        onOpenChange={(o) => !o && setAsking(null)}
        title={`Régénérer la clé de ${c.name} ?`}
        description="La clé et le secret actuels cessent de fonctionner immédiatement. L'application devra être reconfigurée."
        confirmLabel="Régénérer"
        tone="danger"
        onConfirm={() => rotate.mutateAsync()}
      />
      <ConfirmDialog
        open={asking === "delete"}
        onOpenChange={(o) => !o && setAsking(null)}
        title={`Supprimer ${c.name} ?`}
        description="Le service ne pourra plus envoyer et son nom reste réservé. L'historique de ses envois est conservé. Cette action ne s'annule pas depuis la console."
        confirmLabel="Supprimer le service"
        tone="danger"
        onConfirm={() => remove.mutateAsync()}
      />
      <Dialog
        open={!!issued}
        onOpenChange={(o) => {
          if (o) return
          setIssued(null)
          rotate.reset()
        }}
      >
        {issued && (
          <DialogContent onInteractOutside={(e) => e.preventDefault()} onEscapeKeyDown={(e) => e.preventDefault()}>
            <DialogHeader>
              <DialogTitle>Nouveaux identifiants</DialogTitle>
              <DialogDescription>Copiez-les maintenant : ils ne seront plus affichés.</DialogDescription>
            </DialogHeader>
            <div className="flex min-w-0 flex-col gap-5">
              <Secret label="Clé d'API" hint="Authorization: Bearer" value={issued.api_key} />
              <Secret label="Secret HMAC" hint="Signature" value={issued.hmac_secret} />
            </div>
            <DialogFooter>
              <Button
                variant="primary"
                onClick={() => {
                  setIssued(null)
                  rotate.reset()
                }}
              >
                J'ai enregistré les identifiants
              </Button>
            </DialogFooter>
          </DialogContent>
        )}
      </Dialog>
    </>
  )
}

function ConsumerJobs({ consumerId }: { consumerId: string }) {
  const search = Route.useSearch()
  const navigate = Route.useNavigate()
  const size = search.size ?? DEFAULT_PAGE_SIZE
  const page = search.page ?? 1
  const range = dayRangeToIso(search.from, search.to)
  const jobs = useQuery(
    jobsQuery({
      consumer_id: consumerId,
      status: search.status,
      q: search.q,
      from: range.from,
      to: range.to,
      sort: search.sort,
      order: search.sort ? (search.dir ?? "desc") : undefined,
      limit: size,
      offset: (page - 1) * size,
    }),
  )
  const update = (patch: Partial<ConsumerSearch>) => void navigate({ search: (prev) => ({ ...prev, ...patch }), replace: true })
  const active = [search.q, search.status, search.from].filter(Boolean).length
  const reset = () => update({ q: undefined, status: undefined, from: undefined, to: undefined, page: undefined })
  const lastPage = jobs.data && !jobs.isPlaceholderData ? Math.max(1, Math.ceil(jobs.data.total / size)) : undefined
  React.useEffect(() => {
    if (lastPage && page > lastPage) update({ page: lastPage > 1 ? lastPage : undefined })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lastPage, page])
  const open = React.useCallback((job: Job) => void navigate({ search: (prev) => ({ ...prev, job: job.id }) }), [navigate])

  return (
    <>
      <DataToolbar
        search={<SearchInput value={search.q} onChange={(q) => update({ q, page: undefined })} placeholder="Destinataire, objet, identifiant" />}
        activeFilters={active}
        onReset={reset}
        filters={
          <>
          <FilterSelect
            label="Filtrer par statut"
            allLabel="Tous les statuts"
            value={search.status}
            onChange={(status) => update({ status, page: undefined })}
            options={JOB_STATUSES.map((st) => ({ value: st, label: jobStatusMeta[st].label }))}
          />
          <DateRangePicker value={{ from: search.from, to: search.to }} onChange={(r) => update({ from: r.from, to: r.to, page: undefined })} />
          </>
        }
      />
      <JobsTable
        jobs={jobs.data?.jobs}
        consumers={undefined}
        showConsumer={false}
        sort={sortOf(search)}
        onSortChange={(s) => update({ sort: s?.id as JobSortKey | undefined, dir: s?.dir, page: undefined })}
        onOpen={open}
        activeId={search.job}
        isLoading={jobs.isLoading}
        isFetching={jobs.isPlaceholderData}
        error={jobs.error}
        onRetry={() => jobs.refetch()}
        empty={
          active > 0 ? (
            <EmptyState title="Aucun envoi ne correspond" actions={<Button onClick={reset}>Réinitialiser les filtres</Button>} />
          ) : (
            <EmptyState title="Ce service n'a encore rien envoyé">
              Son premier appel à POST /v1/send apparaîtra ici. L'onglet Intégration donne un exemple prêt à copier.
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
          onPageChange={(p) => update({ page: p > 1 ? p : undefined })}
          onSizeChange={(sz) => update({ size: sz === DEFAULT_PAGE_SIZE ? undefined : sz, page: undefined })}
        />
      )}
      <JobSheet jobId={search.job} onClose={() => void navigate({ search: (prev) => ({ ...prev, job: undefined }) })} />
    </>
  )
}

const AUDIT_PAGE = 25

function AuditLog({ consumerId }: { consumerId: string }) {
  const [page, setPage] = React.useState(1)
  const [size, setSize] = React.useState(AUDIT_PAGE)
  const audit = useQuery(auditQuery({ consumer_id: consumerId, limit: size, offset: (page - 1) * size }))

  if (audit.error && !audit.data) return <ErrorState error={audit.error} onRetry={() => audit.refetch()} />
  if (audit.data && audit.data.total === 0)
    return (
      <EmptyState title="Aucun appel enregistré">Les appels de ce service à /v1 apparaîtront ici.</EmptyState>
    )

  return (
    <>
      <SectionHeader title="Appels à l'API" description="Les requêtes acceptées sur /v1, telles qu'enregistrées par le serveur." />
      <div className="overflow-x-auto">
        <Table className="min-w-[36rem]">
          <TableHeader>
            <TableRow>
              <TableHead>Date</TableHead>
              <TableHead>Requête</TableHead>
              <TableHead>Réponse</TableHead>
              <TableHead>Adresse IP</TableHead>
              <TableHead>Envoi</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {audit.isLoading &&
              Array.from({ length: 6 }, (_, i) => (
                <TableRow key={i}>
                  <TableCell colSpan={5}>
                    <Skeleton className="h-4 w-full" />
                  </TableCell>
                </TableRow>
              ))}
            {audit.data?.logs.map((a) => (
              <TableRow key={a.id}>
                <TableCell>
                  <Timestamp value={a.created_at} />
                </TableCell>
                <TableCell className="font-mono text-sm">
                  {a.method} {a.endpoint}
                </TableCell>
                <TableCell className="font-mono text-sm">{a.status_code}</TableCell>
                <TableCell className="font-mono text-sm">{a.ip}</TableCell>
                <TableCell className="font-mono text-sm">
                  {a.job_id ? (
                    <Link to="/jobs/$jobId" params={{ jobId: a.job_id }} className="link">
                      {a.job_id.slice(0, 8)}
                    </Link>
                  ) : (
                    "–"
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      {audit.data && (
        <Pagination
          page={page}
          size={size}
          total={audit.data.total}
          unit="appels"
          onPageChange={setPage}
          onSizeChange={(s) => (setSize(s), setPage(1))}
        />
      )}
    </>
  )
}
