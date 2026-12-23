import { createFileRoute, Outlet, redirect } from "@tanstack/react-router"
import { ApiError } from "@/lib/api"
import { meQuery } from "@/lib/queries"
import { AppShell } from "@/components/app/app-shell"
import { CommandPaletteProvider } from "@/components/app/command-palette"
import { ErrorState, NotFoundState } from "@/components/shared/states"

/** Zone authentifiée : sans session valide, retour à la connexion. */
export const Route = createFileRoute("/_app")({
  beforeLoad: async ({ context, location }) => {
    try {
      await context.queryClient.ensureQueryData(meQuery)
    } catch (error) {
      // API en panne : on montre l'erreur, on ne renvoie pas vers la connexion.
      if (!(error instanceof ApiError && error.status === 401)) throw error
      throw redirect({ to: "/login", search: { redirect: location.href } })
    }
  },
  component: AppLayout,
  notFoundComponent: () => <NotFoundState />,
  errorComponent: ({ error, reset }) => <ErrorState size="page" title="Une erreur est survenue" error={error} onRetry={reset} />,
})

function AppLayout() {
  return (
    <CommandPaletteProvider>
      <AppShell>
        <Outlet />
      </AppShell>
    </CommandPaletteProvider>
  )
}
