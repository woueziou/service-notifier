import * as React from "react"
import { createFileRoute, Link } from "@tanstack/react-router"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { ApiError, resendJob } from "@/lib/api"
import { humanizeError } from "@/lib/format"
import { WRITE_DENIED } from "@/lib/permissions"
import { useSession } from "@/components/app/session"
import { ConfirmDialog } from "@/components/shared/confirm-dialog"
import { uuid } from "@/lib/list-search"
import { jobQuery, qk } from "@/lib/queries"
import { Button } from "@/components/ui/button"
import { Tooltip } from "@/components/ui/tooltip"
import { JobDetail } from "@/components/shared/job-detail"
import { PageHeader } from "@/components/shared/page-header"
import { DetailSkeleton, ErrorState, NotFoundState } from "@/components/shared/states"
import { JobStatusBadge } from "@/components/shared/status-badge"

export const Route = createFileRoute("/_app/jobs/$jobId")({
  component: JobPage,
})

function JobPage() {
  const { jobId } = Route.useParams()
  const navigate = Route.useNavigate()
  const qc = useQueryClient()
  const { canWrite } = useSession()
  const [asking, setAsking] = React.useState(false)
  const resend = useMutation({
    mutationFn: () => resendJob(jobId),
    onSuccess: async ({ job_id }) => {
      await qc.invalidateQueries({ queryKey: qk.jobs })
      toast.success("Message remis en file")
      await navigate({ to: "/jobs/$jobId", params: { jobId: job_id } })
    },
    onError: (e) => toast.error("Renvoi impossible", { description: humanizeError(e) }),
  })
  const validId = !!uuid(jobId)
  const { data: job, error, isLoading, refetch } = useQuery({ ...jobQuery(jobId), enabled: validId })

  if (!validId) return <NotFoundState what="Envoi introuvable" />
  if (isLoading) return <DetailSkeleton />
  if (error instanceof ApiError && error.status === 404) return <NotFoundState what="Envoi introuvable" />
  if (error || !job) return <ErrorState size="page" error={error} onRetry={() => refetch()} />

  return (
    <>
      <PageHeader
        title={job.subject || "Sans objet"}
        badge={<JobStatusBadge status={job.status} />}
        actions={
          <>
            <Tooltip label={WRITE_DENIED} disabled={canWrite}>
              <Button aria-disabled={!canWrite} loading={resend.isPending} onClick={() => canWrite && setAsking(true)}>
                Renvoyer
              </Button>
            </Tooltip>
            <Button asChild>
              <Link to="/jobs" search={{ consumer: job.consumer_id }}>
                Envois du même service
              </Link>
            </Button>
          </>
        }
      />
      <JobDetail job={job} />
      <ConfirmDialog
        open={asking}
        onOpenChange={setAsking}
        title="Renvoyer ce message ?"
        description="Une copie est envoyée aux mêmes destinataires. L'envoi d'origine reste dans l'historique."
        confirmLabel="Renvoyer"
        onConfirm={() => resend.mutateAsync()}
      />
    </>
  )
}
