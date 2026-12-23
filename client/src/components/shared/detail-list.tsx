import * as React from "react"
import { cn } from "@/lib/utils"

/** Liste libellé / valeur utilisée par toutes les pages et panneaux de détail. */
export function DetailList({ children, className, columns = 2 }: { children: React.ReactNode; className?: string; columns?: 1 | 2 | 4 }) {
  return (
    <dl
      className={cn(
        "grid gap-x-10 gap-y-5",
        columns === 2 && "sm:grid-cols-2",
        columns === 4 && "sm:grid-cols-2 lg:grid-cols-4",
        className,
      )}
    >
      {children}
    </dl>
  )
}

export function DetailItem({ label, children, className }: { label: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <div className={cn("min-w-0", className)}>
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="mt-1 min-w-0 break-words text-md">{children}</dd>
    </div>
  )
}
