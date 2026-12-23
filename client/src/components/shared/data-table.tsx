import * as React from "react"
import { flexRender, getCoreRowModel, useReactTable, type ColumnDef, type RowData } from "@tanstack/react-table"
import { ArrowDown, ArrowUp, ChevronsUpDown } from "lucide-react"
import type { Sort } from "@/lib/list-search"
import { Checkbox } from "@/components/ui/checkbox"
import { Skeleton } from "@/components/ui/skeleton"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Tooltip } from "@/components/ui/tooltip"
import { ErrorState } from "@/components/shared/states"
import { cn } from "@/lib/utils"

declare module "@tanstack/react-table" {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  interface ColumnMeta<TData extends RowData, TValue> {
    align?: "right"
    /** Classes appliquées à l'en-tête et aux cellules (largeur, masquage responsive). */
    className?: string
    /** Premier sens de tri au clic (défaut : asc). */
    firstDir?: "asc" | "desc"
    /** Définition de la mesure, affichée en infobulle sur l'en-tête (survol et focus). */
    help?: string
    /** Largeur du squelette de chargement. */
    skeleton?: string
  }
}

export interface DataTableProps<T> {
  /** Description lue par les lecteurs d'écran. */
  caption: string
  columns: ColumnDef<T, any>[] // eslint-disable-line @typescript-eslint/no-explicit-any
  data: T[] | undefined
  getRowId: (row: T) => string
  sort?: Sort
  onSortChange?: (sort: Sort | undefined) => void
  selection?: { value: string[]; onChange: (ids: string[]) => void; rowLabel: (row: T) => string }
  /** Clic sur la ligne (souris). L'équivalent clavier est le bouton de la cellule principale. */
  onRowOpen?: (row: T) => void
  activeRowId?: string
  isLoading?: boolean
  isFetching?: boolean
  error?: unknown
  onRetry?: () => void
  empty: React.ReactNode
  /** Rendu compact sous 768 px. Sans lui, le tableau défile horizontalement. */
  mobileRow?: (row: T) => React.ReactNode
  skeletonRows?: number
}

/**
 * Tableau de données unique de l'application. Tri, sélection et états
 * (chargement, vide, erreur) sont identiques sur toutes les listes.
 * Le tri et la pagination sont pilotés de l'extérieur (URL).
 */
