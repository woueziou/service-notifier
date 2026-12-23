import { Link } from "@tanstack/react-router"
import { format, isWeekend } from "date-fns"
import { fr } from "date-fns/locale"
import type { ActivityDay } from "@/lib/api"
import { formatNumber } from "@/lib/format"
import { Skeleton } from "@/components/ui/skeleton"
import { TooltipContent, TooltipRoot, TooltipTrigger } from "@/components/ui/tooltip"
import { cn } from "@/lib/utils"

const series = [
  { key: "failed", label: "Échecs", className: "bg-danger-fill" },
  { key: "pending", label: "En attente", className: "bg-neutral-fill" },
  { key: "delivered", label: "Livrés", className: "bg-foreground/80" },
] as const

const total = (d: ActivityDay) => d.delivered + d.failed + d.bounced + d.pending

/**
 * Envois par jour, empilés par statut. Chaque colonne est un lien vers la liste
 * filtrée sur ce jour ; le détail est lisible au survol comme au clavier.
 */
export function ActivityChart({ data, days, consumerId }: { data: ActivityDay[] | undefined; days: number; consumerId?: string }) {
  if (!data) return <Skeleton className="h-52 w-full" />
  const max = Math.max(1, ...data.map(total))
  const dense = data.length > 16
  return (
    <figure>
      <div className="relative">
        <span className="absolute -top-5 left-0 font-mono text-xs text-subtle">{formatNumber(max)} envois</span>
        <ol
          className={cn("flex h-44 items-end border-b border-border-strong", dense ? "gap-[3px]" : "gap-1.5 sm:gap-2")}
          aria-label={`Envois par jour sur ${days} jours`}
        >
          {data.map((d) => {
            const date = new Date(`${d.date}T00:00:00`)
            const t = total(d)
            return (
              <li key={d.date} className="h-full min-w-0 flex-1">
                <TooltipRoot delayDuration={80}>
                  <TooltipTrigger asChild>
                    <Link
                      to="/jobs"
                      search={{ from: d.date, to: d.date, consumer: consumerId }}
                      aria-label={`${format(date, "EEEE d MMMM", { locale: fr })} : ${t} envois, ${d.failed} échecs`}
                      className="group flex h-full flex-col justify-end rounded-sm hover:bg-muted focus-visible:bg-muted"
                    >
                      <span className="flex flex-col gap-px overflow-hidden rounded-t-sm" style={{ height: `${(t / max) * 100}%` }}>
                        {series.map((s) => {
                          const v = d[s.key] + (s.key === "failed" ? d.bounced : 0)
                          return v > 0 ? <span key={s.key} className={cn("min-h-[2px]", s.className)} style={{ flexGrow: v }} /> : null
                        })}
                      </span>
                    </Link>
                  </TooltipTrigger>
                  <TooltipContent className="min-w-36">
                    <p className="font-bold capitalize">{format(date, "EEE d MMM", { locale: fr })}</p>
                    <dl className="mt-1 grid grid-cols-[1fr_auto] gap-x-4 font-mono">
                      <dt className="font-sans">Livrés</dt>
                      <dd className="text-right">{d.delivered}</dd>
                      <dt className="font-sans">Échecs</dt>
                      <dd className="text-right">{d.failed + d.bounced}</dd>
                      {d.pending > 0 && (
                        <>
                          <dt className="font-sans">En attente</dt>
                          <dd className="text-right">{d.pending}</dd>
                        </>
                      )}
                    </dl>
                  </TooltipContent>
                </TooltipRoot>
              </li>
            )
          })}
        </ol>
      </div>
      <ol aria-hidden className={cn("mt-1.5 flex", dense ? "gap-[3px]" : "gap-1.5 sm:gap-2")}>
        {data.map((d, i) => {
          const date = new Date(`${d.date}T00:00:00`)
          const show = !dense || date.getDay() === 1 || i === data.length - 1
          return (
            <li key={d.date} className={cn("min-w-0 flex-1 text-center font-mono text-xs", isWeekend(date) ? "text-subtle/70" : "text-subtle")}>
              {show ? (i === data.length - 1 && !dense ? "auj." : date.getDate()) : ""}
            </li>
          )
        })}
      </ol>
      <figcaption className="mt-4 flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted-foreground">
        {[...series].reverse().map((s) => (
          <span key={s.key} className="flex items-center gap-2">
            <span aria-hidden className={cn("size-2.5 rounded-sm", s.className)} />
            {s.label}
          </span>
        ))}
      </figcaption>
    </figure>
  )
}
