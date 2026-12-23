import { CopyButton } from "@/components/shared/copy-button"
import { cn } from "@/lib/utils"

/** Bloc de code avec titre et copie. `onBrand` : variante posée sur l'aplat brun. */
export function CodeBlock({
  code,
  title,
  className,
  onBrand,
}: {
  code: string
  title?: string
  className?: string
  onBrand?: boolean
}) {
  return (
    <figure
      className={cn(
        "overflow-hidden rounded-lg border",
        onBrand ? "border-white/15 bg-black/25 text-brand-field-foreground" : "border-border bg-surface",
        className,
      )}
    >
      <figcaption
        className={cn(
          "flex h-10 items-center justify-between gap-2 border-b pl-4 pr-1.5 font-mono text-sm",
          onBrand ? "border-white/15 text-brand-field-foreground/75" : "border-border text-muted-foreground",
        )}
      >
        <span className="truncate">{title}</span>
        <CopyButton value={code} label="Copier le code" className={onBrand ? "text-brand-field-foreground/75 hover:bg-white/10 hover:text-white" : undefined} />
      </figcaption>
      <pre tabIndex={0} className="overflow-x-auto p-4 font-mono text-sm leading-relaxed">
        <code>{code}</code>
      </pre>
    </figure>
  )
}
