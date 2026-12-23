import * as React from "react"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { reactivateConsumer, suspendConsumer } from "@/lib/api"
import { humanizeError } from "@/lib/format"
import { qk } from "@/lib/queries"
import { ConfirmDialog } from "@/components/shared/confirm-dialog"

type Target = { id: string; name: string; suspended: boolean }

/** Suspendre / réactiver : même confirmation et mêmes messages depuis la liste et le détail. */
export function useConsumerActions() {
  const qc = useQueryClient()
  const [target, setTarget] = React.useState<Target | null>(null)
  const last = React.useRef<Target | null>(null)
  if (target) last.current = target
  const shown = target ?? last.current

  const mutation = useMutation({
    mutationFn: (t: Target) => (t.suspended ? reactivateConsumer(t.id) : suspendConsumer(t.id)),
    onSuccess: async (_d, t) => {
      await Promise.all([qc.invalidateQueries({ queryKey: qk.consumers }), qc.invalidateQueries({ queryKey: qk.stats })])
      toast.success(t.suspended ? `${t.name} réactivé` : `${t.name} suspendu`, {
        description: t.suspended ? "Le service peut de nouveau envoyer." : "Ses appels à l'API sont refusés.",
      })
    },
    onError: (e) => toast.error("Action impossible", { description: humanizeError(e) }),
  })

  const dialog = shown && (
    <ConfirmDialog
      open={!!target}
      onOpenChange={(o) => !o && setTarget(null)}
      title={shown.suspended ? `Réactiver ${shown.name} ?` : `Suspendre ${shown.name} ?`}
      description={
        shown.suspended
          ? "Le service pourra de nouveau envoyer. Si son taux d'échec dépasse toujours 20 %, il sera suspendu à nouveau dans la minute."
          : "Ses appels à POST /v1/send seront refusés jusqu'à réactivation. Les messages déjà en file sont tout de même traités."
      }
      confirmLabel={shown.suspended ? "Réactiver" : "Suspendre"}
      tone={shown.suspended ? "primary" : "danger"}
      onConfirm={() => mutation.mutateAsync(shown)}
    />
  )

  return { ask: setTarget, dialog }
}
