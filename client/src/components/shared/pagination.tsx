import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight } from "lucide-react"
import { DEFAULT_PAGE_SIZE, PAGE_SIZES } from "@/lib/list-search"
import { formatNumber } from "@/lib/format"
import { Button } from "@/components/ui/button"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Tooltip } from "@/components/ui/tooltip"

/** Pied de liste unique : plage affichée, taille de page, navigation. */
export function Pagination({
  page,
  size = DEFAULT_PAGE_SIZE,
  total,
  onPageChange,
  onSizeChange,
  unit = "lignes",
}: {
  page: number
  size?: number
  total: number
  onPageChange: (page: number) => void
  onSizeChange: (size: number) => void
  unit?: string
}) {
  const pageCount = Math.max(1, Math.ceil(total / size))
  const first = total === 0 ? 0 : (page - 1) * size + 1
  const last = Math.min(page * size, total)
  const nav = (label: string, target: number, disabled: boolean, icon: React.ReactNode, hideOnMobile?: boolean) => (
    <Tooltip label={label} disabled={disabled}>
      <Button
        variant="ghost"
        size="icon-sm"
        disabled={disabled}
        onClick={() => onPageChange(target)}
        className={hideOnMobile ? "hidden sm:inline-flex" : undefined}
      >
        {icon}
        <span className="sr-only">{label}</span>
      </Button>
    </Tooltip>
  )
  return (
    <nav aria-label="Pagination" className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 pt-4 text-sm text-muted-foreground">
      <p aria-live="polite">
        <span className="font-mono text-foreground">
          {formatNumber(first)}–{formatNumber(last)}
        </span>{" "}
        sur <span className="font-mono text-foreground">{formatNumber(total)}</span> {unit}
      </p>
      <div className="flex items-center gap-x-5 gap-y-2">
        <label className="flex items-center gap-2">
          <span className="hidden sm:inline">Par page</span>
          <Select value={String(size)} onValueChange={(v) => onSizeChange(Number(v))}>
            <SelectTrigger className="h-8 w-[4.5rem] font-mono text-sm" aria-label="Lignes par page">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {PAGE_SIZES.map((n) => (
                <SelectItem key={n} value={String(n)} className="font-mono">
                  {n}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </label>
        <div className="flex items-center gap-0.5">
          {nav("Première page", 1, page <= 1, <ChevronsLeft aria-hidden />, true)}
          {nav("Page précédente", page - 1, page <= 1, <ChevronLeft aria-hidden />)}
          <span className="px-2 font-mono text-foreground">
            {page} / {pageCount}
          </span>
          {nav("Page suivante", page + 1, page >= pageCount, <ChevronRight aria-hidden />)}
          {nav("Dernière page", pageCount, page >= pageCount, <ChevronsRight aria-hidden />, true)}
        </div>
      </div>
    </nav>
  )
}
