import { useState, type ReactNode } from 'react'
import type { EmailListItem } from '../../api/schemas'
import { dueLabel, formatDayMonth, formatWhen, senderName, subjectOf } from '../../lib/format'
import { usePaged } from '../../lib/paging'
import { Badge } from '../../ui/Badge'
import { Icon } from '../../ui/Icon'
import { Pagination } from '../../ui/Pagination'
import { EmailRow } from '../../ui/Row'
import { SnoozeMenu } from './SnoozeMenu'

export interface Marks {
  /** Text of the button that takes the e-mail out: "Feito" or "Já vi". */
  label: string
  onMark: (e: EmailListItem) => void
  onSnooze: (e: EmailListItem, until: string) => void
}

interface BlockProps extends Marks {
  title: string
  items: EmailListItem[]
  total: number
  now: Date
  unread?: boolean
}

function Item({ e, now, unread, label, onMark, onSnooze }: { e: EmailListItem; now: Date; unread: boolean } & Marks) {
  const dl = dueLabel(e.deadline, now)
  return (
    <div className="rel-item">
      <EmailRow
        to={`/caixa/${encodeURIComponent(e.id)}`}
        from={senderName(e.sender)}
        date={formatWhen(e.received_at, now)}
        subject={subjectOf(e)}
        snippet={e.snippet}
        unread={unread}
        meta={
          <>
            {e.category ? <Badge>{e.category}</Badge> : null}
            {dl ? (
              <Badge tone={dl.soon ? 'warning' : 'neutral'} icon="calendar">
                {dl.text}
              </Badge>
            ) : null}
            {e.has_document ? (
              <Badge tone="info" icon="filetext">
                Documento
              </Badge>
            ) : null}
          </>
        }
      />
      <div className="rel-item__actions">
        <button type="button" className="ia-btn ia-btn--sm" onClick={() => onMark(e)}>
          <Icon name="check" />
          {label}
        </button>
        <SnoozeMenu deadline={e.deadline} onPick={(until) => onSnooze(e, until)} />
      </div>
    </div>
  )
}

function Items({ title, items, now, unread = false, ...marks }: Omit<BlockProps, 'total'>) {
  const paged = usePaged(items)
  return (
    <>
      {paged.slice.map((e) => (
        <Item key={e.id} e={e} now={now} unread={unread} {...marks} />
      ))}
      <Pagination page={paged.page} total={paged.total} onPage={paged.setPage} label={`Páginas de ${title}`} />
    </>
  )
}

function Title({ title, total }: { title: string; total: number }): ReactNode {
  return (
    <span className="rel-title">
      <span className="h-heading">{title}</span>
      <span className="t-small ia-subtle ia-num">{total}</span>
    </span>
  )
}

export function Block(props: BlockProps) {
  if (props.items.length === 0) return null
  return (
    <section className="rel-block" aria-label={props.title}>
      <h2 className="rel-head">
        <Title title={props.title} total={props.total} />
      </h2>
      <div className="ia-card rel-list">
        <Items {...props} />
      </div>
    </section>
  )
}

/** "Mais para frente": closed until asked, showing only the next deadline. */
export function LaterBlock(props: BlockProps) {
  const [open, setOpen] = useState(false)
  const next = props.items[0]
  if (!next) return null
  return (
    <section className="ia-card rel-later" aria-label={props.title}>
      <button type="button" className="rel-later__head" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        <Title title={props.title} total={props.total} />
        <Icon name="chevrondown" />
        <span className="t-small ia-subtle rel-later__next">
          Próximo: {subjectOf(next)}, {formatDayMonth(next.deadline)}
        </span>
      </button>
      {open ? (
        <div className="rel-list">
          <Items {...props} />
        </div>
      ) : null}
    </section>
  )
}
