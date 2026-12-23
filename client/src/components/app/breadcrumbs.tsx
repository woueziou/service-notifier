import * as React from "react"
import { Link, useRouterState } from "@tanstack/react-router"
import { useQuery } from "@tanstack/react-query"
import { ChevronRight } from "lucide-react"
import { consumersQuery } from "@/lib/queries"

const labels: Record<string, string> = {
  dashboard: "Vue d'ensemble",
  jobs: "Envois",
  dlq: "File d'échecs",
  consumers: "Services",
  stats: "Statistiques",
  "admin-users": "Administrateurs",
  create: "Nouveau service",
  states: "États de l'interface",
}

/** Fil d'Ariane dérivé de l'URL ; les identifiants sont remplacés par un nom lisible. */
export function Breadcrumbs() {
  const pathname = useRouterState({ select: (s) => s.location.pathname })
  const segments = pathname.split("/").filter(Boolean)
  const needsConsumer = segments[0] === "consumers" && !!segments[1] && segments[1] !== "create"
  const { data: consumers } = useQuery({ ...consumersQuery, enabled: needsConsumer })

  const crumbs = segments.map((seg, i) => {
    const href = "/" + segments.slice(0, i + 1).join("/")
    let label: React.ReactNode = labels[seg]
    if (!label) {
      if (segments[0] === "consumers") label = consumers?.find((c) => c.id === seg)?.name ?? "…"
      else label = <span className="font-mono text-sm">{seg.slice(0, 8)}</span>
    }
    return { href, label }
  })

  return (
    <nav aria-label="Fil d'Ariane" className="min-w-0">
      <ol className="flex min-w-0 items-center gap-1.5 text-base">
        {crumbs.map((c, i) => {
          const last = i === crumbs.length - 1
          return (
            <li key={c.href} className="flex min-w-0 items-center gap-1.5">
              {i > 0 && <ChevronRight className="size-3.5 shrink-0 text-subtle" aria-hidden />}
              {last ? (
                <span aria-current="page" className="truncate font-bold">
                  {c.label}
                </span>
              ) : (
                <Link to={c.href} className="truncate text-muted-foreground transition-colors hover:text-foreground">
                  {c.label}
                </Link>
              )}
            </li>
          )
        })}
      </ol>
    </nav>
  )
}
