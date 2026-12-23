import * as React from "react"
import * as DialogPrimitive from "@radix-ui/react-dialog"
import { useNavigate } from "@tanstack/react-router"
import { useQuery } from "@tanstack/react-query"
import { useLogout } from "@/components/app/use-logout"
import { consumersQuery } from "@/lib/queries"
import { visibleNav } from "@/components/app/nav"
import { useSession } from "@/components/app/session"
import { useTheme } from "@/components/app/theme"
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList, Kbd } from "@/components/ui/command"
import { overlayClass } from "@/components/ui/dialog"

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const PaletteContext = React.createContext<{ open: () => void } | null>(null)
export const useCommandPalette = () => React.useContext(PaletteContext)!

/**
 * Palette de commandes (Ctrl/⌘ K) et raccourcis « g puis lettre ».
 * Même voile que les autres surcouches modales.
 */
export function CommandPaletteProvider({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = React.useState(false)
  const [query, setQuery] = React.useState("")
  const navigate = useNavigate()
  const onLogout = useLogout()
  const { role, canWrite } = useSession()
  const { resolved, setTheme } = useTheme()
  const { data: consumers } = useQuery({ ...consumersQuery, enabled: open })
  const nav = visibleNav(role)

  React.useEffect(() => {
    let awaitingG = false
    let timer: number | undefined
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault()
        setOpen((o) => !o)
        return
      }
      const t = e.target as HTMLElement
      if (e.metaKey || e.ctrlKey || e.altKey || t.closest("input,textarea,select,[contenteditable],[role=dialog],[role=menu],[role=listbox]")) return
      if (awaitingG) {
        awaitingG = false
        const item = nav.find((n) => n.key === e.key.toLowerCase())
        if (item) {
          e.preventDefault()
          void navigate({ to: item.to })
        }
        return
      }
      if (e.key === "g") {
        awaitingG = true
        window.clearTimeout(timer)
        timer = window.setTimeout(() => (awaitingG = false), 1200)
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [navigate, nav])

  const run = (fn: () => unknown) => {
    setOpen(false)
    setQuery("")
    void fn()
  }
  const value = React.useMemo(() => ({ open: () => setOpen(true) }), [])
  const jobId = UUID.test(query.trim()) ? query.trim() : undefined

  return (
    <PaletteContext.Provider value={value}>
      {children}
      <DialogPrimitive.Root open={open} onOpenChange={setOpen}>
        <DialogPrimitive.Portal>
          <DialogPrimitive.Overlay className={overlayClass} />
          <DialogPrimitive.Content
            aria-describedby={undefined}
            className="fixed left-1/2 top-[12vh] z-50 w-[calc(100vw-1.5rem)] max-w-xl -translate-x-1/2 overflow-hidden rounded-xl border border-border bg-popover shadow-overlay outline-none duration-200 ease-out data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:slide-in-from-top-2"
          >
            <DialogPrimitive.Title className="sr-only">Palette de commandes</DialogPrimitive.Title>
            <Command loop>
              <CommandInput value={query} onValueChange={setQuery} placeholder="Aller à une page, un service, un envoi…" />
              <CommandList>
                <CommandEmpty>Rien ne correspond. Collez un identifiant d'envoi complet pour l'ouvrir.</CommandEmpty>
                {jobId && (
                  <CommandGroup heading="Envoi">
                    <CommandItem value={jobId} onSelect={() => run(() => navigate({ to: "/jobs/$jobId", params: { jobId } }))}>
                      Ouvrir l'envoi <span className="font-mono text-sm">{jobId.slice(0, 8)}</span>
                    </CommandItem>
                  </CommandGroup>
                )}
                <CommandGroup heading="Aller à">
                  {nav.map((n) => (
                    <CommandItem key={n.to} value={n.label} onSelect={() => run(() => navigate({ to: n.to }))}>
                      {n.label}
                      <span className="ml-auto flex gap-1">
                        <Kbd>g</Kbd>
                        <Kbd>{n.key}</Kbd>
                      </span>
                    </CommandItem>
                  ))}
                </CommandGroup>
                <CommandGroup heading="Actions">
                  {canWrite && (
                    <CommandItem value="nouveau service créer consumer" onSelect={() => run(() => navigate({ to: "/consumers/create" }))}>
                      Créer un service
                    </CommandItem>
                  )}
                  <CommandItem value="envois en échec failed" onSelect={() => run(() => navigate({ to: "/jobs", search: { status: "failed" } }))}>
                    Voir les envois en échec
                  </CommandItem>
                  <CommandItem value="thème clair sombre" onSelect={() => run(() => setTheme(resolved === "dark" ? "light" : "dark"))}>
                    Passer au thème {resolved === "dark" ? "clair" : "sombre"}
                  </CommandItem>
                  <CommandItem
                    value="se déconnecter logout"
                    onSelect={() => run(onLogout)}
                  >
                    Se déconnecter
                  </CommandItem>
                </CommandGroup>
                {consumers && consumers.length > 0 && (
                  <CommandGroup heading="Services">
                    {consumers.map((c) => (
                      <CommandItem
                        key={c.id}
                        value={`${c.name} ${c.sender_email}`}
                        onSelect={() => run(() => navigate({ to: "/consumers/$consumerId", params: { consumerId: c.id } }))}
                      >
                        <span className="truncate">{c.name}</span>
                        <span className="ml-auto truncate font-mono text-sm text-muted-foreground">{c.sender_email}</span>
                      </CommandItem>
                    ))}
                  </CommandGroup>
                )}
              </CommandList>
              <div className="flex items-center gap-4 border-t border-border px-4 py-2.5 text-sm text-muted-foreground">
                <span className="flex items-center gap-1.5">
                  <Kbd>↑</Kbd>
                  <Kbd>↓</Kbd> parcourir
                </span>
                <span className="flex items-center gap-1.5">
                  <Kbd>↵</Kbd> ouvrir
                </span>
                <span className="ml-auto flex items-center gap-1.5">
                  <Kbd>Échap</Kbd> fermer
                </span>
              </div>
            </Command>
          </DialogPrimitive.Content>
        </DialogPrimitive.Portal>
      </DialogPrimitive.Root>
    </PaletteContext.Provider>
  )
}
