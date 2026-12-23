import * as React from "react"
import { Link, useRouterState } from "@tanstack/react-router"
import { useQuery } from "@tanstack/react-query"
import { Menu, Moon, Search, Sun } from "lucide-react"
import { dlqCountQuery, healthQuery } from "@/lib/queries"
import { Breadcrumbs } from "@/components/app/breadcrumbs"
import { Wordmark } from "@/components/app/brand"
import { useCommandPalette } from "@/components/app/command-palette"
import { visibleNav } from "@/components/app/nav"
import { useSession } from "@/components/app/session"
import { useTheme } from "@/components/app/theme"
import { UserMenu } from "@/components/app/user-menu"
import { Button } from "@/components/ui/button"
import { Kbd } from "@/components/ui/command"
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet"
import { Tooltip } from "@/components/ui/tooltip"
import { cn } from "@/lib/utils"

function NavLinks({ onNavigate }: { onNavigate?: () => void }) {
  const { role } = useSession()
  const { data: dlq } = useQuery(dlqCountQuery)
  const items = visibleNav(role)
  return (
    <ul className="flex flex-col gap-0.5">
      {items.map((item) => (
        <li key={item.to} className={cn(item.to === "/admin-users" && "mt-4 border-t border-border pt-4")}>
          <Link
            to={item.to}
            onClick={onNavigate}
            activeOptions={{ exact: false, includeSearch: false }}
            className="group flex h-9 items-center justify-between rounded-md px-3 text-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground aria-[current=page]:bg-muted aria-[current=page]:font-bold aria-[current=page]:text-foreground"
          >
            {item.label}
            {item.to === "/dlq" && dlq && dlq.total > 0 && (
              <span className="font-mono text-sm text-danger" aria-label={`${dlq.total} messages en échec`}>
                {dlq.total}
              </span>
            )}
          </Link>
        </li>
      ))}
    </ul>
  )
}

/** État de PostgreSQL et Redis (GET /health), en pied de menu. */
function HealthLine() {
  const { data, isError } = useQuery(healthQuery)
  const ok = !!data && data.db && data.redis && !isError
  const pending = !data && !isError
  return (
    <Tooltip
      side="right"
      label={
        pending
          ? "Vérification en cours"
          : `PostgreSQL : ${data?.db ? "joignable" : "injoignable"} · Redis : ${data?.redis ? "joignable" : "injoignable"}`
      }
    >
      <button type="button" className="flex items-center gap-2 rounded px-3 py-1 text-sm text-muted-foreground">
        <span aria-hidden className={cn("size-1.5 rounded-full", pending ? "bg-neutral-fill" : ok ? "bg-success-fill" : "bg-danger-fill")} />
        {pending ? "État du service…" : ok ? "Service opérationnel" : "Service dégradé"}
      </button>
    </Tooltip>
  )
}

function ThemeToggle() {
  const { resolved, setTheme } = useTheme()
  const next = resolved === "dark" ? "clair" : "sombre"
  return (
    <Tooltip label={`Thème ${next}`}>
      <Button variant="ghost" size="icon" onClick={() => setTheme(resolved === "dark" ? "light" : "dark")}>
        {resolved === "dark" ? <Sun aria-hidden /> : <Moon aria-hidden />}
        <span className="sr-only">Passer au thème {next}</span>
      </Button>
    </Tooltip>
  )
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const [mobileNav, setMobileNav] = React.useState(false)
  const palette = useCommandPalette()
  const pathname = useRouterState({ select: (s) => s.location.pathname })
  const mainRef = React.useRef<HTMLElement>(null)
  const isMac = React.useMemo(() => /Mac|iPhone|iPad/.test(navigator.platform), [])

  React.useEffect(() => setMobileNav(false), [pathname])

  return (
    <div className="min-h-dvh lg:pl-[var(--sidebar-width)]">
      <a
        href="#contenu"
        className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[80] focus:rounded-md focus:bg-foreground focus:px-4 focus:py-2 focus:text-background"
      >
        Aller au contenu
      </a>

      {/* Barre latérale (bureau) */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[var(--sidebar-width)] flex-col border-r border-border bg-surface lg:flex">
        <div className="flex h-14 items-center px-5">
          <Link to="/dashboard" className="rounded-md">
            <Wordmark />
          </Link>
        </div>
        <nav aria-label="Navigation principale" className="flex-1 overflow-y-auto px-3 py-4">
          <NavLinks />
        </nav>
        <div className="flex flex-col gap-2 border-t border-border p-3">
          <HealthLine />
          <UserMenu />
        </div>
      </aside>

      {/* Barre supérieure */}
      <header className="sticky top-0 z-20 flex h-14 items-center gap-3 border-b border-border bg-background px-4 sm:px-6 lg:px-10">
        <Button variant="ghost" size="icon" className="-ml-2 lg:hidden" onClick={() => setMobileNav(true)}>
          <Menu aria-hidden />
          <span className="sr-only">Ouvrir le menu</span>
        </Button>
        <Breadcrumbs />
        <div className="ml-auto flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={palette.open}
            className="hidden h-9 w-64 items-center gap-2 rounded-md border border-border bg-surface px-3 text-base text-muted-foreground transition-colors hover:border-border-strong hover:text-foreground md:flex"
          >
            <Search className="size-4" aria-hidden />
            Rechercher ou naviguer
            <span className="ml-auto flex gap-1">
              <Kbd>{isMac ? "⌘" : "Ctrl"}</Kbd>
              <Kbd>K</Kbd>
            </span>
          </button>
          <Button variant="ghost" size="icon" className="md:hidden" onClick={palette.open}>
            <Search aria-hidden />
            <span className="sr-only">Rechercher ou naviguer</span>
          </Button>
          <ThemeToggle />
          <div className="lg:hidden">
            <UserMenu compact />
          </div>
        </div>
      </header>

      <main id="contenu" ref={mainRef} tabIndex={-1} className="mx-auto w-full max-w-[82rem] px-4 pb-24 pt-8 outline-none sm:px-6 lg:px-10 lg:pt-10">
        {children}
      </main>

      {/* Menu (mobile) */}
      <Sheet open={mobileNav} onOpenChange={setMobileNav}>
        <SheetContent side="left" className="bg-surface">
          <div className="flex h-14 items-center px-5">
            <SheetTitle asChild>
              <span>
                <Wordmark />
              </span>
            </SheetTitle>
            <SheetDescription className="sr-only">Navigation principale</SheetDescription>
          </div>
          <nav aria-label="Navigation principale" className="flex-1 overflow-y-auto px-3 py-4">
            <NavLinks onNavigate={() => setMobileNav(false)} />
          </nav>
          <div className="border-t border-border p-3">
            <HealthLine />
          </div>
        </SheetContent>
      </Sheet>
    </div>
  )
}
