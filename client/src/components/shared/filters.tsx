import * as React from "react"
import { Check, ChevronDown } from "lucide-react"
import type { Consumer } from "@/lib/api"
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Select, SelectContent, SelectItem, SelectSeparator, SelectTrigger, SelectValue } from "@/components/ui/select"
import { cn } from "@/lib/utils"

const ALL = "__all__"

/** Filtre à choix unique. La valeur `undefined` signifie « tous ». */
export function FilterSelect<T extends string>({
  label,
  allLabel,
  value,
  onChange,
  options,
  className,
}: {
  /** Nom accessible du filtre. */
  label: string
  allLabel: string
  value: T | undefined
  onChange: (value: T | undefined) => void
  options: Array<{ value: T; label: string }>
  className?: string
}) {
  return (
    <Select value={value ?? ALL} onValueChange={(v) => onChange(v === ALL ? undefined : (v as T))}>
      <SelectTrigger aria-label={label} className={cn("w-auto min-w-40", value && "border-foreground/60 font-bold", className)}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={ALL}>{allLabel}</SelectItem>
        <SelectSeparator />
        {options.map((o) => (
          <SelectItem key={o.value} value={o.value}>
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

/** Filtre « service » avec recherche (la liste peut être longue). */
export function ConsumerFilter({
  consumers,
  value,
  onChange,
  className,
}: {
  consumers: Consumer[] | undefined
  value: string | undefined
  onChange: (id: string | undefined) => void
  className?: string
}) {
  const [open, setOpen] = React.useState(false)
  const current = consumers?.find((c) => c.id === value)
  const choose = (id: string | undefined) => {
    onChange(id)
    setOpen(false)
  }
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          role="combobox"
          aria-expanded={open}
          aria-label="Filtrer par service"
          className={cn(
            "flex h-9 min-w-40 items-center justify-between gap-2 whitespace-nowrap rounded-md border border-input bg-background px-3 text-base transition-colors hover:border-foreground/40",
            value && "border-foreground/60 font-bold",
            className,
          )}
        >
          <span className="truncate">{current?.name ?? (value ? "Service inconnu" : "Tous les services")}</span>
          <ChevronDown className="size-4 shrink-0 text-subtle" aria-hidden />
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-72 p-0">
        <Command>
          <CommandInput placeholder="Chercher un service…" className="h-10 text-base" />
          <CommandList className="max-h-64">
            <CommandEmpty>Aucun service à ce nom.</CommandEmpty>
            <CommandGroup>
              <CommandItem value="tous les services" onSelect={() => choose(undefined)}>
                Tous les services
                {!value && <Check className="ml-auto size-4 text-brand" aria-hidden />}
              </CommandItem>
              {consumers?.map((c) => (
                <CommandItem key={c.id} value={c.name} onSelect={() => choose(c.id)}>
                  <span className="truncate">{c.name}</span>
                  {c.suspended && <span className="text-sm text-danger">suspendu</span>}
                  {c.id === value && <Check className="ml-auto size-4 text-brand" aria-hidden />}
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  )
}
