import { formatInt } from '../lib/format'
import { PAGE_SIZE, lastPage, pageList } from '../lib/paging'
import { Icon } from './Icon'

/** Figma `Pagination`: summary + page buttons on wide screens, "Página X de N" on phones
 *  and in narrow columns (`compact`). Renders nothing when everything fits in one page. */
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
  if (total <= size) return null
  const last = lastPage(total, size)
  const from = (page - 1) * size + 1
  const to = Math.min(total, page * size)
  const summary = `${formatInt(from)}–${formatInt(to)} de ${formatInt(total)}`
  return (
    <nav className={compact ? 'pager pager--compact' : 'pager'} aria-label={label}>
      <span className="pager__summary">{summary}</span>
      <span className="pager__mid">
        <b>{`Página ${formatInt(page)} de ${formatInt(last)}`}</b>
        <span>{summary}</span>
      </span>
      <span className="pager__pages">
        <button
          type="button"
          className="ia-btn ia-btn--sm ia-btn--icon pager__prev"
          aria-label="Página anterior"
          disabled={page <= 1}
          onClick={() => onPage(page - 1)}
        >
          <Icon name="chevronleft" />
        </button>
        {pageList(page, last).map((p, i) =>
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
          className="ia-btn ia-btn--sm ia-btn--icon pager__next"
          aria-label="Próxima página"
          disabled={page >= last}
          onClick={() => onPage(page + 1)}
        >
          <Icon name="chevronright" />
        </button>
      </span>
    </nav>
  )
}
