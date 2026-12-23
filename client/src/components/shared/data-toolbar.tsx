import * as React from "react"
import { Search, SlidersHorizontal, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Sheet, SheetBody, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { cn } from "@/lib/utils"

/** Champ de recherche : saisie locale, propagation différée vers l'URL, « / » pour y accéder. */
export function SearchInput({
  value,
  onChange,
  placeholder,
  className,
}: {
  value: string | undefined
  onChange: (value: string | undefined) => void
  placeholder: string
  className?: string
}) {
  const [text, setText] = React.useState(value ?? "")
  const ref = React.useRef<HTMLInputElement>(null)
  const latest = React.useRef(onChange)
  latest.current = onChange

  // L'URL change de l'extérieur (réinitialisation, retour arrière) : on resynchronise.
  React.useEffect(() => setText(value ?? ""), [value])

  React.useEffect(() => {
    if (text === (value ?? "")) return
    const id = window.setTimeout(() => latest.current(text.trim() || undefined), 250)
    return () => window.clearTimeout(id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text])

  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement
      if (e.key !== "/" || e.metaKey || e.ctrlKey || t.closest("input,textarea,[contenteditable],[role=dialog]")) return
      e.preventDefault()
      ref.current?.focus()
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [])

  return (
    <div className={cn("relative w-full sm:w-80", className)}>
      <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-subtle" aria-hidden />
      <Input
        ref={ref}
        type="search"
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => e.key === "Escape" && (setText(""), ref.current?.blur())}
        placeholder={placeholder}
        aria-label={placeholder}
        className="px-9 [&::-webkit-search-cancel-button]:hidden"
      />
      {text ? (
        <button
          type="button"
          onClick={() => (setText(""), ref.current?.focus())}
          className="absolute right-1.5 top-1/2 flex size-6 -translate-y-1/2 items-center justify-center rounded text-subtle hover:bg-muted hover:text-foreground"
        >
          <X className="size-3.5" aria-hidden />
          <span className="sr-only">Effacer la recherche</span>
        </button>
      ) : (
        <kbd className="pointer-events-none absolute right-2.5 top-1/2 hidden -translate-y-1/2 font-mono text-xs text-subtle lg:block">/</kbd>
      )}
    </div>
  )
}

/**
 * Barre d'outils unique des listes : recherche, filtres, réinitialisation, actions.
 * Sous 768 px les filtres passent dans un panneau inférieur.
 */
export function DataToolbar({
  search,
  filters,
  activeFilters = 0,
  onReset,
  children,
  className,
}: {
  search?: React.ReactNode
  /** Contrôles de filtre ; rendus en ligne (bureau) et dans le panneau (mobile). */
  filters?: React.ReactNode
  /** Nombre de filtres actifs, recherche comprise. */
  activeFilters?: number
  onReset?: () => void
  /** Zone droite : fraîcheur des données, actions. */
  children?: React.ReactNode
  className?: string
}) {
  const [open, setOpen] = React.useState(false)
  return (
    <div className={cn("mb-4 flex flex-wrap items-center gap-2", className)}>
      {search}
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
        {filters && <div className="hidden flex-wrap items-center gap-2 md:flex">{filters}</div>}
        {filters && (
          <Button className="md:hidden" onClick={() => setOpen(true)}>
            <SlidersHorizontal aria-hidden />
            Filtres
            {activeFilters > 0 && (
              <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-foreground px-1.5 font-mono text-xs text-background">
                {activeFilters}
              </span>
            )}
          </Button>
        )}
        {onReset && activeFilters > 0 && (
          <Button variant="ghost" onClick={onReset} className="text-muted-foreground">
            <X aria-hidden />
            Réinitialiser
          </Button>
        )}
      </div>
      {children && <div className="ml-auto flex items-center gap-2">{children}</div>}

      {filters && (
        <Sheet open={open} onOpenChange={setOpen}>
          <SheetContent side="bottom">
            <SheetHeader>
              <SheetTitle>Filtres</SheetTitle>
              <SheetDescription className="sr-only">Affiner la liste</SheetDescription>
            </SheetHeader>
            <SheetBody className="flex flex-col gap-3 [&>*]:w-full [&_button]:w-full">{filters}</SheetBody>
            <SheetFooter>
              {onReset && (
                <Button variant="ghost" onClick={onReset} disabled={activeFilters === 0}>
                  Réinitialiser
                </Button>
              )}
              <Button variant="primary" onClick={() => setOpen(false)}>
                Afficher les résultats
              </Button>
            </SheetFooter>
          </SheetContent>
        </Sheet>
      )}
    </div>
  )
}
