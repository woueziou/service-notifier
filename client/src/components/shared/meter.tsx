import { cn } from "@/lib/utils"

/**
 * Jauge horizontale avec seuil optionnel. Le remplissage passe au rouge
 * au-delà du seuil : c'est la règle du backend, pas un jugement de l'interface.
 */
export function Meter({
  value,
  max,
  threshold,
  label,
  className,
}: {
  value: number
  max: number
  threshold?: number
  label: string
  className?: string
}) {
  const pct = Math.max(0, Math.min(100, (value / max) * 100))
  const over = threshold !== undefined && value > threshold
  return (
    <div
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={value}
      className={cn("relative h-1.5 w-full rounded-full bg-muted", className)}
    >
      <div
        className={cn("h-full rounded-full transition-[width] duration-300 ease-out", over ? "bg-danger-fill" : "bg-foreground/70")}
        style={{ width: `${pct}%`, minWidth: value > 0 ? 3 : 0 }}
      />
      {threshold !== undefined && (
        <span
          aria-hidden
          className="absolute -top-1 h-3.5 w-px bg-foreground"
          style={{ left: `${(threshold / max) * 100}%` }}
        />
      )}
    </div>
  )
}
