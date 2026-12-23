import React from "react"
import ReactDOM from "react-dom/client"
import { RouterProvider, createRouter } from "@tanstack/react-router"
import { MutationCache, QueryCache, QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { routeTree } from "./routeTree.gen"
import { ApiError } from "@/lib/api"
import { qk } from "@/lib/queries"
import { ThemeProvider } from "@/components/app/theme"
import { TooltipProvider } from "@/components/ui/tooltip"
import { Toaster } from "@/components/ui/sonner"
import { ErrorState, NotFoundState } from "@/components/shared/states"
import "./styles/index.css"

let leaving = false
/** Session expirée : une seule redirection, quel que soit le nombre de requêtes en échec. */
function onSessionError(error: unknown) {
  if (!(error instanceof ApiError) || error.status !== 401 || leaving) return
  const { pathname, href } = router.state.location
  if (pathname === "/login") return
  leaving = true
  // La session en cache doit disparaître avant /login, sinon boucle avec /dashboard.
  queryClient.removeQueries({ queryKey: qk.me })
  void router.navigate({ to: "/login", search: { redirect: href } }).then(() => {
    queryClient.clear()
    leaving = false
  })
}

const queryClient: QueryClient = new QueryClient({
  queryCache: new QueryCache({
    onError: (error, query) => {
      // La vérification initiale est gérée par les gardes de route.
      if (query.queryKey[0] !== qk.me[0]) onSessionError(error)
    },
  }),
  mutationCache: new MutationCache({
    onError: (error, _v, _c, mutation) => {
      if (!mutation.meta?.anonymous) onSessionError(error)
    },
  }),
  defaultOptions: {
    queries: {
      staleTime: 5_000,
      retry: (count, error) => !(error instanceof ApiError && error.status >= 400 && error.status < 500) && count < 1,
      refetchOnWindowFocus: false,
    },
  },
})

const router: ReturnType<typeof makeRouter> = makeRouter()

function makeRouter() {
  return createRouter({
  routeTree,
  context: { queryClient },
  defaultPreload: "intent",
  scrollRestoration: true,
  defaultNotFoundComponent: () => (
    <div className="px-6">
      <NotFoundState inApp={false} />
    </div>
  ),
  defaultErrorComponent: ({ error, reset }) => (
    <div className="px-6">
      <ErrorState size="page" title="Une erreur est survenue" error={error} onRetry={reset} />
    </div>
  ),
  })
}

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router
  }
}

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <TooltipProvider delayDuration={250} skipDelayDuration={300}>
          <RouterProvider router={router} />
          <Toaster />
        </TooltipProvider>
      </ThemeProvider>
    </QueryClientProvider>
  </React.StrictMode>,
)
