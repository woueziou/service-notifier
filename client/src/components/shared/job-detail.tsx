import * as React from "react"
import { Link } from "@tanstack/react-router"
import { useQuery } from "@tanstack/react-query"
import { parseRecipients, type Job } from "@/lib/api"
import { consumersQuery, jobQuery } from "@/lib/queries"
import { formatFullDateTime, formatRelative } from "@/lib/format"
import { Button } from "@/components/ui/button"
import { Sheet, SheetBody, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { Skeleton } from "@/components/ui/skeleton"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { CopyButton, Identifier } from "@/components/shared/copy-button"
import { DetailItem, DetailList } from "@/components/shared/detail-list"
import { ErrorState } from "@/components/shared/states"
import { JobStatusBadge } from "@/components/shared/status-badge"
import { cn } from "@/lib/utils"

function duration(from: string, to: string) {
  const ms = new Date(to).getTime() - new Date(from).getTime()
  if (ms < 1000) return `${ms} ms`
  if (ms < 60_000) return `${(ms / 1000).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} s`
  return `${Math.round(ms / 60_000)} min`
}

/** Trajet du message : accepté, puis livré, en échec ou encore en file. */
function Journey({ job }: { job: Job }) {
  const end =
    job.status === "delivered"
      ? { label: "Remis au serveur SMTP", at: job.delivered_at ?? job.updated_at, tone: "bg-success-fill" }
      : job.status === "pending"
        ? { label: "En file, pas encore traité", at: undefined, tone: "bg-neutral-fill" }
        : { label: job.status === "bounced" ? "Rebond" : "Échec définitif", at: job.updated_at, tone: "bg-danger-fill" }
  const steps = [
    { label: "Accepté par l'API", at: job.created_at as string | undefined, tone: "bg-foreground" },
    end,
  ]
  return (
    <ol className="flex flex-col">
      {steps.map((s, i) => (
        <li key={s.label} className="relative flex gap-4 pb-5 last:pb-0">
          {i < steps.length - 1 && <span aria-hidden className="absolute left-[4px] top-3 h-full w-px bg-border-strong" />}
          <span aria-hidden className={cn("relative mt-[7px] size-[9px] shrink-0 rounded-full", s.tone, !s.at && "animate-pulse")} />
          <div className="min-w-0">
            <p className="font-bold">{s.label}</p>
            <p className="text-sm text-muted-foreground">
              {s.at ? (
                <>
                  {formatFullDateTime(s.at)}
                  {i > 0 && <span className="font-mono"> · +{duration(job.created_at, s.at)}</span>}
                </>
              ) : (
                `Créé ${formatRelative(job.created_at)}`
              )}
            </p>
          </div>
        </li>
      ))}
    </ol>
  )
}

const PREVIEW_CSP = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:">`

function BodyView({ body }: { body: string }) {
  return (
    <Tabs defaultValue="preview">
      <div className="flex items-end justify-between gap-2">
        <TabsList className="flex-1">
          <TabsTrigger value="preview">Aperçu</TabsTrigger>
          <TabsTrigger value="source">Source HTML</TabsTrigger>
        </TabsList>
      </div>
      <TabsContent value="preview" className="pt-4">
        {/* Le bac à sable bloque les scripts ; la CSP bloque images distantes et traceurs. */}
        <iframe
          title="Aperçu du message"
          sandbox=""
          srcDoc={PREVIEW_CSP + body}
          className="h-72 w-full rounded-lg border border-border bg-white"
        />
      </TabsContent>
      <TabsContent value="source" className="pt-4">
        <div className="relative">
          <CopyButton value={body} label="Copier la source" className="absolute right-2 top-2" />
          <pre tabIndex={0} className="max-h-72 overflow-auto rounded-lg border border-border bg-surface p-4 pr-12 font-mono text-sm leading-relaxed">
            {body}
          </pre>
        </div>
      </TabsContent>
    </Tabs>
  )
}

/** Contenu d'un envoi : identique dans la page de détail et dans le panneau latéral. */
export function JobDetail({ job, compact }: { job: Job; compact?: boolean }) {
  const { data: consumers } = useQuery(consumersQuery)
  const consumer = consumers?.find((c) => c.id === job.consumer_id)
  const recipients = parseRecipients(job.to)
  return (
    <div className="flex flex-col gap-8">
      {job.error && (
        <div role="status" className="rounded-lg bg-danger-soft p-4">
          <p className="font-bold text-danger">Dernière erreur</p>
          <p className="mt-1 break-words font-mono text-sm text-foreground">{job.error}</p>
        </div>
      )}
      <div className={cn("grid gap-8", !compact && "lg:grid-cols-[1fr_20rem]")}>
        <DetailList>
          <DetailItem label={recipients.length > 1 ? `Destinataires (${recipients.length})` : "Destinataire"}>
            <ul>
              {recipients.map((r) => (
                <li key={r} className="break-all">
                  {r}
                </li>
              ))}
            </ul>
          </DetailItem>
          <DetailItem label="Service">
            {consumer ? (
              <Link to="/consumers/$consumerId" params={{ consumerId: consumer.id }} className="link">
                {consumer.name}
              </Link>
            ) : consumers ? (
              <span className="text-subtle">Service supprimé</span>
            ) : (
              <Identifier value={job.consumer_id} />
            )}
            {consumer && <p className="font-mono text-sm text-muted-foreground">{consumer.sender_email}</p>}
          </DetailItem>
          <DetailItem label="Identifiant" className="sm:col-span-2">
            <Identifier value={job.id} short={false} />
          </DetailItem>
        </DetailList>
        <div>
          <p className="mb-3 text-sm text-muted-foreground">Trajet</p>
          <Journey job={job} />
        </div>
      </div>
      {job.body ? <BodyView body={job.body} /> : null}
    </div>
  )
}

/** Aperçu latéral d'un envoi. Le même patron sert à toutes les listes d'envois. */
export function JobSheet({ jobId, onClose }: { jobId: string | undefined; onClose: () => void }) {
  // On garde le dernier identifiant pendant l'animation de fermeture.
  const [shown, setShown] = React.useState(jobId)
  React.useEffect(() => {
    if (jobId) setShown(jobId)
  }, [jobId])
  const { data: job, error, refetch } = useQuery({ ...jobQuery(shown ?? ""), enabled: !!shown })

  return (
    <Sheet open={!!jobId} onOpenChange={(o) => !o && onClose()}>
      <SheetContent>
        <SheetHeader>
          <div className="flex min-h-6 items-center gap-3">{job ? <JobStatusBadge status={job.status} /> : <Skeleton className="h-6 w-20 rounded-full" />}</div>
          <SheetTitle className="break-words">{job ? job.subject || "Sans objet" : error ? "Envoi indisponible" : <Skeleton className="h-6 w-3/4" />}</SheetTitle>
          <SheetDescription className="sr-only">Aperçu de l'envoi</SheetDescription>
        </SheetHeader>
        <SheetBody>
          {error ? (
            <ErrorState error={error} onRetry={() => refetch()} />
          ) : job ? (
            <JobDetail job={job} compact />
          ) : (
            <div className="flex flex-col gap-4" aria-busy>
              <Skeleton className="h-5 w-1/2" />
              <Skeleton className="h-5 w-2/3" />
              <Skeleton className="h-40 w-full" />
            </div>
          )}
        </SheetBody>
        {shown && (
          <SheetFooter>
            <Button asChild>
              <Link to="/jobs/$jobId" params={{ jobId: shown }}>
                Ouvrir la page complète
              </Link>
            </Button>
          </SheetFooter>
        )}
      </SheetContent>
    </Sheet>
  )
}
