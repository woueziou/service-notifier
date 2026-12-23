import { CopyButton } from "@/components/shared/copy-button"

/** Identifiant affiché une seule fois, avec copie. */
export function Secret({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <div>
      <div className="flex items-baseline justify-between gap-4">
        <p className="font-bold">{label}</p>
        <p className="text-sm text-muted-foreground">{hint}</p>
      </div>
      <div className="mt-2 flex items-center gap-2 rounded-lg border border-border-strong bg-surface py-1.5 pl-4 pr-1.5">
        <code className="min-w-0 flex-1 select-all break-all font-mono text-sm">{value}</code>
        <CopyButton value={value} label="Copier" withLabel className="shrink-0 bg-background" />
      </div>
    </div>
  )
}