export function DataTable<T>({
  caption,
  columns,
  data,
  getRowId,
  sort,
  onSortChange,
  selection,
  onRowOpen,
  activeRowId,
  isLoading,
  isFetching,
  error,
  onRetry,
  empty,
  mobileRow,
  skeletonRows = 8,
}: DataTableProps<T>) {
  const rows = React.useMemo(() => data ?? [], [data])
  const table = useReactTable({
    data: rows,
    columns,
    getRowId,
    getCoreRowModel: getCoreRowModel(),
    manualSorting: true,
    manualPagination: true,
    manualFiltering: true,
  })

  const selected = React.useMemo(() => new Set(selection?.value), [selection?.value])
  const pageIds = rows.map(getRowId)
  const selectedOnPage = pageIds.filter((id) => selected.has(id)).length
  const allState: boolean | "indeterminate" =
    selectedOnPage === 0 ? false : selectedOnPage === pageIds.length ? true : "indeterminate"

  const toggleAll = () => {
    if (!selection) return
    const next = new Set(selected)
    if (allState === true) pageIds.forEach((id) => next.delete(id))
    else pageIds.forEach((id) => next.add(id))
    selection.onChange([...next])
  }
  const toggleOne = (id: string) => {
    if (!selection) return
    const next = new Set(selected)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    selection.onChange([...next])
  }

  const cycleSort = (id: string, first: "asc" | "desc" = "asc") => {
    if (!onSortChange) return
    if (sort?.id !== id) onSortChange({ id, dir: first })
    else if (sort.dir === first) onSortChange({ id, dir: first === "asc" ? "desc" : "asc" })
    else onSortChange(undefined)
  }

  const rowClick = (row: T) => (e: React.MouseEvent) => {
    if (!onRowOpen) return
    if ((e.target as HTMLElement).closest("a,button,input,[role=checkbox],[role=menuitem]")) return
    if (window.getSelection()?.toString()) return
    onRowOpen(row)
  }

  if (error && !data) return <ErrorState error={error} onRetry={onRetry} />
  if (!isLoading && rows.length === 0) return <>{empty}</>

  const headers = table.getHeaderGroups()[0]?.headers ?? []

  return (
    <div aria-busy={isFetching || isLoading || undefined}>
      {/* Liste compacte (mobile) */}
      {mobileRow && (
        <ul className={cn("divide-y divide-border border-y border-border md:hidden", isFetching && "opacity-60")}>
          {isLoading
            ? Array.from({ length: Math.min(skeletonRows, 6) }, (_, i) => (
                <li key={i} className="py-3.5">
                  <Skeleton className="h-4 w-2/3" />
                  <Skeleton className="mt-2 h-4 w-1/3" />
                </li>
              ))
            : rows.map((row) => {
                const id = getRowId(row)
                return (
                  <li
                    key={id}
                    data-active={activeRowId === id}
                    onClick={rowClick(row)}
                    className={cn("flex items-start gap-3 py-3.5 data-[active=true]:bg-muted", onRowOpen && "cursor-pointer")}
                  >
                    {selection && (
                      <Checkbox
                        className="mt-0.5"
                        checked={selected.has(id)}
                        onCheckedChange={() => toggleOne(id)}
                        aria-label={`Sélectionner ${selection.rowLabel(row)}`}
                      />
                    )}
                    <div className="min-w-0 flex-1">{mobileRow(row)}</div>
                  </li>
                )
              })}
        </ul>
      )}

      {/* Tableau */}
      <div className={cn("overflow-x-auto", mobileRow && "hidden md:block")}>
        <Table>
          <caption className="sr-only">{caption}</caption>
          <TableHeader>
            <TableRow>
              {selection && (
                <TableHead className="w-9">
                  <Checkbox checked={allState} onCheckedChange={toggleAll} aria-label="Sélectionner toute la page" />
                </TableHead>
              )}
              {headers.map((header) => {
                const def = header.column.columnDef
                const meta = def.meta
                const sortable = !!onSortChange && def.enableSorting === true
                const active = sort?.id === header.column.id
                const text = flexRender(def.header, header.getContext())
                const label = meta?.help ? (
                  <span className="underline decoration-border-strong decoration-dotted underline-offset-4">{text}</span>
                ) : (
                  text
                )
                return (
                  <TableHead
                    key={header.id}
                    aria-sort={active ? (sort.dir === "asc" ? "ascending" : "descending") : undefined}
                    className={cn(meta?.align === "right" && "text-right", meta?.className)}
                  >
                    <Tooltip label={meta?.help} disabled={!meta?.help}>
                      {sortable ? (
                        <button
                          type="button"
                          onClick={() => cycleSort(header.column.id, meta?.firstDir)}
                          className={cn(
                            "group -mx-1.5 inline-flex h-7 items-center gap-1 rounded px-1.5 transition-colors hover:bg-muted hover:text-foreground",
                            meta?.align === "right" && "flex-row-reverse",
                            active && "font-bold text-foreground",
                          )}
                        >
                          {label}
                          {active ? (
                            sort.dir === "asc" ? <ArrowUp className="size-3.5" aria-hidden /> : <ArrowDown className="size-3.5" aria-hidden />
                          ) : (
                            <ChevronsUpDown className="size-3.5 opacity-0 transition-opacity group-hover:opacity-60 group-focus-visible:opacity-60" aria-hidden />
                          )}
                        </button>
                      ) : meta?.help ? (
                        <button type="button" className="cursor-help rounded-sm">
                          {label}
                        </button>
                      ) : (
                        <span>{label}</span>
                      )}
                    </Tooltip>
                  </TableHead>
                )
              })}
            </TableRow>
          </TableHeader>
          <TableBody className={cn("transition-opacity", isFetching && !isLoading && "opacity-60")}>
            {isLoading
              ? Array.from({ length: skeletonRows }, (_, i) => (
                  <TableRow key={i}>
                    {selection && <TableCell />}
                    {headers.map((h) => (
                      <TableCell key={h.id} className={h.column.columnDef.meta?.className}>
                        <Skeleton
                          className={cn("h-4", h.column.columnDef.meta?.skeleton ?? "w-24", h.column.columnDef.meta?.align === "right" && "ml-auto")}
                          style={{ opacity: 1 - i * 0.09 }}
                        />
                      </TableCell>
                    ))}
                  </TableRow>
                ))
              : table.getRowModel().rows.map((row) => (
                  <TableRow
                    key={row.id}
                    data-active={activeRowId === row.id}
                    data-selected={selected.has(row.id)}
                    onClick={rowClick(row.original)}
                    className={cn(onRowOpen && "cursor-pointer hover:bg-surface")}
                  >
                    {selection && (
                      <TableCell className="w-9">
                        <Checkbox
                          checked={selected.has(row.id)}
                          onCheckedChange={() => toggleOne(row.id)}
                          aria-label={`Sélectionner ${selection.rowLabel(row.original)}`}
                        />
                      </TableCell>
                    )}
                    {row.getVisibleCells().map((cell) => {
                      const meta = cell.column.columnDef.meta
                      return (
                        <TableCell key={cell.id} className={cn(meta?.align === "right" && "text-right", meta?.className)}>
                          {flexRender(cell.column.columnDef.cell, cell.getContext())}
                        </TableCell>
                      )
                    })}
                  </TableRow>
                ))}
          </TableBody>
        </Table>
      </div>
    </div>
  )
}

/** Bouton de la cellule principale : ouvre l'aperçu, accessible au clavier. */
export function RowOpenButton({ onClick, children, className }: { onClick: () => void; children: React.ReactNode; className?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn("max-w-full rounded-sm text-left font-bold text-foreground underline decoration-transparent underline-offset-[3px] transition-colors hover:decoration-foreground/40", className)}
    >
      {children}
    </button>
  )
}
