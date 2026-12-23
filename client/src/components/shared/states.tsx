import * as React from "react"
import { Link } from "@tanstack/react-router"
import { ApiError } from "@/lib/api"
import { humanizeError } from "@/lib/format"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { cn } from "@/lib/utils"

/**
 * États vides, d'erreur, d'accès refusé et introuvable : une seule mise en forme.
 * Un code en chasse fixe, un titre, une phrase, une action.
 */
function StateBlock({
  code,
  title,
  children,
  actions,
  tone = "neutral",
  size = "md",
  className,
}: {
  code?: string
  title: string
  children?: React.ReactNode
  actions?: React.ReactNode
  tone?: "neutral" | "danger"
  size?: "md" | "page"
  className?: string
}) {
  return (
    <div
      role={tone === "danger" ? "alert" : undefined}
      className={cn("flex flex-col items-start gap-3", size === "page" ? "mx-auto max-w-lg py-24" : "max-w-lg py-12", className)}
    >
      {code && (
        <span className={cn("font-mono text-sm", tone === "danger" ? "text-danger" : "text-subtle")}>{code}</span>
      )}
      <h2 className={cn("font-black tracking-[-0.01em]", size === "page" ? "text-3xl" : "text-xl")}>{title}</h2>
      {children && <p className="text-md text-muted-foreground">{children}</p>}
      {actions && <div className="mt-2 flex flex-wrap gap-2">{actions}</div>}
    </div>
  )
}

export function EmptyState(props: { title: string; children?: React.ReactNode; actions?: React.ReactNode; className?: string }) {
  return <StateBlock {...props} />
}

export function ErrorState({
  error,
  onRetry,
  title = "Chargement impossible",
  size,
}: {
  error?: unknown
  onRetry?: () => void
  title?: string
  size?: "md" | "page"
}) {
  const status = error instanceof ApiError ? `HTTP ${error.status}` : "Erreur"
  return (
    <StateBlock
      code={status}
      tone="danger"
      size={size}
      title={title}
      actions={onRetry && <Button onClick={onRetry}>Réessayer</Button>}
    >
      {error ? humanizeError(error) : "Le service n'a pas répondu."} Les données affichées ailleurs restent valables.
    </StateBlock>
  )
}

export function ForbiddenState({ what = "cette page" }: { what?: string }) {
  return (
    <StateBlock
      code="HTTP 403"
      size="page"
      title="Accès réservé"
      actions={
        <Button asChild>
          <Link to="/dashboard">Retour à la vue d'ensemble</Link>
        </Button>
      }
    >
      Votre rôle ne donne pas accès à {what}. Un administrateur peut modifier vos droits.
    </StateBlock>
  )
}

export function NotFoundState({ inApp = true, what }: { inApp?: boolean; what?: string }) {
  return (
    <StateBlock
      code="HTTP 404"
      size="page"
      title={what ?? "Page introuvable"}
      actions={
        <Button asChild variant="primary">
          {inApp ? <Link to="/dashboard">Retour à la vue d'ensemble</Link> : <Link to="/">Retour à l'accueil</Link>}
        </Button>
      }
    >
      L'adresse est peut-être incomplète, ou l'élément a été supprimé.
    </StateBlock>
  )
}

/** Squelette de page de détail. */
export function DetailSkeleton() {
  return (
    <div aria-busy aria-label="Chargement">
      <Skeleton className="h-8 w-64" />
      <Skeleton className="mt-3 h-5 w-96 max-w-full" />
      <div className="mt-10 grid gap-x-10 gap-y-6 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i}>
            <Skeleton className="h-4 w-20" />
            <Skeleton className="mt-2 h-5 w-40" />
          </div>
        ))}
      </div>
      <Skeleton className="mt-10 h-64 w-full" />
    </div>
  )
}
