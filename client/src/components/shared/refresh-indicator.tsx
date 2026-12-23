import * as React from "react"
import { RefreshCw } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Tooltip } from "@/components/ui/tooltip"
import { cn } from "@/lib/utils"

function ago(ms: number) {
  const s = Math.max(0, Math.round((Date.now() - ms) / 1000))
  if (s < 5) return "à l'instant"
  if (s < 60) return `il y a ${s} s`
  const m = Math.floor(s / 60)
  return m < 60 ? `il y a ${m} min` : `il y a ${Math.floor(m / 60)} h`
}

/** Fraîcheur des données et rechargement manuel. `every` annonce un rafraîchissement automatique. */
export function RefreshIndicator({
  updatedAt,
  isFetching,
  onRefresh,
  every,
  className,
}: {
  updatedAt: number | undefined
  isFetching: boolean
  onRefresh: () => void
  every?: number
  className?: string
}) {
  const [, tick] = React.useReducer((n: number) => n + 1, 0)
  React.useEffect(() => {
    const id = window.setInterval(tick, 5000)
    return () => window.clearInterval(id)
  }, [])
  return (
    <div className={cn("flex items-center gap-1 text-sm text-muted-foreground", className)}>
      <span aria-live="polite" className="whitespace-nowrap">
        {isFetching ? "Actualisation…" : updatedAt ? `Actualisé ${ago(updatedAt)}` : ""}
        {every && !isFetching && <span className="hidden text-subtle sm:inline"> · auto {every} s</span>}
      </span>
      <Tooltip label="Actualiser">
        <Button variant="ghost" size="icon-sm" onClick={onRefresh} disabled={isFetching}>
          <RefreshCw className={cn(isFetching && "animate-spin")} aria-hidden />
          <span className="sr-only">Actualiser</span>
        </Button>
      </Tooltip>
    </div>
  )
}
