import { useEffect, useState } from 'react'

/** Rows per page in every list of the panel (Figma: Pagination, "10 por página"). */
export const PAGE_SIZE = 10

export type PageSlot = number | 'gap'

export function lastPage(total: number, size = PAGE_SIZE): number {
  return Math.max(1, Math.ceil(total / size))
}

/** Page buttons to show: the first, the last and a window of three around the current one
 *  (`compact`, for phones and narrow columns: just the current one away from the ends);
 *  a single missing page is shown instead of a gap ("1 2 3 … 19"). */
export function pageList(current: number, last: number, compact = false): PageSlot[] {
  if (last <= (compact ? 5 : 7)) return Array.from({ length: last }, (_, i) => i + 1)
  const start = Math.min(Math.max(current - 1, 1), last - 2)
  const middle = compact && current > 2 && current < last - 1
  const window = middle ? [current] : [start, start + 1, start + 2]
  const wanted = new Set([1, last, ...window])
  const pages = [...wanted].sort((a, b) => a - b)
  const out: PageSlot[] = []
  for (const p of pages) {
    const prev = out.at(-1)
    if (typeof prev === 'number' && p - prev === 2) out.push(prev + 1)
    else if (typeof prev === 'number' && p - prev > 2) out.push('gap')
    out.push(p)
  }
  return out
}

/** Current page of a server-paged list; goes back to page 1 whenever `resetKey` changes
 *  (a new filter or search). */
export function usePage(resetKey: unknown): [number, (page: number) => void] {
  const [state, setState] = useState({ key: resetKey, page: 1 })
  const page = Object.is(state.key, resetKey) ? state.page : 1
  return [page, (next: number) => setState({ key: resetKey, page: next })]
}

export interface Paged<T> {
  page: number
  setPage: (page: number) => void
  slice: T[]
  total: number
}

/** Pages a list that is already loaded (small lists: rules, sessions, a group of approvals). */
export function usePaged<T>(items: readonly T[], resetKey: unknown = null, size = PAGE_SIZE): Paged<T> {
  const [page, setPage] = usePage(resetKey)
  const last = lastPage(items.length, size)
  const current = Math.min(page, last)
  useEffect(() => {
    if (page > last) setPage(last)
  })
  return { page: current, setPage, slice: items.slice((current - 1) * size, current * size), total: items.length }
}
