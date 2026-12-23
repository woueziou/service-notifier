import * as React from "react"
import { format, startOfMonth, subDays } from "date-fns"
import { fr } from "date-fns/locale"
import { CalendarDays } from "lucide-react"
import type { DateRange } from "react-day-picker"
import { Button } from "@/components/ui/button"
import { Calendar } from "@/components/ui/calendar"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { cn } from "@/lib/utils"

export interface DayRange {
  /** AAAA-MM-JJ, inclus. */
  from?: string
  to?: string
}

const toKey = (d: Date) => format(d, "yyyy-MM-dd")
const toDate = (k?: string) => (k ? new Date(`${k}T00:00:00`) : undefined)

const presets: Array<{ label: string; range: () => DayRange }> = [
  { label: "Aujourd'hui", range: () => ({ from: toKey(new Date()), to: toKey(new Date()) }) },
  { label: "Hier", range: () => ({ from: toKey(subDays(new Date(), 1)), to: toKey(subDays(new Date(), 1)) }) },
  { label: "7 derniers jours", range: () => ({ from: toKey(subDays(new Date(), 6)), to: toKey(new Date()) }) },
  { label: "30 derniers jours", range: () => ({ from: toKey(subDays(new Date(), 29)), to: toKey(new Date()) }) },
  { label: "Ce mois-ci", range: () => ({ from: toKey(startOfMonth(new Date())), to: toKey(new Date()) }) },
]

function describe(v: DayRange) {
  const f = toDate(v.from)
  const t = toDate(v.to)
  if (!f) return undefined
  const preset = presets.find((p) => {
    const r = p.range()
    return r.from === v.from && r.to === (v.to ?? v.from)
  })
  if (preset) return preset.label
  if (!t || v.to === v.from) return format(f, "d MMM yyyy", { locale: fr })
  const sameYear = f.getFullYear() === t.getFullYear()
  return `${format(f, sameYear ? "d MMM" : "d MMM yyyy", { locale: fr })} – ${format(t, "d MMM yyyy", { locale: fr })}`
}

/** Sélecteur de période unique (Popover + Calendar). Jamais de champ date natif. */
export function DateRangePicker({
  value,
  onChange,
  placeholder = "Toutes les dates",
  className,
}: {
  value: DayRange
  onChange: (value: DayRange) => void
  placeholder?: string
  className?: string
}) {
  const [open, setOpen] = React.useState(false)
  const [draft, setDraft] = React.useState<DateRange | undefined>()
  const [wide, setWide] = React.useState(() => window.matchMedia("(min-width: 640px)").matches)

  React.useEffect(() => {
    const mq = window.matchMedia("(min-width: 640px)")
    const on = () => setWide(mq.matches)
    mq.addEventListener("change", on)
    return () => mq.removeEventListener("change", on)
  }, [])

  React.useEffect(() => {
    if (open) setDraft(value.from ? { from: toDate(value.from), to: toDate(value.to ?? value.from) } : undefined)
  }, [open, value.from, value.to])

  const apply = (r: DayRange) => {
    onChange(r)
    setOpen(false)
  }
  const label = describe(value)

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={label ? `Période : ${label}` : "Filtrer par période"}
          className={cn(
            "flex h-9 min-w-40 items-center gap-2 whitespace-nowrap rounded-md border border-input bg-background px-3 text-base transition-colors hover:border-foreground/40",
            label && "border-foreground/60 font-bold",
            className,
          )}
        >
          <CalendarDays className="size-4 shrink-0 text-subtle" aria-hidden />
          <span className="truncate">{label ?? placeholder}</span>
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-auto max-w-[calc(100vw-1.5rem)] p-0">
        <div className="flex flex-col sm:flex-row">
          <ul className="flex gap-1 overflow-x-auto border-b border-border p-2 sm:w-44 sm:flex-col sm:border-b-0 sm:border-r sm:p-3">
            {presets.map((p) => (
              <li key={p.label}>
                <button
                  type="button"
                  onClick={() => apply(p.range())}
                  className={cn(
                    "w-full whitespace-nowrap rounded px-2.5 py-1.5 text-left text-base hover:bg-muted",
                    label === p.label && "bg-muted font-bold",
                  )}
                >
                  {p.label}
                </button>
              </li>
            ))}
          </ul>
          <div className="p-4">
            <Calendar
              mode="range"
              numberOfMonths={wide ? 2 : 1}
              defaultMonth={draft?.from ? draft.from : subDays(new Date(), wide ? 30 : 0)}
              selected={draft}
              onSelect={setDraft}
              disabled={{ after: new Date() }}
            />
            <div className="mt-4 flex items-center justify-between gap-2 border-t border-border pt-3">
              <Button variant="ghost" size="sm" onClick={() => apply({})} disabled={!value.from && !draft?.from}>
                Effacer
              </Button>
              <Button
                variant="primary"
                size="sm"
                disabled={!draft?.from}
                onClick={() => draft?.from && apply({ from: toKey(draft.from), to: toKey(draft.to ?? draft.from) })}
              >
                Appliquer
              </Button>
            </div>
          </div>
        </div>
      </PopoverContent>
    </Popover>
  )
}
