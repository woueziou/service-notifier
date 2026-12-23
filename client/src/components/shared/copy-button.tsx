import * as React from "react"
import { Check, Copy } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Tooltip } from "@/components/ui/tooltip"
import { cn } from "@/lib/utils"

export function useCopy() {
  const [copied, setCopied] = React.useState(false)
  const timer = React.useRef<number | undefined>(undefined)
  const copy = React.useCallback(async (value: string) => {
    try {
      await navigator.clipboard.writeText(value)
    } catch {
      // Presse-papiers indisponible (contexte non sécurisé) : repli silencieux.
      const el = document.createElement("textarea")
      el.value = value
      document.body.appendChild(el)
      el.select()
      document.execCommand("copy")
      el.remove()
    }
    setCopied(true)
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setCopied(false), 1600)
  }, [])
  return { copied, copy }
}

/** Bouton « copier » unique : icône seule avec infobulle, ou avec libellé. */
export function CopyButton({
  value,
  label = "Copier",
  withLabel,
  className,
  onCopied,
}: {
  value: string
  label?: string
  withLabel?: boolean
  className?: string
  onCopied?: () => void
}) {
  const { copied, copy } = useCopy()
  const icon = copied ? <Check className="text-success" aria-hidden /> : <Copy aria-hidden />
  const onClick = (e: React.MouseEvent) => {
    e.stopPropagation()
    void copy(value).then(onCopied)
  }
  if (withLabel)
    return (
      <Button size="sm" onClick={onClick} className={className}>
        {icon}
        {copied ? "Copié" : label}
      </Button>
    )
  return (
    <Tooltip label={copied ? "Copié" : label}>
      <Button variant="ghost" size="icon-sm" onClick={onClick} className={cn("text-subtle hover:text-foreground", className)}>
        {icon}
        <span className="sr-only">{label}</span>
      </Button>
    </Tooltip>
  )
}

/** Identifiant en chasse fixe, tronqué, avec la valeur complète en infobulle et un bouton copier. */
export function Identifier({ value, short = true, className }: { value: string; short?: boolean; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-0.5", className)}>
      <Tooltip label={<span className="font-mono">{value}</span>} disabled={!short}>
        <span className="font-mono text-sm text-foreground">{short ? value.slice(0, 8) : value}</span>
      </Tooltip>
      <CopyButton value={value} label="Copier l'identifiant" className="size-7" />
    </span>
  )
}
