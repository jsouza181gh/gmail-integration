import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { Icon } from './Icon'

interface RowProps {
  from: string
  date: string
  subject: string
  snippet?: string | null
  unread?: boolean
  /** Shows a paperclip after the subject, which truncates before it. */
  clip?: boolean
  selected?: boolean
  meta?: ReactNode
  to?: string
  onClick?: () => void
}

/** Email list row (`ia-row`): a link when `to` is given, otherwise a button. */
export function EmailRow({ from, date, subject, snippet, unread, clip, selected, meta, to, onClick }: RowProps) {
  const cls = unread ? 'ia-row ia-row--unread' : 'ia-row'
  const body = (
    <>
      <span className="ia-row__from">{from}</span>
      <span className="ia-num ia-row__date">{date}</span>
      {clip ? (
        <span className="ia-row__subject ia-row__subject--clip">
          <span>{subject}</span>
          <span className="ia-row__clip" role="img" aria-label="Tem documento">
            <Icon name="paperclip" size={14} />
          </span>
        </span>
      ) : (
        <span className="ia-row__subject">{subject}</span>
      )}
      {snippet ? <span className="ia-row__snippet">{snippet}</span> : null}
      {meta ? <span className="ia-row__meta">{meta}</span> : null}
    </>
  )
  if (to) {
    return (
      <Link className={cls} to={to} aria-selected={selected}>
        {body}
      </Link>
    )
  }
  return (
    <button type="button" className={cls} aria-selected={selected} onClick={onClick}>
      {body}
    </button>
  )
}
