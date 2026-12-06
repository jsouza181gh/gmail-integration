import { useSyncExternalStore } from 'react'
import { formatInt } from '../lib/format'
import { PAGE_SIZE, lastPage, pageList } from '../lib/paging'
import { Icon } from './Icon'

const PHONE = '(max-width: 639px)'

function subscribePhone(fn: () => void) {
  const mq = window.matchMedia?.(PHONE)
  mq?.addEventListener('change', fn)
  return () => mq?.removeEventListener('change', fn)
}

function useIsPhone(): boolean {
  return useSyncExternalStore(subscribePhone, () => window.matchMedia?.(PHONE).matches ?? false)
}

/** Figma `Pagination`: centered arrows + page buttons ("1 2 3 … N"), no other text.
 *  Phones and narrow columns (`compact`) show fewer page buttons. Renders nothing when
 *  everything fits in one page. */
export function Pagination({
  page,
  total,
  onPage,
  size = PAGE_SIZE,
  compact = false,
  label = 'Paginação',
}: {
  page: number
  total: number
  onPage: (page: number) => void
  size?: number
  compact?: boolean
  label?: string
}) {
  const narrow = useIsPhone() || compact
  if (total <= size) return null
  const last = lastPage(total, size)
  return (
    <nav className="pager" aria-label={label}>
      <button
        type="button"
        className="ia-btn ia-btn--sm ia-btn--icon"
        aria-label="Página anterior"
        disabled={page <= 1}
        onClick={() => onPage(page - 1)}
      >
        <Icon name="chevronleft" />
      </button>
      {pageList(page, last, narrow).map((p, i) =>
        p === 'gap' ? (
          <span key={`gap-${i}`} className="pager__gap" aria-hidden="true">
            …
          </span>
        ) : (
          <button
            key={p}
            type="button"
            className="pager__page"
            aria-current={p === page ? 'page' : undefined}
            aria-label={`Página ${p}`}
            onClick={() => onPage(p)}
          >
            {formatInt(p)}
          </button>
        ),
      )}
      <button
        type="button"
        className="ia-btn ia-btn--sm ia-btn--icon"
        aria-label="Próxima página"
        disabled={page >= last}
        onClick={() => onPage(page + 1)}
      >
        <Icon name="chevronright" />
      </button>
    </nav>
  )
}
