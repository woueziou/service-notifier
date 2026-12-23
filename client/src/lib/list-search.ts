/**
 * État de liste porté par l'URL (TanStack Router, search params typés).
 * Toutes les listes partagent ces champs ; une valeur absente = valeur par défaut,
 * ce qui garde les URL courtes et les liens partageables.
 */
import { useMemo } from "react"

export type SortDir = "asc" | "desc"

export interface ListSearch {
  /** Recherche libre. */
  q?: string
  /** Page, à partir de 1. */
  page?: number
  /** Taille de page. */
  size?: number
  sort?: string
  dir?: SortDir
}

export const PAGE_SIZES = [10, 25, 50, 100] as const
export const DEFAULT_PAGE_SIZE = 25

type Raw = Record<string, unknown>

export const str = (v: unknown): string | undefined => {
  if (typeof v === "number") return String(v)
  return typeof v === "string" && v.trim() !== "" ? v : undefined
}

export const int = (v: unknown, min = 1): number | undefined => {
  const n = typeof v === "number" ? v : typeof v === "string" ? Number(v) : NaN
  return Number.isInteger(n) && n >= min ? n : undefined
}

export const oneOf = <T extends string>(v: unknown, allowed: readonly T[]): T | undefined =>
  typeof v === "string" && (allowed as readonly string[]).includes(v) ? (v as T) : undefined

/** Identifiant de base : toute autre valeur ferait échouer la requête côté serveur. */
export const uuid = (v: unknown): string | undefined =>
  typeof v === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v) ? v : undefined

/** Redirection interne uniquement (ni « //hôte » ni « /\\hôte »). */
export const internalPath = (v: unknown): string | undefined =>
  typeof v === "string" && /^\/(?![/\\])/.test(v) ? v : undefined

/** Jour au format AAAA-MM-JJ. */
export const day = (v: unknown): string | undefined =>
  typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : undefined

export function parseListSearch<S extends string>(raw: Raw, sortKeys: readonly S[]) {
  const size = int(raw.size)
  return {
    q: str(raw.q),
    page: int(raw.page, 2),
    size: size && (PAGE_SIZES as readonly number[]).includes(size) && size !== DEFAULT_PAGE_SIZE ? size : undefined,
    sort: oneOf(raw.sort, sortKeys),
    dir: oneOf(raw.dir, ["asc", "desc"] as const),
  }
}

export interface Sort {
  id: string
  dir: SortDir
}

export const sortOf = (s: ListSearch): Sort | undefined => (s.sort ? { id: s.sort, dir: s.dir ?? "desc" } : undefined)

/** Bornes ISO d'une plage de jours locaux : [from 00:00, to+1 00:00[. */
export function dayRangeToIso(from?: string, to?: string) {
  const start = from ? new Date(`${from}T00:00:00`) : undefined
  const endDay = to ?? from
  const end = endDay ? new Date(`${endDay}T00:00:00`) : undefined
  if (end) end.setDate(end.getDate() + 1)
  return { from: start?.toISOString(), to: end?.toISOString() }
}

type Comparator<T> = (a: T, b: T) => number

/**
 * Filtre, trie et pagine côté client les listes que l'API renvoie en entier
 * (services, file d'échecs, statistiques, administrateurs).
 */
export function useClientList<T>(
  rows: T[] | undefined,
  opts: {
    search: ListSearch
    text?: (row: T) => string
    filters?: Array<((row: T) => boolean) | undefined>
    sorters?: Record<string, Comparator<T>>
    defaultSort?: Sort
  },
) {
  const { search, text, filters, sorters, defaultSort } = opts
  const size = search.size ?? DEFAULT_PAGE_SIZE
  const sort = sortOf(search) ?? defaultSort
  const filterKey = filters?.map((f) => (f ? 1 : 0)).join("")

  return useMemo(() => {
    const q = search.q?.trim().toLowerCase()
    let out = rows ?? []
    if (q && text) out = out.filter((r) => text(r).toLowerCase().includes(q))
    for (const f of filters ?? []) if (f) out = out.filter(f)
    const cmp = sort && sorters?.[sort.id]
    if (cmp) out = [...out].sort((a, b) => cmp(a, b) * (sort.dir === "asc" ? 1 : -1))
    const total = out.length
    const pageCount = Math.max(1, Math.ceil(total / size))
    const page = Math.min(search.page ?? 1, pageCount)
    return { rows: out.slice((page - 1) * size, page * size), all: out, total, page, size, pageCount, sort }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, search.q, search.page, size, sort?.id, sort?.dir, filterKey, ...(filters ?? [])])
}

export const byText =
  <T,>(get: (r: T) => string): Comparator<T> =>
  (a, b) =>
    get(a).localeCompare(get(b), "fr")
export const byNumber =
  <T,>(get: (r: T) => number): Comparator<T> =>
  (a, b) =>
    get(a) - get(b)
