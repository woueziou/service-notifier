import * as React from "react"
import { Link, type LinkProps } from "@tanstack/react-router"
import { Skeleton } from "@/components/ui/skeleton"
import { cn } from "@/lib/utils"

/** Ligne de chiffres séparés par des filets : pas de cartes, pas d'icônes. */
export function StatLine({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <dl
      className={cn(
        "grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-border bg-border md:auto-cols-fr md:grid-flow-col md:grid-cols-none",
        className,
      )}
    >
      {children}
    </dl>
  )
}

export function Stat({
  label,
  value,
  hint,
  tone,
  link,
  className,
}: {
  label: React.ReactNode
  /** `undefined` affiche un squelette. */
  value: React.ReactNode | undefined
  hint?: React.ReactNode
  tone?: "danger"
  link?: Pick<LinkProps, "to" | "search" | "params">
  className?: string
}) {
  const body = (
    <>
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className={cn("mt-2 font-mono text-2xl leading-none tracking-tight", tone === "danger" && "text-danger")}>
        {value === undefined ? <Skeleton className="h-7 w-16" /> : value}
      </dd>
      {hint && <dd className="mt-2 text-sm text-muted-foreground">{hint}</dd>}
    </>
  )
  const base = "block bg-background px-5 py-4"
  return link ? (
    <Link {...(link as LinkProps)} className={cn(base, "transition-colors hover:bg-surface focus-visible:relative", className)}>
      {body}
    </Link>
  ) : (
    <div className={cn(base, className)}>{body}</div>
  )
}
