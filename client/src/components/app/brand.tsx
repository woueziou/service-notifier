import { cn } from "@/lib/utils"

/**
 * Emblème officiel ASKY (fichier servi par flyasky.com, non redessiné).
 * Toujours posé sur une pastille blanche : le brun du logo disparaît sur fond sombre.
 */
export function AskyMark({ className }: { className?: string }) {
  return (
    <span className={cn("inline-flex size-8 shrink-0 items-center justify-center overflow-hidden rounded-md border border-border bg-white", className)}>
      <img src="/asky-mark.webp" alt="ASKY" width={200} height={200} className="size-full scale-[1.35] object-contain" />
    </span>
  )
}

export function Wordmark({ className, size = "md" }: { className?: string; size?: "md" | "lg" }) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <AskyMark className={size === "lg" ? "size-10" : undefined} />
      <span className={cn("font-black tracking-[-0.01em] text-foreground", size === "lg" ? "text-xl" : "text-lg")}>Notifier</span>
    </span>
  )
}
